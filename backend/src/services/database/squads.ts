import { affiliationError, normalizeAffiliation } from '../../../../shared/participant-affiliation.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class SquadsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'getEventConfig'
    | 'logLeaderboardAudit'
    | 'resolveOrCreateCollege'
    | 'syncParticipantToProfile'
  >;

  constructor(
    connection: SquadsService['connection'],
    db: SquadsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async teamJoinCommand(actor: string, edition: string, action: string, payload: Record<string, unknown>, management = false) {
    this.connection.assertCanExecute();
    if (!this.connection.client) throw new Error('Team joining requires a configured database.');
    if (action === 'notifications') {
      const { data, error } = await this.connection.client.rpc('team_pending_notifications', { p_actor: actor, p_edition: edition });
      if (error) throw new Error(error.message);
      return data as Record<string, unknown>;
    }
    const isDetailEdit = action === 'edit_team_name' || action === 'edit_project_details';
    const command = isDetailEdit ? 'team_edit_details' : management ? 'team_manage_command' : 'team_join_command';
    const { data, error } = await this.connection.client.rpc(command, { p_actor: actor, p_edition: edition, p_action: action, p_payload: payload });
    if (error) throw new Error(error.message);
    if (action === 'approve' && typeof payload.requestId === 'string') {
      try {
        const { data: reqRow } = await this.connection.client
          .from('team_join_requests')
          .select('user_id, team_id')
          .eq('id', payload.requestId)
          .maybeSingle();
        if (reqRow?.user_id && reqRow?.team_id) {
          const { data: memberRow } = await this.connection.client
            .from('participants')
            .select('user_id, email, participant_status, college, college_id, degree, graduation_year, organization, job_role')
            .eq('team_id', reqRow.team_id)
            .eq('user_id', reqRow.user_id)
            .maybeSingle();
          if (memberRow) await this.db.syncParticipantToProfile(memberRow);
        }
      } catch (syncErr: any) {
        console.warn('[SupabaseService] Post-join profile sync error:', syncErr?.message || syncErr);
      }
    }
    return data as Record<string, unknown>;
  }

  async withdrawTeam(teamId: string, actorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('withdraw_squad', {
        p_team_id: teamId,
        p_actor_id: actorId,
      });
      if (error) throw new Error(error.message);
      return data as { success: boolean; teamId: string; paid: boolean; refundIssued: false };
    }

    const team = (mockStorage.teams as any[]).find((row) => row.id === teamId);
    const actor = (mockStorage.profiles as any[]).find((row) => row.id === actorId);
    if (!team) throw new Error('Squad not found.');
    if (!actor || !['captain', 'participant'].includes(actor.role)) throw new Error('A builder account is required.');
    if (team.captain_user_id !== actorId && String(team.captain_email).toLowerCase() !== String(actor.email).toLowerCase()) {
      throw new Error('Only the squad captain can withdraw this squad.');
    }
    const payments = (mockStorage.payments as any[]).filter((row) => row.team_id === team.id);
    const paid = Number(team.amount_paid || 0) > 0 || payments.some((row) => Number(row.amount || 0) > 0 && ['success', 'refunded'].includes(row.status));
    if (paid && mockStorage.config.allow_paid_team_withdrawal !== true) {
      throw new Error('This squad has a successful payment. Paid-squad withdrawal is not enabled by event administration.');
    }
    if (['cancelled', 'checked_in'].includes(team.status)
      || (mockStorage.participants as any[]).some((row) => row.team_id === team.id && row.checked_in_at)
      || (mockStorage.submissions as any[]).some((row) => row.team_id === team.id)
      || (mockStorage.evaluations as any[]).some((row) => row.team_id === team.id)) {
      throw new Error('This squad has event records and cannot be withdrawn online. Contact event staff.');
    }
    if (!['pending_payment', 'confirmed', 'waitlisted'].includes(team.status)) {
      throw new Error('This squad cannot be withdrawn in its current status.');
    }
    for (const payment of payments) {
      if (['created', 'processing'].includes(payment.status)) {
        payment.status = 'cancelled';
        payment.updated_at = new Date().toISOString();
      }
    }
    team.status = 'cancelled';
    team.updated_at = new Date().toISOString();
    mockStorage.teamChangeAudit.push({
      team_id: team.id,
      actor_id: actorId,
      action: 'team_withdrawn',
      details: { paid, paidWithdrawalEnabled: mockStorage.config.allow_paid_team_withdrawal === true, refundIssued: false },
      created_at: new Date().toISOString(),
    });
    return { success: true, teamId: team.id, paid, refundIssued: false as const };
  }

  async getParticipantForUser(userId: string, email?: string) {
    this.connection.assertCanExecute();
    const cleanEmail = (email || '').toLowerCase().trim();
    if (this.connection.isLive && this.connection.client) {
      let query = this.connection.client.from('participants').select('*');
      if (userId && cleanEmail) {
        query = query.or(`user_id.eq.${userId},email.eq.${cleanEmail}`);
      } else if (userId) {
        query = query.eq('user_id', userId);
      } else if (cleanEmail) {
        query = query.eq('email', cleanEmail);
      } else {
        return null;
      }
      const { data } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
      return data;
    }
    return mockStorage.participants.find((p: any) =>
      (userId && p.user_id === userId) || (cleanEmail && p.email?.toLowerCase().trim() === cleanEmail)
    ) || null;
  }

  async getTeamForUser(
    userId: string,
    email: string,
    select = '*, participants(*), payments(*), submissions(*), documentationSubmission:project_documentation_submissions(*)'
  ) {
    this.connection.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();

    if (this.connection.isLive && this.connection.client) {
      // Look up team by captain_user_id or captain_email
      const { data, error } = await this.connection.client
        .from('teams')
        .select(select)
        .or(`captain_user_id.eq.${userId},captain_email.eq.${cleanEmail}`)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw new Error(`Database error fetching team: ${error.message}`);
      if (data) return data;

      // Also check if user is a member in participants table
      const { data: partData, error: partError } = await this.connection.client
        .from('participants')
        .select('team_id,teams!inner(status)')
        .or(`user_id.eq.${userId},email.eq.${cleanEmail}`)
        .neq('teams.status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (partData && partData.team_id) {
        const { data: teamData, error: teamError } = await this.connection.client
          .from('teams')
          .select(select)
          .eq('id', partData.team_id)
          .maybeSingle();

        if (teamError) throw new Error(`Database error fetching team for member: ${teamError.message}`);
        return teamData;
      }

      return null;
    }

    let team = mockStorage.teams.find(
      (t: any) => t.status !== 'cancelled' && (t.captain_user_id === userId || t.captain_email === cleanEmail)
    ) as any;

    if (!team) {
      const part = mockStorage.participants.find(
        (p: any) => (p.user_id === userId || p.email === cleanEmail)
      ) as any;
      if (part) {
        team = mockStorage.teams.find((t: any) => t.id === part.team_id && t.status !== 'cancelled');
      }
    }

    if (!team) return null;

    return {
      ...team,
      participants: mockStorage.participants.filter((p: any) => p.team_id === team.id),
      payments: mockStorage.payments.filter((p: any) => p.team_id === team.id),
      submissions: mockStorage.submissions.filter((s: any) => s.team_id === team.id),
      documentationSubmission: ((mockStorage as any).projectDocumentationSubmissions || []).filter((s: any) => s.team_id === team.id),
    };
  }

  async updateParticipant(participantId: string, updates: Record<string, unknown>) {
    this.connection.assertCanExecute();
    let existing: any;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('participants').select('*').eq('id', participantId).single();
      if (error) throw new Error('Unable to load participant');
      existing = data;
    } else existing = mockStorage.participants.find((p: any) => p.id === participantId);
    if (!existing) throw new Error('Participant not found.');
    const affiliation = {
      participantStatus: existing.participant_status || 'student', college: existing.college,
      collegeId: existing.college_id, degree: existing.degree, graduationYear: existing.graduation_year,
      organization: existing.organization, jobRole: existing.job_role, ...updates
    };
    const invalid = affiliationError(affiliation);
    if (invalid) throw new Error(invalid);
    const normalized = normalizeAffiliation(affiliation);
    let resolvedCollegeId = normalized.collegeId || null;
    let resolvedCollegeName = normalized.college;
    if (resolvedCollegeName && (!resolvedCollegeId || resolvedCollegeId === 'null' || resolvedCollegeId === 'undefined')) {
      const resolved = await this.db.resolveOrCreateCollege({ collegeName: resolvedCollegeName });
      if (resolved) {
        resolvedCollegeId = resolved.collegeId;
        if (!resolvedCollegeName) resolvedCollegeName = resolved.collegeName;
      }
    }
    const cleanUpdates: Record<string, unknown> = {
      participant_status: normalized.participantStatus,
      college: resolvedCollegeName, college_id: resolvedCollegeId, degree: normalized.degree,
      graduation_year: normalized.graduationYear, organization: normalized.organization, job_role: normalized.jobRole
    };
    if (updates.name !== undefined) cleanUpdates.name = String(updates.name).trim();
    if (updates.phone !== undefined) cleanUpdates.phone = String(updates.phone).trim();

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('participants')
        .update(cleanUpdates)
        .eq('id', participantId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`Database error updating participant: ${error.message}`);
      if (data) await this.db.syncParticipantToProfile(data);
      return data;
    }

    const idx = mockStorage.participants.findIndex((p: any) => p.id === participantId);
    if (idx === -1) throw new Error('Participant not found.');
    mockStorage.participants[idx] = {
      ...existing,
      ...cleanUpdates,
    };
    await this.db.syncParticipantToProfile(mockStorage.participants[idx] as any);
    return mockStorage.participants[idx];
  }

  async addParticipantToSquad(teamId: string, editionSlug: string, participantData: Record<string, unknown>) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const maxTeamSize = config.max_team_size || 5;

    const email = String(participantData.email || '').toLowerCase().trim();
    if (!email) throw new Error('Participant email is required.');

    if (this.connection.isLive && this.connection.client) {
      // 1. Check current participant count
      const { count, error: countErr } = await this.connection.client
        .from('participants')
        .select('id', { count: 'exact', head: true })
        .eq('team_id', teamId);
      if (countErr) throw new Error(`Database error checking team roster: ${countErr.message}`);
      if ((count || 0) >= maxTeamSize) {
        throw new Error(`Squad has already reached maximum roster limit of ${maxTeamSize} members.`);
      }

      // 2. Check if email already registered
      const { data: dup, error: dupErr } = await this.connection.client
        .from('participants')
        .select('id,teams!inner(status)')
        .eq('email', email)
        .eq('edition_slug', editionSlug)
        .neq('teams.status', 'cancelled')
        .maybeSingle();
      if (dupErr) throw new Error(`Database error checking duplicate email: ${dupErr.message}`);
      if (dup) {
        throw new Error(`Participant with email '${email}' is already registered in a squad.`);
      }

      let resolvedCollegeId = participantData.collegeId ? String(participantData.collegeId) : null;
      let resolvedCollegeName = String(participantData.college || '').trim();
      if (resolvedCollegeName && (!resolvedCollegeId || resolvedCollegeId === 'null' || resolvedCollegeId === 'undefined')) {
        const resolved = await this.db.resolveOrCreateCollege({ collegeName: resolvedCollegeName });
        if (resolved) {
          resolvedCollegeId = resolved.collegeId;
          if (!resolvedCollegeName) resolvedCollegeName = resolved.collegeName;
        }
      }

      const newRecord = {
        team_id: teamId,
        edition_slug: editionSlug,
        name: String(participantData.name || '').trim(),
        email,
        phone: String(participantData.phone || '').trim(),
        participant_status: String(participantData.participantStatus || 'student'),
        organization: String(participantData.organization || ''),
        job_role: String(participantData.jobRole || ''),
        college_id: resolvedCollegeId,
        college: resolvedCollegeName,
        degree: String(participantData.degree || '').trim(),
        graduation_year: participantData.graduationYear == null ? null : Number(participantData.graduationYear),
        is_captain: false,
        checkin_token: crypto.randomUUID(),
      };

      const { data: inserted, error: insertErr } = await this.connection.client
        .from('participants')
        .insert(newRecord)
        .select('*')
        .single();
      if (insertErr) throw new Error(`Database error adding participant: ${insertErr.message}`);

      // Account roles must not grant squad captain authority. If a person who
      // previously registered as a captain joins this squad as a member, make
      // their builder role reflect this invitation. Staff roles are untouched.
      const { error: roleError } = await this.connection.client
        .from('profiles')
        .update({ role: 'participant', updated_at: new Date().toISOString() })
        .eq('email', email)
        .eq('role', 'captain');
      if (roleError) throw new Error(`Database error assigning participant role: ${roleError.message}`);
      await this.db.syncParticipantToProfile(inserted);
      return inserted;
    }

    const currentSquadCount = mockStorage.participants.filter((p: any) => p.team_id === teamId).length;
    if (currentSquadCount >= maxTeamSize) {
      throw new Error(`Squad has already reached maximum roster limit of ${maxTeamSize} members.`);
    }

    const duplicate = mockStorage.participants.find((p: any) => {
      if (p.email?.toLowerCase() !== email || p.edition_slug !== editionSlug) return false;
      const existingTeam = mockStorage.teams.find((team: any) => team.id === p.team_id);
      return existingTeam && existingTeam.status !== 'cancelled';
    });
    if (duplicate) {
      throw new Error(`Participant with email '${email}' is already registered in a squad.`);
    }

    let resolvedMockCollegeId = participantData.collegeId ? String(participantData.collegeId) : null;
    let resolvedMockCollegeName = String(participantData.college || '').trim();
    if (resolvedMockCollegeName && (!resolvedMockCollegeId || resolvedMockCollegeId === 'null' || resolvedMockCollegeId === 'undefined')) {
      const resolved = await this.db.resolveOrCreateCollege({ collegeName: resolvedMockCollegeName });
      if (resolved) {
        resolvedMockCollegeId = resolved.collegeId;
        if (!resolvedMockCollegeName) resolvedMockCollegeName = resolved.collegeName;
      }
    }

    const newParticipant = {
      id: `p_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      team_id: teamId,
      edition_slug: editionSlug,
      name: String(participantData.name || '').trim(),
      email,
      phone: String(participantData.phone || '').trim(),
      participant_status: String(participantData.participantStatus || 'student'),
      organization: String(participantData.organization || ''),
      job_role: String(participantData.jobRole || ''),
      college_id: resolvedMockCollegeId,
      college: resolvedMockCollegeName,
      degree: String(participantData.degree || '').trim(),
      graduation_year: participantData.graduationYear == null ? null : Number(participantData.graduationYear),
      is_captain: false,
      confirmation_status: 'pending',
      confirmation_attempts: 0,
      same_device_as_captain: false,
      checkin_token: crypto.randomUUID(),
    };
    mockStorage.participants.push(newParticipant);
    const profile = mockStorage.profiles.find((item: any) => item.email?.toLowerCase() === email) as any;
    if (profile?.role === 'captain') {
      profile.role = 'participant';
      profile.updated_at = new Date().toISOString();
      const user = mockStorage.users.find((item: any) => item.id === profile.id) as any;
      if (user) user.role = 'participant';
    }
    await this.db.syncParticipantToProfile(newParticipant);
    return newParticipant;
  }

  async revokeParticipantRegistration(participantId: string, reason: string, actorId?: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
        .from('participants')
        .update({ verification_status: 'revoked' })
        .eq('id', participantId);
      if (error) throw new Error(`Failed to revoke registration: ${error.message}`);
    } else {
      const p = (mockStorage.participants as any[]).find((x) => x.id === participantId);
      if (!p) throw new Error(`Participant ${participantId} not found`);
      p.verification_status = 'revoked';
    }

    await this.db.logLeaderboardAudit({
      actorId,
      action: 'REVOKE_REGISTRATION',
      targetType: 'registration',
      targetId: participantId,
      reason,
    });

    return { success: true, participantId, status: 'revoked' };
  }

  async restoreParticipantRegistration(participantId: string, reason: string, actorId?: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
        .from('participants')
        .update({ verification_status: 'verified', verified_at: new Date().toISOString() })
        .eq('id', participantId);
      if (error) throw new Error(`Failed to restore registration: ${error.message}`);
    } else {
      const p = (mockStorage.participants as any[]).find((x) => x.id === participantId);
      if (!p) throw new Error(`Participant ${participantId} not found`);
      p.verification_status = 'verified';
      p.verified_at = new Date().toISOString();
    }

    await this.db.logLeaderboardAudit({
      actorId,
      action: 'RESTORE_REGISTRATION',
      targetType: 'registration',
      targetId: participantId,
      reason,
    });

    return { success: true, participantId, status: 'verified' };
  }

  // ==========================================================================
  // Referral & Ambassador System Methods
  // ==========================================================================
  async getTeamById(teamId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('teams')
        .select('*')
        .eq('id', teamId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return mockStorage.teams.find((t: any) => t.id === teamId) || null;
  }

  async getTeamForAdminSession(teamId: string, select: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('teams').select(select).eq('id', teamId).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return null;
  }

  async getCaptainForAdminSession(teamId: string) {
    const team: any = await this.getTeamForAdminSession(teamId, 'id,participants(*)');
    return team?.participants?.find((participant: any) => participant.is_captain) || null;
  }
}
