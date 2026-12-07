import { buildCollegeCircularKit } from '../college-circular.ts';
import { PUBLIC_COLLEGE_COLUMNS } from '../public-data.ts';
import { normalizeCollegeName, LeaderboardEngine } from '../leaderboard-service.ts';
import type { CollegeRecord, CollegeInput, UpdateCollegeInput } from '../../types/index.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class SpocCollegeNotAssignedError extends Error {
  constructor() {
    super('No approved college is assigned to this SPOC email');
    this.name = 'SpocCollegeNotAssignedError';
  }
}

export class CollegesService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'collegeEligibleParticipants'
    | 'createCollege'
    | 'getCollegeById'
    | 'getColleges'
    | 'getLeaderboardConfig'
    | 'logLeaderboardAudit'
    | 'updateCollege'
  >;

  constructor(
    connection: CollegesService['connection'],
    db: CollegesService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getColleges(query?: string, status: 'approved' | 'pending' | 'all' = 'approved', publicOnly = false, limit = 200): Promise<CollegeRecord[]> {
    this.connection.assertCanExecute();
    const cleanQ = (query || '').toLowerCase().trim();

    if (this.connection.isLive && this.connection.client) {
      let req = this.connection.client.from('colleges').select(publicOnly ? PUBLIC_COLLEGE_COLUMNS : '*');
      if (status !== 'all') {
        req = req.eq('status', status);
      }
      if (cleanQ) {
        req = req.or(`name.ilike.%${cleanQ}%,normalized_name.ilike.%${cleanQ}%,city.ilike.%${cleanQ}%`);
        req = req.order('name', { ascending: true });
      } else {
        req = req.order('student_strength', { ascending: false, nullsFirst: false }).order('name', { ascending: true });
      }
      const { data, error } = await req.limit(limit);
      if (error) throw new Error(`Database error fetching colleges: ${error.message}`);
      return data as unknown as CollegeRecord[] || [];
    }

    let list = (mockStorage.colleges as unknown as CollegeRecord[]);
    if (status !== 'all') {
      list = list.filter((c) => c.status === status);
    }
    if (cleanQ) {
      list = list.filter((c) => {
        const nameMatch = (c.name || '').toLowerCase().includes(cleanQ);
        const normMatch = (c.normalized_name || '').includes(cleanQ);
        const cityMatch = (c.city || '').toLowerCase().includes(cleanQ);
        const aliasMatch = Array.isArray(c.aliases) && c.aliases.some((a) => a.toLowerCase().includes(cleanQ));
        return nameMatch || normMatch || cityMatch || aliasMatch;
      });
    }
    return list.slice(0, limit);
  }

  async getCollegeById(id: string): Promise<CollegeRecord | null> {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('colleges')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(`Error fetching college: ${error.message}`);
      return data;
    }
    const found = (mockStorage.colleges as unknown as CollegeRecord[]).find((c) => c.id === id);
    return found || null;
  }

  async createCollege(input: CollegeInput, actorId?: string): Promise<CollegeRecord> {
    this.connection.assertCanExecute();
    const normalizedName = normalizeCollegeName(input.name);
    const threshold = (mockStorage.leaderboardConfig as any).size_threshold || 2000;
    const strength = input.studentStrength ?? null;
    const sizeCategory = strength !== null && strength >= threshold ? 'large' : 'small';

    const newCollege: CollegeRecord = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      normalized_name: normalizedName,
      aliases: input.aliases || [],
      city: input.city?.trim() || null,
      state: input.state?.trim() || null,
      logo_url: input.logoUrl?.trim() || null,
      student_strength: strength,
      size_category: sizeCategory,
      status: input.status || 'approved',
      partner_status: input.partnerStatus || 'interested',
      principal_name: input.principalName || null,
      principal_designation: input.principalDesignation || null,
      coordinator_name: input.coordinatorName || null,
      coordinator_email: input.coordinatorEmail || null,
      coordinator_phone: input.coordinatorPhone || null,
      logo_consent: Boolean(input.logoConsent),
      logo_consent_at: input.logoConsent ? new Date().toISOString() : null,
      milestone_target: input.milestoneTarget || 50,
      circular_issued: false,
      kit_sent: false,
      coordinator_access_token: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('colleges')
        .insert(newCollege)
        .select()
        .single();
      if (error) throw new Error(`Failed to create college: ${error.message}`);

      if (actorId) {
        await this.db.logLeaderboardAudit({
          actorId,
          action: 'CREATE_COLLEGE',
          targetType: 'college',
          targetId: data.id,
          reason: `College created with status ${data.status}`,
          details: { name: data.name },
        });
      }
      return data;
    }

    mockStorage.colleges.push(newCollege as any);
    if (actorId) {
      this.db.logLeaderboardAudit({
        actorId,
        action: 'CREATE_COLLEGE',
        targetType: 'college',
        targetId: newCollege.id,
        reason: `College created with status ${newCollege.status}`,
        details: { name: newCollege.name },
      });
    }
    return newCollege;
  }

  async resolveOrCreateCollege(params: {
    collegeName?: string;
    collegeId?: string;
    city?: string;
    state?: string;
  }): Promise<{ collegeId: string; collegeName: string; isNewPending: boolean } | null> {
    const rawName = params.collegeName?.trim();
    if (!rawName && !params.collegeId) return null;

    // 1. If collegeId is given, verify it exists
    if (params.collegeId) {
      try {
        const existing = await this.db.getCollegeById(params.collegeId);
        if (existing) {
          return { collegeId: existing.id, collegeName: existing.name, isNewPending: existing.status === 'pending' };
        }
      } catch {
        // Fall through to resolve by name
      }
    }

    if (!rawName) return null;

    const norm = normalizeCollegeName(rawName);

    if (this.connection.isLive && this.connection.client) {
      try {
        // 2. Look for matching college by normalized name
        const { data: matched } = await this.connection.client
          .from('colleges')
          .select('id, name, status')
          .eq('normalized_name', norm)
          .maybeSingle();

        if (matched) {
          return { collegeId: matched.id, collegeName: matched.name, isNewPending: matched.status === 'pending' };
        }

        // 3. Fallback: check exact name case-insensitive
        const { data: ilikeMatches } = await this.connection.client
          .from('colleges')
          .select('id, name, status')
          .ilike('name', rawName)
          .limit(1);

        if (ilikeMatches && ilikeMatches.length > 0) {
          const found = ilikeMatches[0];
          return { collegeId: found.id, collegeName: found.name, isNewPending: found.status === 'pending' };
        }

        // 4. Not found: create a new college record with status 'pending'
        const created = await this.db.createCollege({
          name: rawName,
          city: params.city?.trim() || undefined,
          state: params.state?.trim() || undefined,
          status: 'pending',
          partnerStatus: 'interested',
          aliases: [],
          logoConsent: false,
          milestoneTarget: 50,
        });
        return { collegeId: created.id, collegeName: created.name, isNewPending: true };
      } catch (err: any) {
        console.warn('[DatabaseService] Failed to auto-resolve or create college:', err?.message || err);
        return null;
      }
    } else {
      // Mock storage
      const matched = (mockStorage.colleges as any[]).find(
        (c) =>
          c.normalized_name === norm ||
          c.name.toLowerCase().trim() === rawName.toLowerCase() ||
          (Array.isArray(c.aliases) && c.aliases.some((a: string) => normalizeCollegeName(a) === norm))
      );
      if (matched) {
        return { collegeId: matched.id, collegeName: matched.name, isNewPending: matched.status === 'pending' };
      }

      const created = await this.db.createCollege({
        name: rawName,
        city: params.city?.trim() || undefined,
        state: params.state?.trim() || undefined,
        status: 'pending',
        partnerStatus: 'interested',
        aliases: [],
        logoConsent: false,
        milestoneTarget: 50,
      });
      return { collegeId: created.id, collegeName: created.name, isNewPending: true };
    }
  }

  async updateCollege(id: string, updates: UpdateCollegeInput, actorId?: string): Promise<CollegeRecord> {
    this.connection.assertCanExecute();
    const threshold = (mockStorage.leaderboardConfig as any).size_threshold || 2000;

    if (this.connection.isLive && this.connection.client) {
      const payload: Record<string, any> = { updated_at: new Date().toISOString() };
      if (updates.name !== undefined) {
        payload.name = updates.name.trim();
        payload.normalized_name = normalizeCollegeName(updates.name);
      }
      if (updates.city !== undefined) payload.city = updates.city?.trim() || null;
      if (updates.state !== undefined) payload.state = updates.state?.trim() || null;
      if (updates.logoUrl !== undefined) payload.logo_url = updates.logoUrl?.trim() || null;
      if (updates.aliases !== undefined) payload.aliases = updates.aliases;
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.partnerStatus !== undefined) payload.partner_status = updates.partnerStatus;
      if (updates.principalName !== undefined) payload.principal_name = updates.principalName;
      if (updates.principalDesignation !== undefined) payload.principal_designation = updates.principalDesignation;
      if (updates.coordinatorName !== undefined) payload.coordinator_name = updates.coordinatorName;
      if (updates.coordinatorEmail !== undefined) payload.coordinator_email = updates.coordinatorEmail;
      if (updates.coordinatorPhone !== undefined) payload.coordinator_phone = updates.coordinatorPhone;
      if (updates.logoConsent !== undefined) {
        payload.logo_consent = updates.logoConsent;
        payload.logo_consent_at = updates.logoConsent ? new Date().toISOString() : null;
      }
      if (updates.milestoneTarget !== undefined) payload.milestone_target = updates.milestoneTarget;
      if (updates.circularIssued !== undefined) payload.circular_issued = updates.circularIssued;
      if (updates.kitSent !== undefined) payload.kit_sent = updates.kitSent;
      if (updates.studentStrength !== undefined) {
        payload.student_strength = updates.studentStrength;
        payload.size_category = updates.studentStrength !== null && updates.studentStrength >= threshold ? 'large' : 'small';
      }

      const { data, error } = await this.connection.client
        .from('colleges')
        .update(payload)
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(`Failed to update college: ${error.message}`);

      if (actorId) {
        await this.db.logLeaderboardAudit({
          actorId,
          action: 'UPDATE_COLLEGE',
          targetType: 'college',
          targetId: id,
          reason: 'Admin updated college details',
          details: updates,
        });
      }
      return {
        ...data,
        partnerStatus: data.partner_status || data.partnerStatus || 'interested',
        principalName: data.principal_name || data.principalName || '',
        principalDesignation: data.principal_designation || data.principalDesignation || 'Principal',
        coordinatorName: data.coordinator_name || data.coordinatorName || '',
        coordinatorEmail: data.coordinator_email || data.coordinatorEmail || '',
        coordinatorPhone: data.coordinator_phone || data.coordinatorPhone || '',
        studentStrength: data.student_strength ?? data.studentStrength ?? null,
        sizeCategory: data.size_category || data.sizeCategory || 'small',
        circularIssued: Boolean(data.circular_issued ?? data.circularIssued),
        kitSent: Boolean(data.kit_sent ?? data.kitSent),
        logoConsent: Boolean(data.logo_consent ?? data.logoConsent),
        logoUrl: data.logo_url || data.logoUrl || '',
      };
    }

    const index = (mockStorage.colleges as any[]).findIndex((c) => c.id === id);
    if (index === -1) throw new Error(`College ${id} not found`);

    const col = (mockStorage.colleges as any[])[index];
    if (updates.name) {
      col.name = updates.name.trim();
      col.normalized_name = normalizeCollegeName(updates.name);
    }
    if (updates.city !== undefined) col.city = updates.city?.trim() || null;
    if (updates.state !== undefined) col.state = updates.state?.trim() || null;
    if (updates.logoUrl !== undefined) {
      col.logo_url = updates.logoUrl?.trim() || null;
      col.logoUrl = updates.logoUrl?.trim() || null;
    }
    if (updates.aliases) col.aliases = updates.aliases;
    if (updates.status) col.status = updates.status;
    if (updates.partnerStatus) {
      col.partner_status = updates.partnerStatus;
      col.partnerStatus = updates.partnerStatus;
    }
    if (updates.principalName !== undefined) {
      col.principal_name = updates.principalName;
      col.principalName = updates.principalName;
    }
    if (updates.principalDesignation !== undefined) {
      col.principal_designation = updates.principalDesignation;
      col.principalDesignation = updates.principalDesignation;
    }
    if (updates.coordinatorName !== undefined) {
      col.coordinator_name = updates.coordinatorName;
      col.coordinatorName = updates.coordinatorName;
    }
    if (updates.coordinatorEmail !== undefined) {
      col.coordinator_email = updates.coordinatorEmail;
      col.coordinatorEmail = updates.coordinatorEmail;
    }
    if (updates.coordinatorPhone !== undefined) {
      col.coordinator_phone = updates.coordinatorPhone;
      col.coordinatorPhone = updates.coordinatorPhone;
    }
    if (updates.logoConsent !== undefined) {
      col.logo_consent = updates.logoConsent;
      col.logoConsent = updates.logoConsent;
      col.logo_consent_at = updates.logoConsent ? new Date().toISOString() : null;
    }
    if (updates.milestoneTarget !== undefined) col.milestone_target = updates.milestoneTarget;
    if (updates.circularIssued !== undefined) {
      col.circular_issued = updates.circularIssued;
      col.circularIssued = updates.circularIssued;
    }
    if (updates.kitSent !== undefined) {
      col.kit_sent = updates.kitSent;
      col.kitSent = updates.kitSent;
    }
    if (updates.studentStrength !== undefined) {
      col.student_strength = updates.studentStrength;
      col.studentStrength = updates.studentStrength;
      col.size_category = updates.studentStrength !== null && updates.studentStrength >= threshold ? 'large' : 'small';
      col.sizeCategory = col.size_category;
    }
    col.updated_at = new Date().toISOString();

    if (actorId) {
      this.db.logLeaderboardAudit({
        actorId,
        action: 'UPDATE_COLLEGE',
        targetType: 'college',
        targetId: id,
        reason: 'Admin updated college details',
        details: updates,
      });
    }
    return {
      ...col,
      partnerStatus: col.partner_status || col.partnerStatus || 'interested',
      principalName: col.principal_name || col.principalName || '',
      principalDesignation: col.principal_designation || col.principalDesignation || 'Principal',
      coordinatorName: col.coordinator_name || col.coordinatorName || '',
      coordinatorEmail: col.coordinator_email || col.coordinatorEmail || '',
      coordinatorPhone: col.coordinator_phone || col.coordinatorPhone || '',
      studentStrength: col.student_strength ?? col.studentStrength ?? null,
      sizeCategory: col.size_category || col.sizeCategory || 'small',
      circularIssued: Boolean(col.circular_issued ?? col.circularIssued),
      kitSent: Boolean(col.kit_sent ?? col.kitSent),
      logoConsent: Boolean(col.logo_consent ?? col.logoConsent),
      logoUrl: col.logo_url || col.logoUrl || '',
    };
  }

  async mergeColleges(sourceCollegeId: string, targetCollegeId: string, reason: string, actorId?: string) {
    this.connection.assertCanExecute();
    if (sourceCollegeId === targetCollegeId) {
      throw new Error('Source and target colleges cannot be the same');
    }

    const source = await this.db.getCollegeById(sourceCollegeId);
    const target = await this.db.getCollegeById(targetCollegeId);
    if (!source) throw new Error(`Source college ${sourceCollegeId} not found`);
    if (!target) throw new Error(`Target college ${targetCollegeId} not found`);

    // Combine aliases
    const combinedAliases = Array.from(
      new Set([
        ...(target.aliases || []),
        source.name,
        ...(source.aliases || []),
      ])
    ).filter(Boolean);

    if (this.connection.isLive && this.connection.client) {
      // 1. Repoint all participants
      const { error: repointErr } = await this.connection.client
        .from('participants')
        .update({ college_id: targetCollegeId, college: target.name })
        .eq('college_id', sourceCollegeId);
      if (repointErr) throw new Error(`Failed to repoint participants: ${repointErr.message}`);

      // 2. Update target with combined aliases
      await this.connection.client
        .from('colleges')
        .update({ aliases: combinedAliases, updated_at: new Date().toISOString() })
        .eq('id', targetCollegeId);

      // 3. Delete source college
      await this.connection.client.from('colleges').delete().eq('id', sourceCollegeId);

      // 4. Audit log
      await this.db.logLeaderboardAudit({
        actorId,
        action: 'MERGE_COLLEGES',
        targetType: 'college',
        targetId: targetCollegeId,
        reason,
        details: { sourceCollegeId, sourceCollegeName: source.name, targetCollegeName: target.name },
      });

      return { success: true, targetCollegeId, mergedSource: source.name };
    }

    // In-memory mock merge
    // 1. Repoint participants
    let repointedCount = 0;
    (mockStorage.participants as any[]).forEach((p) => {
      if (p.college_id === sourceCollegeId) {
        p.college_id = targetCollegeId;
        p.college = target.name;
        repointedCount++;
      }
    });

    // 2. Update target aliases
    const targetCol = (mockStorage.colleges as any[]).find((c) => c.id === targetCollegeId);
    if (targetCol) {
      targetCol.aliases = combinedAliases;
      targetCol.updated_at = new Date().toISOString();
    }

    // 3. Remove source college
    mockStorage.colleges = (mockStorage.colleges as any[]).filter((c) => c.id !== sourceCollegeId);

    // 4. Audit log
    this.db.logLeaderboardAudit({
      actorId,
      action: 'MERGE_COLLEGES',
      targetType: 'college',
      targetId: targetCollegeId,
      reason,
      details: { sourceCollegeId, sourceCollegeName: source.name, targetCollegeName: target.name, repointedCount },
    });

    return { success: true, targetCollegeId, mergedSource: source.name, repointedCount };
  }

  async deleteCollege(id: string, actorId?: string) {
    this.connection.assertCanExecute();
    const college = await this.db.getCollegeById(id);
    if (!college) throw new Error(`College ${id} not found`);

    if (this.connection.isLive && this.connection.client) {
      // Unlink participants
      await this.connection.client.from('participants').update({ college_id: null }).eq('college_id', id);
      const { error } = await this.connection.client.from('colleges').delete().eq('id', id);
      if (error) throw new Error(`Failed to delete college: ${error.message}`);
    } else {
      (mockStorage.participants as any[]).forEach((p) => {
        if (p.college_id === id) p.college_id = null;
      });
      mockStorage.colleges = (mockStorage.colleges as any[]).filter((c) => c.id !== id);
    }

    await this.db.logLeaderboardAudit({
      actorId,
      action: 'DELETE_COLLEGE',
      targetType: 'college',
      targetId: id,
      reason: `Deleted college ${college.name}`,
    });

    return { success: true };
  }

  /**
   * Retrieves all approved partner colleges in alphabetical order with logo consent.
   * Strips all ranks, scores, and participant counts so every college appears equally.
   */
  async getPartnerWallColleges() {
    this.connection.assertCanExecute();
    let colleges: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const seen = new Set<string>();
      while (true) {
        const offset = colleges.length;
        const { data, error } = await this.connection.client
          .from('colleges')
          .select('id, name, city, state, logo_url, partner_status, logo_consent')
          .eq('status', 'approved')
          .eq('partner_status', 'partner')
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(offset, offset + 199);
        if (error || !Array.isArray(data)) throw new Error('Unable to load partner colleges.');
        if (!data.length) break;
        for (const row of data) {
          if (!row || typeof row.id !== 'string' || !row.id || seen.has(row.id)) {
            throw new Error('Unable to load partner colleges.');
          }
          seen.add(row.id);
          colleges.push(row);
        }
      }
    } else {
      colleges = (mockStorage.colleges as any[])
        .filter((c) => c.status === 'approved' && c.partner_status === 'partner')
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    return colleges.map((c) => ({
      id: c.id,
      name: c.name,
      city: c.city || null,
      state: c.state || null,
      logoUrl: c.logo_consent ? c.logo_url || null : null,
      partnerStatus: c.partner_status || 'partner',
    }));
  }

  /**
   * Onboards a partner college from the institutional partner form.
   */
  async listCollegeContactRequests() {
    this.connection.assertCanExecute();
    if (this.connection.client) {
      const { data, error } = await this.connection.client.from('college_contact_change_requests').select('*').order('created_at', { ascending: false });
      if (error) throw new Error('Unable to list change requests');
      return data || [];
    }
    return mockStorage.collegeContactRequests;
  }

  async reviewCollegeContactRequest(id: string, status: 'approved' | 'rejected', actor: string) {
    this.connection.assertCanExecute();
    if (this.connection.client) {
      const { data, error } = await this.connection.client.rpc('review_college_contact_request', { p_id: id, p_status: status, p_actor: actor === 'system_admin' ? null : actor });
      if (error) throw new Error('Unable to review request');
      return data;
    }
    const row = mockStorage.collegeContactRequests.find(r => r.id === id);
    if (!row || row.status !== 'pending') throw new Error('Pending request not found');
    if (status === 'approved') await this.db.updateCollege(row.college_id, row.proposed_fields);
    Object.assign(row, { status, reviewed_by: actor, reviewed_at: new Date().toISOString() });
    return row;
  }

  async onboardPartnerCollege(params: {
    collegeId?: string;
    collegeName: string;
    city?: string;
    state?: string;
    principalName: string;
    principalDesignation: string;
    coordinatorName: string;
    coordinatorEmail: string;
    coordinatorPhone: string;
    logoUrl?: string;
    logoConsent: boolean;
  }) {
    this.connection.assertCanExecute();
    const cleanName = params.collegeName.trim();
    const norm = cleanName.toLowerCase().replace(/[.,/#!$%^&*;:{}=\-_`~()'"]/g, '').replace(/\s+/g, ' ').trim();

    let targetCollege: any = null;
    if (params.collegeId) {
      targetCollege = await this.db.getCollegeById(params.collegeId);
    }
    if (!targetCollege) {
      const existing = (mockStorage.colleges as any[]).find((c) => c.normalized_name === norm);
      if (existing) targetCollege = existing;
    }

    if (targetCollege) {
      const row = {
        id: crypto.randomUUID(), college_id: targetCollege.id,
        proposed_fields: params, status: 'pending', created_at: new Date().toISOString(), reviewed_by: null, reviewed_at: null
      };
      if (this.connection.client) {
        const { error } = await this.connection.client.from('college_contact_change_requests').insert(row);
        if (error) throw new Error('Unable to submit change request');
      } else mockStorage.collegeContactRequests.push(row);
      return { id: targetCollege.id, name: targetCollege.name, submittedForReview: true };
    }

    // Create new college record with 'interested' partner status
    return this.db.createCollege({
      name: cleanName,
      city: params.city,
      state: params.state,
      logoUrl: params.logoUrl,
      status: 'pending',
      partnerStatus: 'interested',
      principalName: params.principalName,
      principalDesignation: params.principalDesignation,
      coordinatorName: params.coordinatorName,
      coordinatorEmail: params.coordinatorEmail,
      coordinatorPhone: params.coordinatorPhone,
      logoConsent: params.logoConsent,
      milestoneTarget: 50,
    });
  }

  private async findApprovedSpocCollege(coordinatorEmail: string, columns: 'id' | '*', requireVerified = false) {
    this.connection.assertCanExecute();
    const email = coordinatorEmail.trim().toLowerCase();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('colleges')
        .select(columns)
        .eq('coordinator_email', email)
        .eq('status', 'approved')
        .maybeSingle();
      if (error && requireVerified) throw new Error('Unable to verify your approved campus.');
      return data;
    }
    return (mockStorage.colleges as any[]).find(
      (college) => college.coordinator_email?.toLowerCase() === email && college.status === 'approved'
    );
  }

  async hasApprovedSpocCollege(coordinatorEmail: string): Promise<boolean> {
    return Boolean(await this.findApprovedSpocCollege(coordinatorEmail, 'id'));
  }

  /**
   * Retrieves isolated coordinator dashboard metrics for an authenticated coordinator email.
   * Completely isolated: never exposes relative ranks, peer metrics, or comparisons.
   */
  async getCollegePrivateDashboard(coordinatorEmail: string): Promise<any> {
    const college: any = await this.findApprovedSpocCollege(coordinatorEmail, '*', true);
    if (!college) {
      throw new SpocCollegeNotAssignedError();
    }

    // Load participants
    let participants: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await this.connection.client
          .from('participants')
          .select('id,name,email,degree,graduation_year,participant_status,age_category,edition_slug,confirmation_status,college_id,verification_status,verified_at,created_at,theme,idea_submitted,idea_submitted_at,attendance_confirmed,team_id')
          .eq('college_id', college.id)
          .eq('edition_slug', '2026')
          .order('id')
          .range(offset, offset + 499);
        if (error || !Array.isArray(data)) throw new Error('Unable to load student roster');
        participants.push(...data);
        if (data.length < 500) break;
      }
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.db.collegeEligibleParticipants(participants);


    const collegeParticipants = participants.filter((p) => p.college_id === college.id);
    const verifiedParticipants = collegeParticipants.filter((p) => p.verification_status === 'verified').length;
    const teamIds = new Set(collegeParticipants.map((p) => p.team_id).filter(Boolean));
    const ideaSubmissions = collegeParticipants.filter((p) => p.idea_submitted).length;
    const confirmedAttendances = collegeParticipants.filter((p) => p.attendance_confirmed).length;

    const themeBreakdown: Record<string, number> = {};
    for (const p of collegeParticipants) {
      if (p.verification_status === 'verified') {
        const t = p.theme || 'Open Innovation';
        themeBreakdown[t] = (themeBreakdown[t] || 0) + 1;
      }
    }

    const milestoneTarget = college.milestone_target || 50;
    const milestoneProgressPercent = Math.min(100, Math.round((verifiedParticipants / milestoneTarget) * 100));
    const nextMilestoneRemaining = Math.max(0, milestoneTarget - verifiedParticipants);

    // Show campus activity indicators, never comparisons or implied contest ranks.
    const config = await this.db.getLeaderboardConfig();
    const autoAwards = LeaderboardEngine.calculateAutoAwards({
      colleges: [college],
      participants,
      config,
    });

    const leadingAwards = autoAwards
      .filter((a) => a.leadingCollegeId === college.id)
      .map((a) => ({
        categoryId: a.categoryId,
        categoryName: a.categoryName,
        description: a.description,
        status: 'leading' as const,
      }));

    // Published awards from awards table
    let publishedAwards: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('awards')
        .select('category_id, note, awarded_at, award_categories(name)')
        .eq('college_id', college.id)
        .eq('published', true);
      if (error || !Array.isArray(data)) throw new Error('Unable to load published campus awards.');
      publishedAwards = data.map((x: any) => ({
        categoryId: x.category_id,
        categoryName: x.award_categories?.name || x.category_id,
        note: x.note,
        awardedAt: x.awarded_at,
      }));
    } else {
      publishedAwards = (mockStorage.awards as any[])
        .filter((a) => a.college_id === college.id && a.published)
        .map((a) => {
          const cat = (mockStorage.awardCategories as any[]).find((c) => c.id === a.category_id);
          return {
            categoryId: a.category_id,
            categoryName: cat?.name || a.category_id,
            note: a.note,
            awardedAt: a.awarded_at,
          };
        });
    }

    return {
      college: {
        id: college.id,
        name: college.name,
        city: college.city || null,
        state: college.state || null,
        logoUrl: college.logo_url || null,
        partnerStatus: college.partner_status || 'partner',
        principalName: college.principal_name || null,
        principalDesignation: college.principal_designation || null,
        coordinatorName: college.coordinator_name || null,
        coordinatorEmail: college.coordinator_email || null,
        coordinatorPhone: college.coordinator_phone || null,
        milestoneTarget,
        circularIssued: Boolean(college.circular_issued),
        kitSent: Boolean(college.kit_sent),
      },
      circularKit: buildCollegeCircularKit({
        name: college.name,
        coordinatorName: college.coordinator_name,
        coordinatorEmail: college.coordinator_email,
        principalName: college.principal_name,
        principalDesignation: college.principal_designation,
      }),
      metrics: {
        verifiedParticipants,
        registeredTeams: teamIds.size,
        ideaSubmissions,
        confirmedAttendances,
        milestoneTarget,
        milestoneProgressPercent,
        nextMilestoneRemaining,
      },
      roster: collegeParticipants.map(p => ({
        name: p.name || '', degree: p.degree || '', graduationYear: p.graduation_year || '',
        teamId: p.team_id || '', verificationStatus: p.verification_status || 'unverified',
        attendanceConfirmed: Boolean(p.attendance_confirmed),
      })),
      themeBreakdown,
      leadingAwards,
      publishedAwards,
    };
  }

  async importCollegesCSV(csvText: string, actorId?: string) {
    this.connection.assertCanExecute();
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) {
      throw new Error('CSV file contains no data rows');
    }

    // Expected header: name, city, state, student_strength
    const header = lines[0].toLowerCase().split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
    const nameIdx = header.findIndex((h) => h === 'name' || h === 'college' || h === 'collegename');
    const cityIdx = header.findIndex((h) => h === 'city' || h === 'district');
    const stateIdx = header.findIndex((h) => h === 'state');
    const strengthIdx = header.findIndex((h) => h.includes('strength') || h.includes('students') || h.includes('size'));

    if (nameIdx === -1) {
      throw new Error("CSV must have a 'name' column");
    }

    const created: string[] = [];
    const skipped: string[] = [];

    const existingColleges = await this.db.getColleges('', 'all');
    const existingNorms = new Set(existingColleges.map((c) => c.normalized_name));

    for (let i = 1; i < lines.length; i++) {
      const row = lines[i].split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
      const rawName = row[nameIdx];
      if (!rawName || rawName.length < 2) continue;

      const norm = normalizeCollegeName(rawName);
      if (existingNorms.has(norm)) {
        skipped.push(rawName);
        continue;
      }

      const city = cityIdx !== -1 ? row[cityIdx] : undefined;
      const state = stateIdx !== -1 ? row[stateIdx] : undefined;
      let strength: number | undefined;
      if (strengthIdx !== -1 && row[strengthIdx]) {
        const parsed = parseInt(row[strengthIdx], 10);
        if (!isNaN(parsed) && parsed >= 0) strength = parsed;
      }

      await this.db.createCollege(
        {
          name: rawName,
          city,
          state,
          studentStrength: strength,
          aliases: [],
          status: 'approved',
        },
        actorId
      );
      existingNorms.add(norm);
      created.push(rawName);
    }

    return {
      success: true,
      totalRows: lines.length - 1,
      createdCount: created.length,
      skippedCount: skipped.length,
      createdColleges: created,
    };
  }

  async backfillParticipantColleges() {
    this.connection.assertCanExecute();
    const colleges = await this.db.getColleges('', 'approved', true);
    let participants: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client.from('participants').select('*');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }

    let matchedCount = 0;
    const unmatchedList: Array<{ participantId: string; collegeText: string }> = [];

    for (const p of participants) {
      if (p.college_id) continue; // Already matched
      if (!p.college) continue;

      const pNorm = normalizeCollegeName(p.college);
      const matched = colleges.find(
        (c) =>
          c.normalized_name === pNorm ||
          (Array.isArray(c.aliases) && c.aliases.some((a: string) => normalizeCollegeName(a) === pNorm))
      );

      if (matched) {
        p.college_id = matched.id;
        if (this.connection.isLive && this.connection.client) {
          await this.connection.client
            .from('participants')
            .update({ college_id: matched.id })
            .eq('id', p.id);
        }
        matchedCount++;
      } else {
        unmatchedList.push({ participantId: p.id, collegeText: p.college });
      }
    }

    return {
      success: true,
      matchedCount,
      unmatchedCount: unmatchedList.length,
      unmatched: unmatchedList,
    };
  }
}
