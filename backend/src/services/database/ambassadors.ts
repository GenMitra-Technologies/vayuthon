import {
  generateAmbassadorCode,
  buildReferralLink,
  detectSuspiciousPatterns,
  isValidReferralCodeFormat,
  normalizeReferralMilestones,
  DEFAULT_SITE_URL,
  type ReferredSquadRecord,
} from '../../../../shared/referrals.ts';
import { createClient } from '@supabase/supabase-js';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

function createMockRecoveryLink(redirectTo: string, userId: string): string {
  for (const [token, recovery] of mockStorage.passwordRecoveryTokens) {
    if (recovery.userId === userId || recovery.expiresAt <= Date.now()) {
      mockStorage.passwordRecoveryTokens.delete(token);
    }
  }
  const tokenHash = crypto.randomUUID();
  mockStorage.passwordRecoveryTokens.set(tokenHash, { userId, expiresAt: Date.now() + 60 * 60 * 1000 });
  const link = new URL(redirectTo);
  link.hash = new URLSearchParams({ token_hash: tokenHash, type: 'recovery' }).toString();
  return link.href;
}

export class AmbassadorsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive' | 'publicSiteUrl' | 'serviceRoleKey' | 'supabaseAnonKey' | 'supabaseUrl'>;
  private readonly db: Pick<
    DatabaseService,
    | 'getAmbassadorById'
    | 'getAmbassadorForAuthUser'
    | 'getAmbassadorLeaderboard'
    | 'getAmbassadorMilestoneEvents'
    | 'getEventConfig'
    | 'getProfile'
    | 'getRoleGrants'
    | 'getQualifiedReferrals'
    | 'getReferralSquadProgress'
    | 'getTeamForUser'
    | 'updateAmbassadorAuthAccess'
  >;

  constructor(
    connection: AmbassadorsService['connection'],
    db: AmbassadorsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getAmbassadorForAuthUser(authUserId: string) {
    this.connection.assertCanExecute();
    if (!authUserId) return null;
    if (this.connection.isLive && this.connection.client) {
      const profile = await this.db.getProfile(authUserId);
      if (profile?.role === 'admin' || profile?.role === 'super_admin') return null;
      const fields = 'id,edition_slug,name,type,college,referral_code,status,auth_user_id,email';
      const { data, error } = await this.connection.client.from('ambassadors')
        .select(fields)
        .eq('auth_user_id', authUserId).maybeSingle();
      if (error) throw new Error(error.message);
      if (data || !profile?.email) return data;

      const email = profile.email.toLowerCase().trim();
      const { data: match, error: matchError } = await this.connection.client.from('ambassadors')
        .select(fields)
        .ilike('email', email)
        .is('auth_user_id', null)
        .maybeSingle();
      if (matchError) throw new Error(matchError.message);
      if (!match || match.email?.trim().toLowerCase() !== email) return null;

      const { data: linked, error: linkError } = await this.connection.client.from('ambassadors')
        .update({ auth_user_id: authUserId, updated_at: new Date().toISOString() })
        .eq('id', match.id)
        .is('auth_user_id', null)
        .select(fields)
        .maybeSingle();
      if (linkError) throw new Error(linkError.message);
      return linked;
    }

    const profile = mockStorage.profiles.find((item: any) => item.id === authUserId);
    if (profile?.role === 'admin' || profile?.role === 'super_admin') return null;
    let ambassador = mockStorage.ambassadors.find((item: any) => item.auth_user_id === authUserId) || null;
    if (!ambassador) {
      const profileEmail = typeof profile?.email === 'string' ? profile.email.toLowerCase() : '';
      if (profileEmail) {
        const matched = mockStorage.ambassadors.find((item: any) => item.email?.toLowerCase() === profileEmail && !item.auth_user_id);
        if (matched) {
          matched.auth_user_id = authUserId;
          ambassador = matched;
        }
      }
    }
    return ambassador;
  }

  async getAmbassadorDashboardForAuthUser(authUserId: string, editionSlug = '2026') {
    const ambassador = await this.db.getAmbassadorForAuthUser(authUserId);
    if (!ambassador || ambassador.status !== 'approved') return null;
    const config = await this.db.getEventConfig(editionSlug).catch(() => null);
    const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);
    const qualified = ambassador.referral_code ? await this.db.getQualifiedReferrals(ambassador.referral_code, config?.referrals_contest_end_at, editionSlug) : [];
    const squadProgress = ambassador.referral_code ? await this.db.getReferralSquadProgress(ambassador.referral_code, config?.referrals_contest_end_at, editionSlug) : [];
    const paidCount = qualified.length;
    const board = await this.db.getAmbassadorLeaderboard(editionSlug);
    const rows = ambassador.type === 'influencer' ? board.influencers : board.studentAmbassadors;
    const rank = rows.find((row: any) => row.id === ambassador.id)?.rank ?? null;
    const nextMilestone = milestones.find((item) => item.threshold > paidCount) || null;
    const siteUrl = this.connection.publicSiteUrl || DEFAULT_SITE_URL;
    return {
      referralCode: ambassador.referral_code,
      referralLink: buildReferralLink(ambassador.referral_code, siteUrl),
      paidCount,
      squadProgress,
      rank,
      category: ambassador.type,
      milestones: milestones.map((item) => ({ ...item, reached: paidCount >= item.threshold })),
      nextMilestone: nextMilestone ? { ...nextMilestone, squadsAway: nextMilestone.threshold - paidCount } : null,
      contestEndAt: config?.referrals_contest_end_at || null,
    };
  }

  private async findAuthUserByEmail(email: string) {
    if (!this.connection.client) return null;
    const normalized = email.toLowerCase().trim();
    for (let page = 1; page <= 100; page += 1) {
      const { data, error } = await this.connection.client.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      const users = data.users || [];
      const existing = users.find((user) => user.email?.toLowerCase() === normalized);
      if (existing) return existing;
      if (users.length < 1000) return null;
    }
    throw new Error('Auth user lookup exceeded the supported page limit.');
  }

  async provisionAmbassadorAuthAndGenerateSetupLink(ambassadorId: string, redirectTo: string) {
    this.connection.assertCanExecute();
    const ambassador = await this.db.getAmbassadorById(ambassadorId);
    if (!ambassador) throw new Error('Ambassador not found');
    let authUserId: string | null = (ambassador as any).auth_user_id || null;

    if (this.connection.isLive && this.connection.client) {
      let authUser = authUserId ? null : await this.findAuthUserByEmail(ambassador.email);
      if (authUserId) {
        const { data, error } = await this.connection.client.auth.admin.getUserById(authUserId);
        if (error) throw new Error(error.message);
        authUser = data.user;
      }
      let existingUser = Boolean(authUser);
      if (!authUser) {
        const { data, error } = await this.connection.client.auth.admin.createUser({
          email: ambassador.email,
          email_confirm: true,
          app_metadata: { account_type: 'ambassador' },
          user_metadata: { full_name: ambassador.name },
        });
        if (error) {
          if (/already (registered|exists)/i.test(error.message)) {
            authUser = await this.findAuthUserByEmail(ambassador.email);
            existingUser = Boolean(authUser);
          }
          else throw new Error(error.message);
        } else authUser = data.user;
      }
      if (!authUser) throw new Error('Could not create or locate the ambassador authentication account.');
      const existingProfile = await this.db.getProfile(authUser.id);
      if (existingProfile?.role === 'admin' || existingProfile?.role === 'super_admin') {
        throw new Error('This email belongs to an admin account. Ask the applicant to use a different email address.');
      }
      authUserId = authUser.id;
      const { error: linkError } = await this.connection.client.from('ambassadors').update({ auth_user_id: authUserId, updated_at: new Date().toISOString() }).eq('id', ambassadorId);
      if (linkError) throw new Error(linkError.message);
      if (existingUser) return { setupLink: undefined, authUserId, existingUser };
      const { data, error } = await this.connection.client.auth.admin.generateLink({
        type: 'recovery',
        email: ambassador.email,
        options: { redirectTo },
      });
      if (error) throw new Error(error.message);
      const tokenHash = data.properties?.hashed_token;
      if (!tokenHash) throw new Error('Supabase did not return a password setup token.');
      const setupLink = new URL(redirectTo);
      setupLink.hash = new URLSearchParams({ token_hash: tokenHash, type: 'recovery' }).toString();
      return { setupLink: setupLink.href, authUserId, existingUser };
    }

    let authUser = authUserId ? mockStorage.users.find((user: any) => user.id === authUserId) : mockStorage.users.find((user: any) => user.email?.toLowerCase() === ambassador.email.toLowerCase());
    const existingUser = Boolean(authUser);
    const profile = authUser ? mockStorage.profiles.find((item: any) => item.id === (authUser as any).id) : null;
    if (profile?.role === 'admin' || profile?.role === 'super_admin') {
      throw new Error('This email belongs to an admin account. Ask the applicant to use a different email address.');
    }
    if (!authUser) {
      authUser = { id: `usr_${crypto.randomUUID()}`, email: ambassador.email.toLowerCase(), fullName: ambassador.name, role: 'ambassador', password: null, created_at: new Date().toISOString(), banned: false };
      mockStorage.users.push(authUser);
      mockStorage.profiles.push({ id: authUser.id, email: ambassador.email.toLowerCase(), full_name: ambassador.name, role: 'ambassador' });
    }
    authUserId = String((authUser as any).id);
    (ambassador as any).auth_user_id = authUserId;
    if (existingUser) return { setupLink: undefined, authUserId, existingUser };
    return { setupLink: createMockRecoveryLink(redirectTo, authUserId), authUserId, existingUser };
  }

  async generateAmbassadorPasswordResetLink(ambassadorId: string, redirectTo: string, actorId: string) {
    this.connection.assertCanExecute();
    const ambassador = await this.db.getAmbassadorById(ambassadorId);
    if (!ambassador || ambassador.status !== 'approved' || !(ambassador as any).auth_user_id) throw new Error('Approved ambassador auth account not found.');
    let link: string;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.auth.admin.generateLink({ type: 'recovery', email: ambassador.email, options: { redirectTo } });
      if (error) throw new Error(error.message);
      const tokenHash = data.properties?.hashed_token;
      if (!tokenHash) throw new Error('Supabase did not return a password reset token.');
      const resetLink = new URL(redirectTo);
      resetLink.hash = new URLSearchParams({ token_hash: tokenHash, type: 'recovery' }).toString();
      link = resetLink.href;
      const { data: audit, error: auditError } = await this.connection.client.from('ambassador_auth_audit').insert({ ambassador_id: ambassadorId, auth_user_id: (ambassador as any).auth_user_id, action: 'password_reset_link_generated', actor_id: actorId }).select('id,created_at,actor_id').single();
      if (auditError) throw new Error(auditError.message);
      return { resetLink: link, audit };
    }
    link = createMockRecoveryLink(redirectTo, String(ambassador.auth_user_id));
    const audit = { id: crypto.randomUUID(), ambassador_id: ambassadorId, auth_user_id: (ambassador as any).auth_user_id, action: 'password_reset_link_generated', actor_id: actorId, created_at: new Date().toISOString() };
    mockStorage.ambassadorAuthAudit.push(audit);
    return { resetLink: link, audit: { id: audit.id, created_at: audit.created_at, actor_id: actorId } };
  }

  async claimAmbassadorPasswordResetRequest(email: string) {
    this.connection.assertCanExecute();
    const normalized = email.toLowerCase().trim();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
    const emailHash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.rpc('claim_ambassador_password_reset', { p_email_hash: emailHash });
      if (error) throw new Error(error.message);
      return data === true;
    }
    const now = Date.now();
    const previous = mockStorage.ambassadorPasswordResetRequests.get(emailHash) || 0;
    if (now - previous < 60 * 60 * 1000) return false;
    mockStorage.ambassadorPasswordResetRequests.set(emailHash, now);
    return true;
  }

  async requestAmbassadorPasswordReset(email: string, redirectTo: string) {
    this.connection.assertCanExecute();
    const normalized = email.toLowerCase().trim();
    let ambassador: any;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('ambassadors').select('id,auth_user_id,status').eq('email', normalized).eq('status', 'approved').maybeSingle();
      if (error) throw new Error(error.message);
      ambassador = data;
    } else ambassador = mockStorage.ambassadors.find((row: any) => row.email?.toLowerCase() === normalized && row.status === 'approved');
    if (!ambassador?.auth_user_id) return { success: true };
    if (this.connection.isLive && this.connection.client) {
      const authClient = createClient(this.connection.supabaseUrl, this.connection.supabaseAnonKey || this.connection.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await authClient.auth.resetPasswordForEmail(normalized, { redirectTo });
      if (error) throw new Error(error.message);
    } else {
      mockStorage.sentEmails.push({ to: normalized, template_type: 'supabase_password_recovery', redirectTo });
    }
    return { success: true };
  }

  async updateAmbassadorAuthAccess(ambassadorId: string, active: boolean) {
    this.connection.assertCanExecute();
    const ambassador = await this.db.getAmbassadorById(ambassadorId);
    const authUserId = (ambassador as any)?.auth_user_id;
    if (!authUserId) return { success: true };
    const profile = await this.db.getProfile(authUserId);
    const hasBaseRole = Boolean(profile?.role && profile.role !== 'ambassador');
    const team = profile?.email ? await this.db.getTeamForUser(authUserId, profile.email, 'id').catch(() => null) : null;
    const hasOtherRole = hasBaseRole || Boolean(team) || (await this.db.getRoleGrants(authUserId)).length > 0;
    const previouslyBannedByAmbassador = (ambassador as any).auth_access_banned_by_ambassador === true;

    if (this.connection.isLive && this.connection.client) {
      let currentlyBanned = false;
      if (!active) {
        const { data, error } = await this.connection.client.auth.admin.getUserById(authUserId);
        if (error) throw new Error(error.message);
        currentlyBanned = Boolean(data.user?.banned_until && Date.parse(data.user.banned_until) > Date.now());
      }
      const shouldBeBanned = !active && !hasOtherRole && (previouslyBannedByAmbassador || !currentlyBanned);
      const { error: flagError } = await this.connection.client.from('ambassadors').update({ auth_access_banned_by_ambassador: shouldBeBanned }).eq('id', ambassadorId);
      if (flagError) throw new Error(flagError.message);
      if (shouldBeBanned || (active && previouslyBannedByAmbassador) || (!active && hasOtherRole && previouslyBannedByAmbassador)) {
        const { error } = await this.connection.client.auth.admin.updateUserById(authUserId, { ban_duration: shouldBeBanned ? '876000h' : 'none' });
        if (error) {
          await this.connection.client.from('ambassadors').update({ auth_access_banned_by_ambassador: previouslyBannedByAmbassador }).eq('id', ambassadorId);
          throw new Error(error.message);
        }
      }
      (ambassador as any).auth_access_banned_by_ambassador = shouldBeBanned;
      return { success: true };
    }
    const user = mockStorage.users.find((item: any) => item.id === authUserId) as any;
    const currentlyBannedByOtherMechanism = Boolean(user?.banned && !previouslyBannedByAmbassador);
    const shouldBeBanned = !active && !hasOtherRole && (previouslyBannedByAmbassador || !currentlyBannedByOtherMechanism);
    if (user && (shouldBeBanned || previouslyBannedByAmbassador)) user.banned = shouldBeBanned;
    (ambassador as any).auth_access_banned_by_ambassador = shouldBeBanned;
    return { success: true };
  }

  async processAmbassadorMilestonesForTeam(teamId: string) {
    this.connection.assertCanExecute();
    let team: any;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('teams').select('id,edition_slug,referred_by_code,referrer_type,referrer_id').eq('id', teamId).maybeSingle();
      if (error) throw new Error(error.message);
      team = data;
    } else team = mockStorage.teams.find((item: any) => item.id === teamId);
    if (!team || !['student_ambassador', 'influencer'].includes(team.referrer_type || '') || !team.referred_by_code) return [];

    let ambassador: any;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('ambassadors').select('id,name,email,type,referral_code,status').eq('id', team.referrer_id).eq('status', 'approved').maybeSingle();
      if (error) throw new Error(error.message);
      ambassador = data;
    } else ambassador = mockStorage.ambassadors.find((item: any) => item.id === team.referrer_id && item.status === 'approved');
    if (!ambassador) return [];

    const config = await this.db.getEventConfig(team.edition_slug || '2026').catch(() => null);
    const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);
    const count = (await this.db.getQualifiedReferrals(ambassador.referral_code, config?.referrals_contest_end_at, team.edition_slug || '2026')).length;
    const created: any[] = [];
    for (const milestone of milestones.filter((item) => count >= item.threshold)) {
      if (this.connection.isLive && this.connection.client) {
        const { data, error } = await this.connection.client.from('ambassador_milestone_events').upsert({ ambassador_id: ambassador.id, threshold: milestone.threshold }, { onConflict: 'ambassador_id,threshold', ignoreDuplicates: true }).select('id,ambassador_id,threshold,reached_at,email_status').maybeSingle();
        if (error) throw new Error(error.message);
        if (data) created.push({ ...data, reward_label: milestone.reward_label });
      } else {
        const existing = mockStorage.ambassadorMilestoneEvents.find((item: any) => item.ambassador_id === ambassador.id && item.threshold === milestone.threshold);
        if (!existing) {
          const event = { id: crypto.randomUUID(), ambassador_id: ambassador.id, threshold: milestone.threshold, reached_at: new Date().toISOString(), email_status: 'pending', email_error: null, email_sent_at: null, reward_given: false, reward_given_at: null, reward_given_by: null };
          mockStorage.ambassadorMilestoneEvents.push(event);
          created.push({ ...event, reward_label: milestone.reward_label });
        }
      }
    }
    return created.map((event) => ({ ambassador: { id: ambassador.id, name: ambassador.name, email: ambassador.email, type: ambassador.type }, event, paidCount: count, editionSlug: team.edition_slug || '2026' }));
  }

  async updateAmbassadorMilestoneEmailStatus(eventId: string, status: 'sent' | 'failed' | 'skipped', error?: string | null) {
    const patch = { email_status: status, email_error: error || null, email_sent_at: status === 'sent' ? new Date().toISOString() : null };
    if (this.connection.isLive && this.connection.client) {
      const { data, error: updateError } = await this.connection.client.from('ambassador_milestone_events').update(patch).eq('id', eventId).select().single();
      if (updateError) throw new Error(updateError.message);
      return data;
    }
    const event = mockStorage.ambassadorMilestoneEvents.find((item: any) => item.id === eventId) as any;
    if (event) Object.assign(event, patch);
    return event;
  }

  async getAmbassadorMilestoneEvents(editionSlug = '2026') {
    let events: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('ambassador_milestone_events').select('*, ambassadors!inner(id,edition_slug,name,email,phone,type,college,referral_code)').eq('ambassadors.edition_slug', editionSlug).order('threshold', { ascending: true });
      if (error) throw new Error(error.message);
      events = data || [];
    } else {
      const ambassadorById = new Map(mockStorage.ambassadors.filter((item: any) => item.edition_slug === editionSlug).map((item: any) => [item.id, item]));
      events = mockStorage.ambassadorMilestoneEvents.flatMap((event: any) => {
        const ambassador = ambassadorById.get(event.ambassador_id);
        return ambassador ? [{ ...event, ambassadors: ambassador }] : [];
      });
    }
    return Promise.all(events.map(async (event) => {
      const ambassador = event.ambassadors;
      const qualified = await this.db.getQualifiedReferrals(ambassador.referral_code || '', null, editionSlug);
      return { ...event, ambassador, stillQualifies: qualified.length >= Number(event.threshold), noLongerQualifies: qualified.length < Number(event.threshold) };
    }));
  }

  async setAmbassadorMilestoneReward(eventId: string, given: boolean, actor: string) {
    const patch = { reward_given: given, reward_given_at: given ? new Date().toISOString() : null, reward_given_by: given ? actor : null };
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('ambassador_milestone_events').update(patch).eq('id', eventId).select().single();
      if (error) throw new Error(error.message);
      return data;
    }
    const event = mockStorage.ambassadorMilestoneEvents.find((item: any) => item.id === eventId) as any;
    if (!event) throw new Error('Milestone event not found');
    Object.assign(event, patch);
    return event;
  }

  async createAmbassadorApplication(params: {
    editionSlug?: string;
    name: string;
    email: string;
    phone: string;
    college?: string;
    year?: string;
    type: 'student_ambassador' | 'influencer';
    socialHandles?: Record<string, string>;
    audienceSize?: string;
    termsAccepted?: boolean;
    termsVersion?: string;
  }) {
    this.connection.assertCanExecute();
    if (params.termsAccepted === false) throw new Error('Contest rules acceptance is required.');
    const edition = params.editionSlug || '2026';
    const cleanEmail = params.email.toLowerCase().trim();
    const cleanPhone = params.phone.trim();

    if (this.connection.isLive && this.connection.client) {
      const { data: existing } = await this.connection.client
        .from('ambassadors')
        .select('id, status')
        .eq('edition_slug', edition)
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existing) {
        throw new Error(`An ambassador application with email '${cleanEmail}' already exists (status: ${existing.status}).`);
      }

      const { data, error } = await this.connection.client
        .from('ambassadors')
        .insert({
          edition_slug: edition,
          name: params.name.trim(),
          email: cleanEmail,
          phone: cleanPhone,
          college: params.college?.trim() || null,
          year: params.year?.trim() || null,
          type: params.type,
          social_handles: params.socialHandles || {},
          audience_size: params.audienceSize?.trim() || null,
          terms_accepted_at: params.termsAccepted === true ? new Date().toISOString() : null,
          terms_version: params.termsAccepted === true ? params.termsVersion || '2026-11-09-v1' : null,
          status: 'pending',
          email_status: 'pending',
          email_error: null,
          email_sent_at: null,
        })
        .select()
        .single();

      if (error) throw new Error(error.message);
      return data;
    }

    const existing = mockStorage.ambassadors.find(
      (a: any) => a.edition_slug === edition && (a.email as string)?.toLowerCase().trim() === cleanEmail
    );
    if (existing) {
      throw new Error(`An ambassador application with email '${cleanEmail}' already exists (status: ${(existing as any).status}).`);
    }

    const record = {
      id: crypto.randomUUID(),
      edition_slug: edition,
      name: params.name.trim(),
      email: cleanEmail,
      phone: cleanPhone,
      college: params.college?.trim() || null,
      year: params.year?.trim() || null,
      type: params.type,
      social_handles: params.socialHandles || {},
      audience_size: params.audienceSize?.trim() || null,
      terms_accepted_at: params.termsAccepted === true ? new Date().toISOString() : null,
      terms_version: params.termsAccepted === true ? params.termsVersion || '2026-11-09-v1' : null,
      status: 'pending',
      referral_code: null,
      notes: null,
      reviewed_at: null,
      email_status: 'pending',
      email_error: null,
      email_sent_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mockStorage.ambassadors.push(record);
    return record;
  }

  async getAllAmbassadors(editionSlug: string = '2026') {
    let ambassadors: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('ambassadors')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      ambassadors = data || [];
    } else {
      ambassadors = [...mockStorage.ambassadors]
        .filter((a: any) => a.edition_slug === editionSlug)
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    }

    const config = await this.db.getEventConfig(editionSlug).catch(() => null);
    const contestCutoff = config?.referrals_contest_end_at || null;
    const siteUrl = this.connection.publicSiteUrl || DEFAULT_SITE_URL;
    const milestoneEvents = await this.db.getAmbassadorMilestoneEvents(editionSlug);

    return Promise.all(
      ambassadors.map(async (amb: any) => {
        const qualified = amb.referral_code
          ? await this.db.getQualifiedReferrals(amb.referral_code, contestCutoff, editionSlug)
          : [];

        const referredSquads: ReferredSquadRecord[] = qualified.map((q) => ({
          id: q.team.id,
          publicId: q.team.public_id,
          teamName: q.team.team_name,
          captainName: q.team.captain_name,
          captainEmail: q.team.captain_email,
          captainPhone: q.team.captain_phone,
          status: q.team.status,
          paidAt: q.paymentTimestamp,
          amount: q.payment.amount,
        }));

        const suspiciousFlags = detectSuspiciousPatterns(referredSquads);

        const { dashboard_token_hash: _dashboardTokenHash, auth_user_id: _authUserId, auth_access_banned_by_ambassador: _authAccessBanFlag, ...safeAmbassador } = amb;
        return {
          ...safeAmbassador,
          email_status: amb.email_status || 'pending',
          email_error: amb.email_error || null,
          email_sent_at: amb.email_sent_at || null,
          paidCount: qualified.length,
          referralLink: amb.referral_code ? buildReferralLink(amb.referral_code, siteUrl) : null,
          referredSquads,
          suspiciousFlags,
          milestoneEvents: milestoneEvents.filter((event: any) => event.ambassador_id === amb.id).map((event: any) => ({ id: event.id, threshold: event.threshold, reachedAt: event.reached_at, emailStatus: event.email_status, emailError: event.email_error, emailSentAt: event.email_sent_at, stillQualifies: event.stillQualifies, noLongerQualifies: event.noLongerQualifies, rewardLabel: normalizeReferralMilestones(config?.referrals_milestone_thresholds).find((milestone) => milestone.threshold === Number(event.threshold))?.reward_label || '', rewardGiven: event.reward_given, rewardGivenAt: event.reward_given_at, rewardGivenBy: event.reward_given_by })),
        };
      })
    );
  }

  async countPendingApplications(editionSlug: string = '2026') {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { count, error } = await this.connection.client.from('ambassadors')
        .select('id', { count: 'exact', head: true })
        .eq('edition_slug', editionSlug).eq('status', 'pending');
      if (error) throw new Error(error.message);
      return count ?? 0;
    }
    return mockStorage.ambassadors.filter((ambassador: any) => ambassador.edition_slug === editionSlug && ambassador.status === 'pending').length;
  }

  async updateAmbassadorStatus(
    id: string,
    action: 'approved' | 'rejected' | 'suspended' | 'disqualified',
    options?: { customCode?: string; notes?: string }
  ) {
    this.connection.assertCanExecute();
    let current: any = null;

    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client.from('ambassadors').select('*').eq('id', id).maybeSingle();
      current = data;
    } else {
      current = mockStorage.ambassadors.find((a: any) => a.id === id);
    }

    if (!current) throw new Error(`Ambassador not found: ${id}`);
    const restoreAuthAccess = action === 'approved' && ['suspended', 'disqualified', 'rejected'].includes(current.status);
    if ((action === 'suspended' || action === 'disqualified') && !options?.notes?.trim()) {
      throw new Error('A reason is required to suspend or disqualify an ambassador.');
    }

    let referralCode = current.referral_code;
    if (action === 'approved' && !referralCode) {
      if (options?.customCode) {
        const clean = options.customCode.trim().toUpperCase();
        if (!isValidReferralCodeFormat(clean)) {
          throw new Error(`Invalid custom referral code format: ${options.customCode}`);
        }
        referralCode = clean;
      } else {
        referralCode = generateAmbassadorCode(current.type);
      }
    }

    const updates: Record<string, any> = {
      status: action,
      referral_code: referralCode,
      notes: options?.notes !== undefined ? options.notes : current.notes,
      status_reason: action === 'suspended' || action === 'disqualified' ? options?.notes?.trim() : null,
      reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('ambassadors')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      if (action !== 'approved') await this.db.updateAmbassadorAuthAccess(id, false);
      else if (restoreAuthAccess) await this.db.updateAmbassadorAuthAccess(id, true);
      return data;
    }

    Object.assign(current, updates);
    if (action !== 'approved') await this.db.updateAmbassadorAuthAccess(id, false);
    else if (restoreAuthAccess) await this.db.updateAmbassadorAuthAccess(id, true);
    return current;
  }

  async getAmbassadorById(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('ambassadors').select('*').eq('id', id).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    return mockStorage.ambassadors.find((a: any) => a.id === id) || null;
  }

  async updateAmbassadorEmailStatus(id: string, status: 'sent' | 'failed', error?: string | null) {
    this.connection.assertCanExecute();
    const updates: Record<string, any> = {
      email_status: status,
      email_error: error || null,
      email_sent_at: status === 'sent' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    };
    if (this.connection.isLive && this.connection.client) {
      const { data, error: updateErr } = await this.connection.client
        .from('ambassadors')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (updateErr) throw new Error(updateErr.message);
      return data;
    }
    const amb = mockStorage.ambassadors.find((a: any) => a.id === id);
    if (amb) {
      Object.assign(amb, updates);
    }
    return amb;
  }
}
