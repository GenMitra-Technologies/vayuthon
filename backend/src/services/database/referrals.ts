import { readAllPages } from '../paged-query.ts';
import {
  generateSquadReferralCode,
  buildReferralLink,
  isValidReferralCodeFormat,
  normalizeReferralMilestones,
  DEFAULT_SITE_URL,
} from '../../../../shared/referrals.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

const ambassadorSnapshotCategories = ['student_ambassador', 'influencer'] as const;

function latestAmbassadorSnapshotPair(rows: any[]) {
  const latest = Date.parse(rows[0]?.taken_at);
  if (!Number.isFinite(latest)) return null;
  const batch = rows.filter(row => Date.parse(row?.taken_at) === latest);
  const students = batch.find(row => row.category === 'student_ambassador');
  const influencers = batch.find(row => row.category === 'influencer');
  return batch.length === 2 && students && influencers ? { students, influencers } : null;
}

export class ReferralsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive' | 'publicSiteUrl'>;
  private readonly db: Pick<
    DatabaseService,
    | 'getAllAmbassadors'
    | 'getAmbassadorLeaderboard'
    | 'getEventConfig'
    | 'getQualifiedReferrals'
    | 'getTeamById'
    | 'isSquadRegisteredAndPaid'
    | 'listReferralLeaderboardSnapshots'
  >;

  constructor(
    connection: ReferralsService['connection'],
    db: ReferralsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async resolveReferralCode(
    code: string,
    captainEmail?: string,
    captainPhone?: string,
    editionSlug: string = '2026',
    options?: { requireAvailableLookup?: boolean },
  ): Promise<{ code: string; type: 'squad' | 'student_ambassador' | 'influencer'; id: string; name: string } | null> {
    if (!code || typeof code !== 'string') return null;
    const cleanCode = code.trim().toUpperCase();
    if (!isValidReferralCodeFormat(cleanCode)) return null;

    const config = options?.requireAvailableLookup
      ? await this.db.getEventConfig(editionSlug)
      : await this.db.getEventConfig(editionSlug).catch(() => null);
    if (config && config.referrals_enabled === false) return null;

    const normEmail = captainEmail?.toLowerCase().trim() || '';
    const normPhone = captainPhone?.replace(/\D/g, '') || '';

    // 1. Check approved ambassadors
    if (this.connection.isLive && this.connection.client) {
      const { data: ambassador, error } = await this.connection.client
        .from('ambassadors')
        .select('id, name, email, phone, type, status, referral_code')
        .eq('edition_slug', editionSlug)
        .eq('referral_code', cleanCode)
        .eq('status', 'approved')
        .maybeSingle();

      if (error && options?.requireAvailableLookup) throw error;
      if (ambassador) {
        // Self-referral checks
        if (normEmail && ambassador.email?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && ambassador.phone?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: ambassador.type as 'student_ambassador' | 'influencer',
          id: ambassador.id,
          name: ambassador.name,
        };
      }
    } else {
      const amb = mockStorage.ambassadors.find(
        (a: any) =>
          a.edition_slug === editionSlug &&
          a.status === 'approved' &&
          (a.referral_code || '').toUpperCase() === cleanCode
      );
      if (amb) {
        if (normEmail && (amb.email as string)?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && (amb.phone as string)?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: amb.type as 'student_ambassador' | 'influencer',
          id: amb.id as string,
          name: amb.name as string,
        };
      }
    }

    // 2. Check squads (teams)
    if (this.connection.isLive && this.connection.client) {
      const { data: squad, error } = await this.connection.client
        .from('teams')
        .select('id, team_name, captain_email, captain_phone, referral_code')
        .eq('edition_slug', editionSlug)
        .eq('referral_code', cleanCode)
        .maybeSingle();

      if (error && options?.requireAvailableLookup) throw error;
      if (squad) {
        // Self-referral checks
        if (normEmail && squad.captain_email?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && squad.captain_phone?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: 'squad',
          id: squad.id,
          name: squad.team_name,
        };
      }
    } else {
      const squad = mockStorage.teams.find(
        (t: any) =>
          t.edition_slug === editionSlug &&
          (t.referral_code || '').toUpperCase() === cleanCode
      );
      if (squad) {
        if (normEmail && (squad.captain_email as string)?.toLowerCase().trim() === normEmail) return null;
        if (normPhone && (squad.captain_phone as string)?.replace(/\D/g, '') === normPhone) return null;

        return {
          code: cleanCode,
          type: 'squad',
          id: squad.id as string,
          name: squad.team_name as string,
        };
      }
    }

    return null;
  }

  async getQualifiedReferrals(code: string, contestEndAt?: string | null, editionSlug = '2026') {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return [];
    const referrals = await this.getQualifiedReferralsByCode([normalized], contestEndAt, editionSlug);
    return referrals.get(normalized) || [];
  }

  async getReferralSquadProgress(code: string, contestEndAt?: string | null, editionSlug = '2026') {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return [];
    const qualified = await this.getQualifiedReferralsByCode([normalized], contestEndAt, editionSlug);
    const paid = qualified.get(normalized) || [];
    const paidIds = new Set(paid.map(({ team }) => String(team.id)));
    const paidRows = paid.map(({ team, paymentTimestamp }) => ({
      id: String(team.id), teamName: String(team.team_name || 'Unnamed squad'), status: 'paid' as const,
      paidAt: paymentTimestamp,
    }));
    let pendingRows: Array<{ id: string; teamName: string; status: 'pending' }> = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('teams')
        .select('id,team_name,status,referred_by_code,referral_exclusions(restored_at)')
        .eq('edition_slug', editionSlug).eq('referred_by_code', normalized)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      pendingRows = (data || []).filter((team: any) => {
        const exclusions = team.referral_exclusions;
        const excluded = Array.isArray(exclusions) ? exclusions.some((row: any) => !row.restored_at) : exclusions && !exclusions.restored_at;
        return !excluded && !paidIds.has(String(team.id));
      }).map((team: any) => ({ id: String(team.id), teamName: String(team.team_name || 'Unnamed squad'), status: 'pending' as const }));
    } else {
      const excluded = new Set(mockStorage.referralExclusions.filter((row: any) => !row.restored_at).map((row: any) => String(row.team_id)));
      pendingRows = mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug
        && String(team.referred_by_code || '').toUpperCase() === normalized
        && !excluded.has(String(team.id)) && !paidIds.has(String(team.id)))
        .map((team: any) => ({ id: String(team.id), teamName: String(team.team_name || 'Unnamed squad'), status: 'pending' as const }));
    }
    return [...paidRows, ...pendingRows];
  }

  private async getQualifiedReferralsByCode(codes: string[], contestEndAt: string | null | undefined, editionSlug: string) {
    const results = new Map<string, Array<{ team: any; payment: any; paymentTimestamp: string }>>();
    const normalizedCodes = [...new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))];
    if (!normalizedCodes.length) return results;

    let teams: any[];
    if (this.connection.isLive && this.connection.client) {
      teams = [];
      // Bound the query URL while loading all relevant squads and their qualifying data in batches.
      for (let offset = 0; offset < normalizedCodes.length; offset += 100) {
        const batch = normalizedCodes.slice(offset, offset + 100);
        const rows = await readAllPages<any>(async (from, to) => this.connection.client!
          .from('teams')
          .select(`id, public_id, team_name, captain_name, captain_email, captain_phone, status, referred_by_code, created_at,
                   payments(id, team_id, amount, status, provider, verified_at, created_at), referral_exclusions(restored_at)`, from === 0 ? { count: 'exact' } : undefined)
          .eq('edition_slug', editionSlug)
          .in('referred_by_code', batch)
          .in('status', ['confirmed', 'checked_in'])
          .order('id')
          .order('created_at', { referencedTable: 'payments' })
          .order('id', { referencedTable: 'payments' })
          .range(from, to), 'referred squads');
        teams.push(...rows);
      }
    } else {
      const codeSet = new Set(normalizedCodes);
      const exclusions = new Set(mockStorage.referralExclusions.filter((row: any) => !row.restored_at).map((row: any) => row.team_id));
      const paymentsByTeam = new Map<string, any[]>();
      for (const payment of mockStorage.payments) {
        const teamId = String(payment.team_id);
        const payments = paymentsByTeam.get(teamId) || [];
        payments.push(payment);
        paymentsByTeam.set(teamId, payments);
      }
      teams = mockStorage.teams
        .filter((team) => team.edition_slug === editionSlug && codeSet.has(String(team.referred_by_code || '').toUpperCase())
          && ['confirmed', 'checked_in'].includes(String(team.status)) && !exclusions.has(String(team.id)))
        .map((team) => ({ ...team, payments: paymentsByTeam.get(String(team.id)) || [] }));
    }

    const cutoff = contestEndAt ? Date.parse(contestEndAt) : NaN;
    for (const { payments, referral_exclusions: exclusions, ...team } of teams) {
      // PostgREST can embed the unique exclusion as an object or an array.
      if (Array.isArray(exclusions) ? exclusions.some((row) => !row.restored_at) : exclusions && !exclusions.restored_at) continue;
      if (payments.some((payment: any) => ['refunded', 'cancelled'].includes(payment.status) || payment.refunded === true)) continue;
      const payment = payments.find((row: any) => row.status === 'success' && Number(row.amount) > 0);
      if (!payment) continue;
      const paymentTimestamp = payment.verified_at || payment.created_at || team.created_at;
      if (Date.parse(paymentTimestamp) > cutoff) continue;
      const code = team.referred_by_code.toUpperCase();
      const qualified = results.get(code) || [];
      qualified.push({ team, payment, paymentTimestamp });
      results.set(code, qualified);
    }
    for (const qualified of results.values()) {
      qualified.sort((a, b) => Date.parse(a.paymentTimestamp) - Date.parse(b.paymentTimestamp));
    }
    return results;
  }

  async isSquadRegisteredAndPaid(team: any): Promise<boolean> {
    if (!team || !['confirmed', 'checked_in'].includes(team.status)) {
      return false;
    }

    let payments: any[] = [];
    if (Array.isArray(team.payments)) {
      payments = team.payments;
    } else if (this.connection.isLive && this.connection.client && team.id) {
      const { data, error } = await this.connection.client
        .from('payments')
        .select('status')
        .eq('team_id', team.id);
      if (error) throw new Error(error.message);
      payments = data || [];
    } else if (team.id) {
      payments = mockStorage.payments.filter((p: any) => p.team_id === team.id);
    }

    const hasRefundedOrCancelled = payments.some(
      (p: any) => p.status === 'refunded' || p.status === 'cancelled' || p.refunded === true
    );
    if (!hasRefundedOrCancelled) return true;
    return payments.some((p: any) => p.status === 'success');
  }

  async getSquadReferralStats(teamId: string, editionSlug: string = '2026') {
    const team = await this.db.getTeamById(teamId);
    if (!team) {
      return {
        referralCode: '',
        referralLink: '',
        paidReferralCount: 0,
        rewardEligible: false,
      };
    }

    let code = team.referral_code;
    if (!code) {
      code = generateSquadReferralCode();
      if (this.connection.isLive && this.connection.client) {
        await this.connection.client.from('teams').update({ referral_code: code }).eq('id', teamId);
      } else {
        team.referral_code = code;
      }
    }

    const [qualified, rewardEligible] = await Promise.all([
      this.db.getQualifiedReferrals(code, null, editionSlug),
      this.db.isSquadRegisteredAndPaid(team),
    ]);
    const siteUrl = this.connection.publicSiteUrl || DEFAULT_SITE_URL;

    return {
      referralCode: code,
      referralLink: buildReferralLink(code, siteUrl),
      paidReferralCount: qualified.length,
      rewardEligible,
    };
  }

  async getAmbassadorLeaderboard(editionSlug: string = '2026', options: { ignoreSnapshot?: boolean } = {}) {
    const config = await this.db.getEventConfig(editionSlug).catch(() => {
      throw new Error('Unable to verify the ambassador contest cutoff.');
    });
    if (!config) throw new Error('Unable to verify the ambassador contest cutoff.');
    const contestEndAt = config.referrals_contest_end_at || null;
    if (contestEndAt !== null && !Number.isFinite(Date.parse(contestEndAt))) {
      throw new Error('Unable to verify the ambassador contest cutoff.');
    }
    const milestones = normalizeReferralMilestones(config?.referrals_milestone_thresholds);

    let ambassadors: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      ambassadors = await readAllPages(async (from, to) => this.connection.client!
        .from('ambassadors')
        .select('id,name,college,type,referral_code,created_at', from === 0 ? { count: 'exact' } : undefined)
        .eq('edition_slug', editionSlug)
        .eq('status', 'approved')
        .order('id')
        .range(from, to), 'approved ambassadors');
    } else {
      ambassadors = mockStorage.ambassadors.filter(
        (a: any) => a.edition_slug === editionSlug && a.status === 'approved'
      );
    }

    const referrals = await this.getQualifiedReferralsByCode(
      ambassadors.map((ambassador) => ambassador.referral_code || ''),
      contestEndAt,
      editionSlug,
    );
    const scoredAmbassadors = ambassadors.map((ambassador) => {
      const qualified = referrals.get((ambassador.referral_code || '').trim().toUpperCase()) || [];
      const paidCount = qualified.length;
      return {
        id: ambassador.id,
        name: ambassador.name,
        college: ambassador.college || null,
        type: ambassador.type as 'student_ambassador' | 'influencer',
        referralCode: ambassador.referral_code,
        paidCount,
        nthPaymentAt: qualified.at(-1)?.paymentTimestamp ?? null,
        createdAt: ambassador.created_at,
        milestoneBadges: milestones.filter((milestone) => paidCount >= milestone.threshold).map((milestone) => ({ threshold: milestone.threshold, rewardLabel: milestone.reward_label })),
      };
    });

    const sortAmbassadors = (list: typeof scoredAmbassadors) => {
      return [...list].sort((a, b) => {
        // 1. Paid count descending
        if (b.paidCount !== a.paidCount) {
          return b.paidCount - a.paidCount;
        }
        // 2. Earliest payment time of Nth referral (tie-breaker)
        if (a.nthPaymentAt && b.nthPaymentAt) {
          const timeA = new Date(a.nthPaymentAt).getTime();
          const timeB = new Date(b.nthPaymentAt).getTime();
          if (timeA !== timeB) return timeA - timeB;
        } else if (a.nthPaymentAt && !b.nthPaymentAt) {
          return -1;
        } else if (!a.nthPaymentAt && b.nthPaymentAt) {
          return 1;
        }
        // 3. Fallback to registration time ascending
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });
    };

    const studentAmbassadorsRaw = scoredAmbassadors.filter((a) => a.type === 'student_ambassador');
    const influencersRaw = scoredAmbassadors.filter((a) => a.type === 'influencer');

    const sortedStudents = sortAmbassadors(studentAmbassadorsRaw);
    const sortedInfluencers = sortAmbassadors(influencersRaw);

    const formatLeaderboardRows = (list: typeof sortedStudents) =>
      list.map((item, index) => ({
        rank: index + 1,
        id: item.id,
        name: item.name,
        college: item.college,
        paidCount: item.paidCount,
        milestoneBadges: item.milestoneBadges,
        tieBreakTimestamp: item.nthPaymentAt,
      }));

    let studentRows = formatLeaderboardRows(sortedStudents);
    let influencerRows = formatLeaderboardRows(sortedInfluencers);
    let finalized = false;
    if (!options.ignoreSnapshot && contestEndAt && new Date(contestEndAt).getTime() <= Date.now()) {
      let snapshots: any[];
      const unavailable = () => new Error('Unable to verify frozen ambassador standings.');
      if (this.connection.isLive && this.connection.client) {
        // Read both categories at once so a concurrent freeze cannot mix two generations.
        const { data, error } = await this.connection.client.from('referral_leaderboard_snapshots')
          .select('category,taken_at,ranked_rows')
          .eq('edition_slug', editionSlug)
          .in('category', [...ambassadorSnapshotCategories])
          .order('taken_at', { ascending: false })
          .limit(3);
        if (error || !Array.isArray(data)) throw unavailable();
        snapshots = data;
      } else {
        snapshots = mockStorage.referralLeaderboardSnapshots
          .filter((row: any) => row.edition_slug === editionSlug && ambassadorSnapshotCategories.includes(row.category))
          .sort((a: any, b: any) => Date.parse(b.taken_at) - Date.parse(a.taken_at))
          .slice(0, 3);
      }

      if (snapshots.length) {
        const pair = latestAmbassadorSnapshotPair(snapshots);
        if (!pair) throw unavailable();
        const format = (rows: unknown) => {
          if (!Array.isArray(rows) || !rows.every(row => row && typeof row === 'object')) throw unavailable();
          return rows.map((row: any) => ({ id: row.ambassadorId, rank: row.rank, name: row.displayName, college: row.college, paidCount: row.paidCount, milestoneBadges: row.milestoneBadges || [], tieBreakTimestamp: null }));
        };
        studentRows = format(pair.students.ranked_rows);
        influencerRows = format(pair.influencers.ranked_rows);
        finalized = true;
      }
    }

    return {
      studentAmbassadors: studentRows,
      influencers: influencerRows,
      approvedAmbassadorCount: scoredAmbassadors.length,
      paidReferralCount: scoredAmbassadors.reduce((total, ambassador) => total + ambassador.paidCount, 0),
      contestEndAt,
      milestoneThresholds: milestones,
      finalized,
    };
  }

  async freezeAmbassadorStandings(editionSlug: string, takenBy: string) {
    this.connection.assertCanExecute();
    const board = await this.db.getAmbassadorLeaderboard(editionSlug, { ignoreSnapshot: true });
    const entries = [
      { category: 'student_ambassador', rows: board.studentAmbassadors },
      { category: 'influencer', rows: board.influencers },
    ];
    const now = new Date().toISOString();
    const records = entries.map((entry) => ({
      edition_slug: editionSlug,
      taken_at: now,
      taken_by: takenBy,
      category: entry.category,
      ranked_rows: entry.rows.map((row: any) => ({ rank: row.rank, ambassadorId: row.id, displayName: row.name, college: row.college, paidCount: row.paidCount, tieBreakTimestamp: row.tieBreakTimestamp || null, milestoneBadges: row.milestoneBadges || [] })),
    }));
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('referral_leaderboard_snapshots').insert(records).select();
      if (error || !Array.isArray(data) || !latestAmbassadorSnapshotPair(data)) {
        throw new Error('Unable to confirm the ambassador standings freeze.');
      }
      return data;
    }
    const snapshots = records.map((record) => ({ id: crypto.randomUUID(), ...record }));
    mockStorage.referralLeaderboardSnapshots.push(...snapshots);
    return snapshots;
  }

  async listReferralLeaderboardSnapshots(editionSlug = '2026') {
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('referral_leaderboard_snapshots').select('id,edition_slug,taken_at,taken_by,category').eq('edition_slug', editionSlug).order('taken_at', { ascending: false });
      if (error || !Array.isArray(data)) throw new Error('Unable to verify ambassador snapshot history.');
      return data;
    }
    return mockStorage.referralLeaderboardSnapshots.filter((row: any) => row.edition_slug === editionSlug).sort((a: any, b: any) => String(b.taken_at).localeCompare(String(a.taken_at)));
  }

  async setReferralExclusion(teamId: string, reason: string, actor: string, excluded = true) {
    this.connection.assertCanExecute();
    const cleanReason = reason.trim();
    if (excluded && !cleanReason) throw new Error('A reason is required to exclude a referral.');
    const now = new Date().toISOString();
    if (this.connection.isLive && this.connection.client) {
      if (excluded) {
        const { data, error } = await this.connection.client.from('referral_exclusions').upsert({ team_id: teamId, reason: cleanReason, excluded_by: actor, excluded_at: now, restored_by: null, restored_at: null }, { onConflict: 'team_id' }).select().single();
        if (error) throw new Error(error.message);
        return data;
      }
      const { data, error } = await this.connection.client.from('referral_exclusions').update({ restored_by: actor, restored_at: now }).eq('team_id', teamId).is('restored_at', null).select().maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    }
    const record = mockStorage.referralExclusions.find((item: any) => item.team_id === teamId);
    if (excluded) {
      if (record) Object.assign(record, { reason: cleanReason, excluded_by: actor, excluded_at: now, restored_by: null, restored_at: null });
      else mockStorage.referralExclusions.push({ id: crypto.randomUUID(), team_id: teamId, reason: cleanReason, excluded_by: actor, excluded_at: now, restored_by: null, restored_at: null });
      return mockStorage.referralExclusions.find((item: any) => item.team_id === teamId);
    }
    if (record && !record.restored_at) Object.assign(record, { restored_by: actor, restored_at: now });
    return record || null;
  }

  async getReferralExclusionRecords(editionSlug = '2026') {
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('referral_exclusions').select('id,team_id,reason,excluded_by,excluded_at,restored_by,restored_at,teams!inner(id,edition_slug,team_name,public_id,referred_by_code,referrer_type)').eq('teams.edition_slug', editionSlug).is('restored_at', null).order('excluded_at', { ascending: false });
      if (error) throw new Error(error.message);
      return data || [];
    }
    const teams = new Map(mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug).map((team: any) => [team.id, team]));
    return mockStorage.referralExclusions.flatMap((record: any) => {
      const team = teams.get(record.team_id);
      return team && !record.restored_at ? [{ ...record, teams: { id: team.id, edition_slug: team.edition_slug, team_name: team.team_name, public_id: team.public_id, referred_by_code: team.referred_by_code, referrer_type: team.referrer_type } }] : [];
    });
  }

  async setSquadPublicReferralPreference(teamId: string, visible: boolean) {
    this.connection.assertCanExecute();
    const teamRecord = await this.db.getTeamById(teamId);
    if (!teamRecord) throw new Error('Squad not found');
    if (Boolean(visible) && !(await this.db.isSquadRegisteredAndPaid(teamRecord))) {
      throw new Error('Complete your squad registration and payment before claiming rewards or joining the Top Referring Squads list.');
    }
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client.from('teams').update({ show_in_top_referrers: Boolean(visible) }).eq('id', teamId).select('id,show_in_top_referrers').single();
      if (error) throw new Error(error.message);
      return data;
    }
    teamRecord.show_in_top_referrers = Boolean(visible);
    return { id: teamRecord.id, show_in_top_referrers: teamRecord.show_in_top_referrers };
  }

  async getTopReferringSquads(editionSlug = '2026') {
    const unavailable = () => new Error('Unable to verify public squad recognition.');
    const config = await this.db.getEventConfig(editionSlug).catch(() => { throw unavailable(); });
    if (!config) throw unavailable();
    if (!config.public_top_referring_squads_enabled) return { enabled: false, threshold: config.referrals_top_squad_threshold || 3, squads: [] };
    const cutoff = config.referrals_contest_end_at || null;
    if (cutoff !== null && !Number.isFinite(Date.parse(cutoff))) throw unavailable();

    let teams: any[];
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      const resource = 'public referring squads';
      const ids = new Set<string>();
      teams = await readAllPages<any>(async (from, to) => {
        const page = await client.from('teams')
          .select('id,team_name,status,referral_code,show_in_top_referrers,payments(status)', from === 0 ? { count: 'exact' } : undefined)
          .eq('edition_slug', editionSlug)
          .eq('show_in_top_referrers', true)
          .in('status', ['confirmed', 'checked_in'])
          .not('referral_code', 'is', null)
          .order('id')
          .range(from, to);
        if (from === 0 && !page.error && page.count == null) throw new Error(`Unable to verify ${resource} count.`);
        return page;
      }, resource);
      for (const row of teams) {
        if (!row || typeof row.id !== 'string' || ids.has(row.id) || !Array.isArray(row.payments)
            || row.show_in_top_referrers !== true || typeof row.team_name !== 'string' || typeof row.referral_code !== 'string') {
          throw new Error(`Unable to verify ${resource}.`);
        }
        ids.add(row.id);
      }
    } else {
      teams = mockStorage.teams.filter(
        (team: any) => team.edition_slug === editionSlug && team.show_in_top_referrers === true
          && ['confirmed', 'checked_in'].includes(team.status) && team.referral_code
      );
    }

    const eligibleTeams = (await Promise.all(teams.map(async team => await this.db.isSquadRegisteredAndPaid(team) ? team : null))).filter(Boolean);
    const referrals = await this.getQualifiedReferralsByCode(eligibleTeams.map(team => team.referral_code), cutoff, editionSlug);
    const squads = eligibleTeams.map(team => ({
      teamName: team.team_name,
      paidCount: referrals.get(team.referral_code.trim().toUpperCase())?.length ?? 0,
    }));
    const threshold = Math.max(1, Number(config.referrals_top_squad_threshold) || 3);
    return { enabled: true, threshold, squads: squads.filter((squad) => squad.paidCount >= threshold).sort((a, b) => b.paidCount - a.paidCount || a.teamName.localeCompare(b.teamName)).slice(0, 10) };
  }

  async getReferralsOverview(editionSlug: string = '2026') {
    const config = await this.db.getEventConfig(editionSlug);
    const ambassadors = await this.db.getAllAmbassadors(editionSlug);
    const snapshots = await this.db.listReferralLeaderboardSnapshots(editionSlug);

    let allTeams: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const client = this.connection.client;
      const rows = await readAllPages<any>(async (from, to) => {
        const page = await client.from('teams')
          .select('id, public_id, team_name, referrer_type, referred_by_code, created_at, payments(status,amount,verified_at,created_at), referral_exclusions(restored_at)',
            from === 0 ? { count: 'exact' } : undefined)
          .eq('edition_slug', editionSlug)
          .in('status', ['confirmed', 'checked_in'])
          .not('referred_by_code', 'is', null)
          .order('id')
          .range(from, to);
        if (from === 0 && !page.error && page.count == null) throw new Error('Unable to verify the referral overview squads count.');
        return page;
      }, 'referral overview squads');
      const seen = new Set<string>();
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || !row.id || seen.has(row.id)) {
          throw new Error('Unable to verify complete referral overview squads.');
        }
        seen.add(row.id);
      }
      allTeams = rows.filter(({ referral_exclusions: exclusions }) =>
        !(Array.isArray(exclusions) ? exclusions.some(row => !row.restored_at) : exclusions && !exclusions.restored_at));
    } else {
      allTeams = mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status) && !mockStorage.referralExclusions.some((x: any) => x.team_id === t.id && !x.restored_at)).map((team: any) => ({ ...team, payments: mockStorage.payments.filter((payment: any) => payment.team_id === team.id) }));
    }

    const cutoff = config.referrals_contest_end_at ? new Date(config.referrals_contest_end_at).getTime() : null;
    const referredPaidTeams = allTeams.flatMap((team: any) => {
      if (!team.referred_by_code) return [];
      const payments = team.payments || [];
      if (payments.some((payment: any) => ['refunded', 'cancelled', 'chargeback'].includes(payment.status) || payment.refunded === true)) return [];
      const payment = payments.find((item: any) => item.status === 'success' && Number(item.amount) > 0);
      if (!payment) return [];
      const paidAt = payment.verified_at || payment.created_at || team.created_at;
      if (cutoff !== null && !Number.isNaN(cutoff) && !(Date.parse(paidAt) <= cutoff)) return [];
      return [{
        id: team.id,
        publicId: team.public_id ?? null,
        teamName: team.team_name || 'Unnamed squad',
        referrerType: team.referrer_type ?? null,
        referralCode: team.referred_by_code,
        paidAt,
      }];
    });
    const totalSquadReferrals = referredPaidTeams.filter((t) => t.referrerType === 'squad').length;
    const totalAmbassadorReferrals = referredPaidTeams.filter((t) =>
      ['student_ambassador', 'influencer'].includes(t.referrerType)
    ).length;

    const allSuspiciousFlags = ambassadors.flatMap((a) => a.suspiciousFlags);
    const hasFinalSnapshot = Boolean(latestAmbassadorSnapshotPair(snapshots));

    return {
      config: {
        referrals_enabled: config.referrals_enabled !== false,
        referrals_contest_end_at: config.referrals_contest_end_at || null,
        referrals_milestone_thresholds: normalizeReferralMilestones(config.referrals_milestone_thresholds),
        referrals_top_squad_threshold: Math.max(1, Number(config.referrals_top_squad_threshold) || 3),
        public_top_referring_squads_enabled: config.public_top_referring_squads_enabled === true,
        ambassador_application_ack_enabled: config.ambassador_application_ack_enabled !== false,
        ambassador_milestone_emails_enabled: config.ambassador_milestone_emails_enabled !== false,
        ambassador_self_service_password_reset_enabled: config.ambassador_self_service_password_reset_enabled === true,
      },
      stats: {
        totalPaidSquadsReferred: referredPaidTeams.length,
        totalSquadReferrals,
        totalAmbassadorReferrals,
        ambassadorsTotal: ambassadors.length,
        ambassadorsApproved: ambassadors.filter((a) => a.status === 'approved').length,
        ambassadorsPending: ambassadors.filter((a) => a.status === 'pending').length,
        ambassadorsRejected: ambassadors.filter((a) => a.status === 'rejected').length,
        ambassadorsSuspended: ambassadors.filter((a) => a.status === 'suspended').length,
        ambassadorsDisqualified: ambassadors.filter((a) => a.status === 'disqualified').length,
      },
      paidReferrals: referredPaidTeams.sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt) || String(a.id).localeCompare(String(b.id))),
      suspiciousFlags: [...new Set(allSuspiciousFlags)],
      hasFinalSnapshot,
      needsFinalSnapshot: Boolean(config.referrals_contest_end_at && new Date(config.referrals_contest_end_at).getTime() <= Date.now() && !hasFinalSnapshot),
      snapshotHistory: snapshots,
    };
  }

  async updateReferralConfig(
    editionSlug: string = '2026',
    updates: {
      referrals_enabled?: boolean;
      referrals_contest_end_at?: string | null;
      referrals_milestone_thresholds?: Array<number | { threshold: number; reward_label?: string }>;
      referrals_top_squad_threshold?: number;
      public_top_referring_squads_enabled?: boolean;
      ambassador_application_ack_enabled?: boolean;
      ambassador_milestone_emails_enabled?: boolean;
      ambassador_self_service_password_reset_enabled?: boolean;
    }
  ) {
    this.connection.assertCanExecute();
    const patch: Record<string, any> = {};
    if (updates.referrals_enabled !== undefined) {
      patch.referrals_enabled = Boolean(updates.referrals_enabled);
    }
    if (updates.referrals_contest_end_at !== undefined) {
      patch.referrals_contest_end_at = updates.referrals_contest_end_at;
    }
    if (updates.referrals_milestone_thresholds !== undefined) {
      const normalized = normalizeReferralMilestones(updates.referrals_milestone_thresholds);
      if (!normalized.length) throw new Error('At least one valid referral milestone is required.');
      patch.referrals_milestone_thresholds = normalized;
    }
    if (updates.referrals_top_squad_threshold !== undefined) patch.referrals_top_squad_threshold = Math.max(1, Math.floor(Number(updates.referrals_top_squad_threshold) || 3));
    if (updates.public_top_referring_squads_enabled !== undefined) patch.public_top_referring_squads_enabled = Boolean(updates.public_top_referring_squads_enabled);
    if (updates.ambassador_application_ack_enabled !== undefined) patch.ambassador_application_ack_enabled = Boolean(updates.ambassador_application_ack_enabled);
    if (updates.ambassador_milestone_emails_enabled !== undefined) patch.ambassador_milestone_emails_enabled = Boolean(updates.ambassador_milestone_emails_enabled);
    if (updates.ambassador_self_service_password_reset_enabled !== undefined) patch.ambassador_self_service_password_reset_enabled = Boolean(updates.ambassador_self_service_password_reset_enabled);

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('event_config')
        .update(patch)
        .eq('edition_slug', editionSlug)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    }

    Object.assign(mockStorage.config, patch);
    return mockStorage.config;
  }
}
