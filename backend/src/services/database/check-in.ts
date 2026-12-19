import { readAllPages } from '../paged-query.ts';
import { NOTICE_VERSION, maskPhone } from '../../../../shared/consent.ts';
import { type ConsentEvent, consentEvents } from '../consent.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

// A participant's token is only a credential, not proof of admission. The
// linked squad must be confirmed before the token can be shown or accepted.
const isCheckinEligibleTeamStatus = (status: unknown) =>
  status === 'confirmed' || status === 'checked_in';

export class CheckInService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<DatabaseService, 'checkInWithToken' | 'recordConsentEvents'>;

  constructor(
    connection: CheckInService['connection'],
    db: CheckInService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async listParticipantsForVolunteer() {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      return readAllPages((from, to) => client
        .from('participants')
        .select('id, name, email, phone, college, degree, graduation_year, is_captain, checked_in_at, team_id, teams(id, team_name, solution_medium, status)')
        .order('name', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to), 'volunteer roster');
    }

    return mockStorage.participants.map((p: any) => {
      const team = (mockStorage.teams as any[]).find((t: any) => t.id === p.team_id);
      return {
        ...p,
        teams: team
          ? {
            id: team.id,
            team_name: team.team_name,
            solution_medium: team.solution_medium,
            status: team.status,
          }
          : null,
      };
    });
  }

  async listNoQrRoster(edition: string) {
    this.connection.assertCanExecute();
    const map = (p: any, team: any) => ({
      id: p.id, name: p.name, teamName: team.team_name,
      squadCode: team.public_id || null, checkedInAt: p.checked_in_at || null,
    });
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      const rows = await readAllPages<any>((from, to) => client.from('participants')
        .select('id,name,checked_in_at,teams!inner(team_name,public_id,status,edition_slug)')
        .eq('edition_slug', edition).is('withdrawn_at', null)
        .eq('teams.edition_slug', edition).in('teams.status', ['confirmed', 'checked_in'])
        .order('name').order('id').range(from, to), 'no-QR check-in roster');
      return rows.map(p => map(p, p.teams));
    }
    const squads = new Map(mockStorage.teams.filter(t => t.edition_slug === edition && isCheckinEligibleTeamStatus(t.status)).map(t => [t.id, t]));
    return mockStorage.participants
      .filter(p => p.edition_slug === edition && !p.withdrawn_at && squads.has(p.team_id))
      .map(p => map(p, squads.get(p.team_id)));
  }

  async getVolunteerCheckInSummary() {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const [totalResult, checkedInResult] = await Promise.all([
        this.connection.client.from('participants').select('id', { count: 'exact', head: true }),
        this.connection.client.from('participants').select('id', { count: 'exact', head: true }).not('checked_in_at', 'is', null),
      ]);
      if (totalResult.error) throw new Error(`Database error counting participants: ${totalResult.error.message}`);
      if (checkedInResult.error) throw new Error(`Database error counting checked-in participants: ${checkedInResult.error.message}`);
      const totalParticipants = totalResult.count;
      const checkedInCount = checkedInResult.count;
      if (typeof totalParticipants !== 'number' || !Number.isSafeInteger(totalParticipants) || totalParticipants < 0 ||
        typeof checkedInCount !== 'number' || !Number.isSafeInteger(checkedInCount) ||
        checkedInCount < 0 || checkedInCount > totalParticipants) {
        throw new Error('Unable to verify volunteer check-in counts. Please retry.');
      }
      return { totalParticipants, checkedInCount, pendingCount: totalParticipants - checkedInCount };
    }

    const totalParticipants = mockStorage.participants.length;
    const checkedInCount = mockStorage.participants.filter((participant: any) => Boolean(participant.checked_in_at)).length;
    return { totalParticipants, checkedInCount, pendingCount: totalParticipants - checkedInCount };
  }

  async getCheckinPassForUser(email: string, userId?: string) {
    this.connection.assertCanExecute();
    const cleanEmail = email.toLowerCase().trim();
    if (this.connection.isLive && this.connection.client) {
      const select = 'id,name,email,checkin_token,checked_in_at,team_id,confirmation_status,age_category,under13_flagged_at,guardian_confirmation_status,guardian_verified_in_person_at,teams!inner(team_name,status,registration_plan,registration_plan_id)';
      if (userId) {
        const byUserId = await this.connection.client.from('participants').select(select).eq('user_id', userId)
          .neq('teams.status', 'cancelled')
          .order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (byUserId.error) throw new Error(`Database error fetching check-in pass: ${byUserId.error.message}`);
        if (byUserId.data) return byUserId.data;
      }
      const byEmail = await this.connection.client.from('participants').select(select).eq('email', cleanEmail)
        .neq('teams.status', 'cancelled')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (byEmail.error) throw new Error(`Database error fetching check-in pass: ${byEmail.error.message}`);
      return byEmail.data;
    }
    const participant = mockStorage.participants.find((p: any) => {
      if (!((userId && p.user_id === userId) || p.email?.toLowerCase() === cleanEmail)) return false;
      return mockStorage.teams.some((team: any) => team.id === p.team_id && team.status !== 'cancelled');
    }) as any;
    if (!participant) return null;
    const team = mockStorage.teams.find((item: any) => item.id === participant.team_id && item.status !== 'cancelled') as any;
    if (!team) return null;
    return {
      ...participant,
      teams: team ? { team_name: team.team_name, status: team.status, registration_plan: team.registration_plan || team.registration_plan_id } : null,
    };
  }

  async checkInWithToken(token: string) {
    return this.recordArrival({ token });
  }

  async checkInAtDesk(participantId: string, edition: string, verifiedAge: 'adult' | 'minor') {
    return this.recordArrival({ participantId, edition, verifiedAge });
  }

  private async recordArrival(identity: { token: string } | { participantId: string; edition: string; verifiedAge: 'adult' | 'minor' }) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      const fields = 'id,name,email,checked_in_at,team_id,confirmation_status,age_category,under13_flagged_at,guardian_confirmation_status,guardian_verified_in_person_at,teams(team_name,status)';
      const column = 'token' in identity ? 'checkin_token' : 'id';
      const key = 'token' in identity ? identity.token : identity.participantId;
      const read = () => {
        const query = client.from('participants').select(fields).eq(column, key);
        return 'participantId' in identity ? query.eq('edition_slug', identity.edition).is('withdrawn_at', null) : query;
      };
      const { data: candidate, error: candidateError } = await read().maybeSingle();
      if (candidateError) throw new Error(`Database error validating check-in pass: ${candidateError.message}`);
      if (!candidate) return null;
      if (candidate.under13_flagged_at) return { participant: candidate, eligible: false, error: 'Under 13 - not eligible.' };
      if ('verifiedAge' in identity && candidate.age_category !== identity.verifiedAge) {
        return { participant: candidate, eligible: false, error: 'Age does not match the registration. Send this participant to the Onboarder desk.' };
      }
      if (candidate.age_category === 'minor') {
        const { data: latestCall, error: guardianError } = await client
          .from('minor_guardian_calls')
          .select('outcome')
          .eq('participant_id', candidate.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (guardianError) throw new Error('Unable to verify guardian approval. Please retry before admitting.');
        if (!latestCall || latestCall.outcome !== 'agreed') {
          return { participant: candidate, eligible: false, error: 'Do not admit - see Onboarder desk' };
        }
      }
      if (!isCheckinEligibleTeamStatus((candidate.teams as any)?.status)) {
        return { participant: candidate, eligible: false };
      }

      if (candidate.checked_in_at) return { participant: candidate, eligible: true };

      const update = client.from('participants').update({ checked_in_at: new Date().toISOString() })
        .eq(column, key).is('checked_in_at', null);
      const target = 'participantId' in identity
        ? update.eq('edition_slug', identity.edition).is('withdrawn_at', null)
          .eq('age_category', identity.verifiedAge).is('under13_flagged_at', null)
        : update;
      const { data, error } = await target
        .select(fields)
        .maybeSingle();
      if (error) throw new Error('Unable to confirm check-in. Please retry.');
      if (data?.checked_in_at) return { participant: data, eligible: true };

      // A different desk may have recorded the arrival while this scan was in flight.
      const { data: recorded, error: readError } = await read().maybeSingle();
      if (readError || (recorded && (!recorded.checked_in_at || recorded.under13_flagged_at
          || recorded.age_category !== candidate.age_category || !isCheckinEligibleTeamStatus((recorded.teams as any)?.status)))) {
        throw new Error('Unable to confirm check-in. Please retry.');
      }
      return recorded ? { participant: recorded, eligible: true } : null;
    }
    const participant = mockStorage.participants.find((p: any) => 'token' in identity ? p.checkin_token === identity.token
      : p.id === identity.participantId && p.edition_slug === identity.edition && !p.withdrawn_at) as any;
    if (!participant) return null;
    const team = mockStorage.teams.find((item: any) => item.id === participant.team_id) as any;
    const payload = { ...participant, teams: team ? { team_name: team.team_name, status: team.status, registration_plan: team.registration_plan } : null };
    if (participant.under13_flagged_at) return { participant: payload, eligible: false, error: 'Under 13 - not eligible.' };
    if ('verifiedAge' in identity && participant.age_category !== identity.verifiedAge) {
      return { participant: payload, eligible: false, error: 'Age does not match the registration. Send this participant to the Onboarder desk.' };
    }
    if (participant.age_category === 'minor') {
      const calls = mockStorage.minorGuardianCalls
        .filter((c: any) => c.participant_id === participant.id);
      const latestCall = calls[calls.length - 1];
      if (!latestCall || latestCall.outcome !== 'agreed') {
        return { participant: payload, eligible: false, error: 'Do not admit - see Onboarder desk' };
      }
    }
    if (!isCheckinEligibleTeamStatus(team?.status)) return { participant: payload, eligible: false };
    participant.checked_in_at ||= new Date().toISOString();
    return { participant: { ...payload, checked_in_at: participant.checked_in_at }, eligible: true };
  }

  async checkInGuardianApproved(token: string) {
    return this.db.checkInWithToken(token);
  }

  async recordMinorGuardianCall(
    participantId: string,
    editionSlug: string,
    input: any,
    actorId: string,
    ipHash: string = '',
    agentHash: string = ''
  ) {
    this.connection.assertCanExecute();
    const method = input?.method;
    const outcome = input?.outcome;
    let name = (input?.parentName || '').trim() || null;
    let relationship = (input?.relationship || '').trim() || null;
    if (method === 'paper') {
      name = name || 'Parent/Guardian';
      relationship = relationship || 'Guardian';
    }

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('record_minor_guardian_call', {
        p_participant_id: participantId,
        p_edition: editionSlug,
        p_input: {
          ...input,
          parentName: name,
          relationship: relationship,
        },
        p_actor: actorId,
        p_ip: ipHash,
        p_agent: agentHash,
      });
      if (error) throw new Error(error.message);
      return data;
    }

    const p = mockStorage.participants.find(
      (item: any) => item.id === participantId && item.edition_slug === editionSlug
    ) as any;
    if (!p) throw new Error('Minor participant not found');
    if (p.age_category !== 'minor' || p.under13_flagged_at) {
      throw new Error('Minor participant not eligible for parent approval');
    }
    if (!['call', 'paper'].includes(method) || !['agreed', 'refused', 'no_answer'].includes(outcome) || (method === 'paper' && outcome !== 'agreed')) {
      throw new Error('Invalid parent approval method or outcome');
    }
    if (method === 'call' && !/^\+?[0-9]{10,15}$/.test(input?.parentPhone || '')) {
      throw new Error('Enter the parent phone number supplied by the participant');
    }
    if (outcome === 'agreed' && (!name || !relationship || (method === 'call' && input?.verifiedQuestions !== true))) {
      throw new Error('Complete the required parent approval fields');
    }
    if ((name && name.length > 100) || (relationship && relationship.length > 80) || (input?.notes && input.notes.length > 500)) {
      throw new Error('Parent approval field too long');
    }
    if (input?.notes && /[0-9]{8,}|https?:\/\/|data:image/.test(input.notes)) {
      throw new Error('Do not store ID numbers or photos in notes');
    }
    if (method === 'paper' && !['signed-form', 'aadhaar-card', 'passport', 'driving-licence', 'voter-id'].includes(input?.idType || '')) {
      throw new Error('Choose an ID type only');
    }

    let attempts = mockStorage.minorGuardianCalls.filter(
      (c: any) => c.participant_id === p.id && c.outcome === 'no_answer'
    ).length;
    if (outcome === 'no_answer') attempts += 1;

    const callRecord: any = {
      id: crypto.randomUUID(),
      participant_id: p.id,
      method,
      parent_name: name,
      relationship,
      parent_phone: method === 'call' ? input.parentPhone.trim() : null,
      verified_questions: Boolean(input.verifiedQuestions),
      witnessed: Boolean(input.witnessed),
      onboarder_id: actorId,
      outcome,
      attempt_count: attempts,
      notes: input?.notes?.trim() || null,
      created_at: new Date().toISOString(),
    };
    mockStorage.minorGuardianCalls.push(callRecord);

    if (outcome === 'agreed' || outcome === 'refused') {
      const isAgreed = outcome === 'agreed';
      const isMediaGranted = isAgreed && !Boolean(input.noPhotoSticker);
      const events: ConsentEvent[] = [
        {
          subject_email: p.email ? p.email.toLowerCase().trim() : '',
          participant_id: p.id,
          edition_slug: p.edition_slug,
          purpose: 'guardian_consent_participation',
          granted: isAgreed,
          notice_version: NOTICE_VERSION,
          language: 'en',
          method: 'onboarder_desk',
          recorded_by: actorId,
          given_by: 'guardian',
          given_by_name: name,
          ip_hash: ipHash,
          user_agent_hash: agentHash,
        },
        {
          subject_email: p.email ? p.email.toLowerCase().trim() : '',
          participant_id: p.id,
          edition_slug: p.edition_slug,
          purpose: 'event_media',
          granted: isMediaGranted,
          notice_version: NOTICE_VERSION,
          language: 'en',
          method: 'onboarder_desk',
          recorded_by: actorId,
          given_by: 'guardian',
          given_by_name: name,
          ip_hash: ipHash,
          user_agent_hash: agentHash,
        },
      ];
      await this.db.recordConsentEvents(events);
    }

    p.guardian_verified_in_person_at = outcome === 'agreed' ? new Date().toISOString() : null;
    p.guardian_verified_in_person_by = outcome === 'agreed' ? actorId : null;
    p.guardian_id_type = method === 'paper' ? input.idType : null;

    const { parent_phone, ...rest } = callRecord;
    return {
      ...rest,
      parent_phone: maskPhone(parent_phone),
      masked_phone: maskPhone(parent_phone),
      has_phone: Boolean(parent_phone),
    };
  }

  async setMinorNoPhoto(
    participantId: string,
    editionSlug: string,
    actorId: string,
    ipHash: string = '',
    agentHash: string = ''
  ) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('set_minor_no_photo', {
        p_participant_id: participantId,
        p_edition: editionSlug,
        p_actor: actorId,
        p_ip: ipHash,
        p_agent: agentHash,
      });
      if (error) throw new Error(error.message);
      return data;
    }
    const p = mockStorage.participants.find(
      (item: any) => item.id === participantId && item.edition_slug === editionSlug
    ) as any;
    if (!p) throw new Error('Minor participant not found');
    if (p.age_category !== 'minor' || p.under13_flagged_at) {
      throw new Error('Parent approval required before recording sticker');
    }
    const calls = mockStorage.minorGuardianCalls
      .filter((c: any) => c.participant_id === p.id);
    const latestCall = calls[calls.length - 1];
    if (!latestCall || latestCall.outcome !== 'agreed') {
      throw new Error('Parent approval required before recording sticker');
    }
    const events: ConsentEvent[] = [
      {
        subject_email: p.email ? p.email.toLowerCase().trim() : '',
        participant_id: p.id,
        edition_slug: p.edition_slug,
        purpose: 'event_media',
        granted: false,
        notice_version: NOTICE_VERSION,
        language: 'en',
        method: 'onboarder_desk',
        recorded_by: actorId,
        given_by: 'guardian',
        given_by_name: latestCall.parent_name || 'Parent/Guardian',
        ip_hash: ipHash,
        user_agent_hash: agentHash,
      },
    ];
    await this.db.recordConsentEvents(events);
  }

  async revealGuardianPhone(callId: string, participantId: string, editionSlug: string, actorId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('reveal_guardian_phone', {
        p_call_id: callId,
        p_participant_id: participantId,
        p_edition: editionSlug,
        p_actor: actorId,
      });
      if (error) throw new Error(error.message);
      return data;
    }
    const call = mockStorage.minorGuardianCalls.find(
      (c: any) => c.id === callId && c.participant_id === participantId
    );
    if (!call || !call.parent_phone) throw new Error('Phone unavailable');
    mockStorage.phoneRevealAudit.push({
      id: crypto.randomUUID(),
      call_id: callId,
      revealed_by: actorId,
      revealed_at: new Date().toISOString(),
    });
    return call.parent_phone;
  }

  async classifyEntranceAge(token: string, classification: 'adult' | 'minor' | 'under13', staffId: string) {
    this.connection.assertCanExecute();
    const minor = classification === 'minor';
    const under13 = classification === 'under13';
    const updates: any = under13
      ? { age_category: 'minor', under13_flagged_at: new Date().toISOString(), guardian_confirmation_status: 'not_required' }
      : { age_category: minor ? 'minor' : 'adult', guardian_confirmation_status: 'not_required' };
    let participant: any;
    if (this.connection.isLive && this.connection.client) {
      const result = await this.connection.client.from('participants').update(updates).eq('checkin_token', token).select('*').maybeSingle();
      if (result.error) throw new Error(`Unable to record entrance age check: ${result.error.message}`);
      participant = result.data;
    } else {
      participant = mockStorage.participants.find((p: any) => p.checkin_token === token);
      if (participant) Object.assign(participant, updates);
    }
    if (!participant) return null;
    if (minor || under13) {
      const events = consentEvents(participant.email, participant.edition_slug, { career_opportunities: false, study_abroad_partners: false } as any, 'onboarder_desk', { ip_hash: '', user_agent_hash: '' }, undefined, staffId).map((event: any) => ({ ...event, participant_id: participant.id, given_by: 'guardian' }));
      await this.db.recordConsentEvents(events);
    }
    return participant;
  }
}
