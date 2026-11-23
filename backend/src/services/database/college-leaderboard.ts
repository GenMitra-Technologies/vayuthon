import { PUBLIC_COLLEGE_COLUMNS, publicCollege } from '../public-data.ts';
import { LeaderboardEngine } from '../leaderboard-service.ts';
import type {
  CollegeRecord,
  LeaderboardConfigInput,
  LeaderboardRow,
  CollegeDetailResponse,
} from '../../types/index.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class CollegeLeaderboardService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'collegeEligibleParticipants'
    | 'getColleges'
    | 'getLatestSnapshotRows'
    | 'getLeaderboardConfig'
    | 'getPartnerWallColleges'
    | 'logLeaderboardAudit'
  >;

  constructor(
    connection: CollegeLeaderboardService['connection'],
    db: CollegeLeaderboardService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  async getLeaderboardConfig(): Promise<LeaderboardConfigInput> {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client
        .from('leaderboard_config')
        .select('*')
        .eq('edition_slug', '2026')
        .maybeSingle();
      if (data) {
        return {
          editionSlug: data.edition_slug,
          sizeThreshold: data.size_threshold,
          pointsPerVerifiedParticipant: Number(data.points_per_verified_participant),
          pointsPerIdeaSubmission: Number(data.points_per_idea_submission),
          pointsPerAttendanceConfirmation: Number(data.points_per_attendance_confirmation),
          minVerifiedToAppear: data.min_verified_to_appear,
          targetRegistrations: data.target_registrations || 500,
          frozen: Boolean(data.frozen),
          publicDisplayMode: data.public_display_mode || 'recognition',
          publicDisplayLabel: data.public_display_label || 'Campus Spotlight',
          showRankNumbersInTop10: data.show_rank_numbers_in_top10 ?? true,
          spotlightCollegeId: data.spotlight_college_id || null,
          spotlightHeadline: data.spotlight_headline || null,
          spotlightText: data.spotlight_text || null,
          spotlightImageUrl: data.spotlight_image_url || null,
        };
      }
    }
    const cfg = mockStorage.leaderboardConfig as any;
    return {
      editionSlug: cfg.edition_slug || '2026',
      sizeThreshold: cfg.size_threshold,
      pointsPerVerifiedParticipant: Number(cfg.points_per_verified_participant),
      pointsPerIdeaSubmission: Number(cfg.points_per_idea_submission),
      pointsPerAttendanceConfirmation: Number(cfg.points_per_attendance_confirmation),
      minVerifiedToAppear: cfg.min_verified_to_appear,
      targetRegistrations: cfg.target_registrations || 500,
      frozen: Boolean(cfg.frozen),
      publicDisplayMode: cfg.public_display_mode || 'recognition',
      publicDisplayLabel: cfg.public_display_label || 'Campus Spotlight',
      showRankNumbersInTop10: cfg.show_rank_numbers_in_top10 ?? true,
      spotlightCollegeId: cfg.spotlight_college_id || null,
      spotlightHeadline: cfg.spotlight_headline || null,
      spotlightText: cfg.spotlight_text || null,
      spotlightImageUrl: cfg.spotlight_image_url || null,
    };
  }

  async updateLeaderboardConfig(updates: Partial<LeaderboardConfigInput>, actorId?: string): Promise<LeaderboardConfigInput> {
    this.connection.assertCanExecute();
    const current = await this.db.getLeaderboardConfig();
    const updated: LeaderboardConfigInput = {
      ...current,
      ...updates,
    };

    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
        .from('leaderboard_config')
        .upsert(
          {
            edition_slug: updated.editionSlug,
            size_threshold: updated.sizeThreshold,
            points_per_verified_participant: updated.pointsPerVerifiedParticipant,
            points_per_idea_submission: updated.pointsPerIdeaSubmission,
            points_per_attendance_confirmation: updated.pointsPerAttendanceConfirmation,
            min_verified_to_appear: updated.minVerifiedToAppear,
            target_registrations: updated.targetRegistrations,
            frozen: updated.frozen,
            frozen_at: updated.frozen ? new Date().toISOString() : null,
            public_display_mode: updated.publicDisplayMode,
            public_display_label: updated.publicDisplayLabel,
            show_rank_numbers_in_top10: updated.showRankNumbersInTop10,
            spotlight_college_id: updated.spotlightCollegeId,
            spotlight_headline: updated.spotlightHeadline,
            spotlight_text: updated.spotlightText,
            spotlight_image_url: updated.spotlightImageUrl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'edition_slug' }
        );
      if (error) throw new Error(`Failed to update config: ${error.message}`);
    } else {
      Object.assign(mockStorage.leaderboardConfig, {
        size_threshold: updated.sizeThreshold,
        points_per_verified_participant: updated.pointsPerVerifiedParticipant,
        points_per_idea_submission: updated.pointsPerIdeaSubmission,
        points_per_attendance_confirmation: updated.pointsPerAttendanceConfirmation,
        min_verified_to_appear: updated.minVerifiedToAppear,
        target_registrations: updated.targetRegistrations,
        frozen: updated.frozen,
        frozen_at: updated.frozen ? new Date().toISOString() : null,
        public_display_mode: updated.publicDisplayMode,
        public_display_label: updated.publicDisplayLabel,
        show_rank_numbers_in_top10: updated.showRankNumbersInTop10,
        spotlight_college_id: updated.spotlightCollegeId,
        spotlight_headline: updated.spotlightHeadline,
        spotlight_text: updated.spotlightText,
        spotlight_image_url: updated.spotlightImageUrl,
      });
    }

    await this.db.logLeaderboardAudit({
      actorId,
      action: 'UPDATE_CONFIG',
      targetType: 'config',
      targetId: updated.editionSlug,
      reason: 'Admin modified leaderboard point weights or parameters',
      details: updates,
    });

    return updated;
  }

  async getLeaderboardRankings(params: {
    scope?: string;
    themeSlug?: string;
    limit?: number;
    offset?: number;
    query?: string;
    isAdmin?: boolean;
  }) {
    this.connection.assertCanExecute();
    const scope = params.scope || 'overall';
    const limit = params.limit ?? 50;
    const offset = params.offset ?? 0;
    const query = (params.query || '').toLowerCase().trim();
    const isAdmin = Boolean(params.isAdmin);

    const config = await this.db.getLeaderboardConfig();
    const colleges = (await this.db.getColleges('', 'approved', true)) as CollegeRecord[];

    // Load participants
    let participants: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('participants')
        .select('id,email,confirmation_status,college_id,college,verification_status,verified_at,created_at,theme,referral_code,idea_submitted,idea_submitted_at,attendance_confirmed,participant_status,age_category,edition_slug')
        .eq('edition_slug', '2026');
      if (error) throw new Error(`Failed to load participants: ${error.message}`);
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.db.collegeEligibleParticipants(participants);


    // Load snapshots for rank delta calculation
    const snapshots24h = await this.db.getLatestSnapshotRows('daily', scope);
    const snapshots7d = await this.db.getLatestSnapshotRows('weekly', scope);

    let rankings = LeaderboardEngine.computeRankings({
      colleges,
      participants,
      config,
      scope,
      themeSlug: params.themeSlug,
      snapshots24h,
      snapshots7d,
    });

    if (query) {
      rankings = rankings.filter(
        (r) =>
          r.college_name.toLowerCase().includes(query) ||
          (r.city && r.city.toLowerCase().includes(query)) ||
          (r.state && r.state.toLowerCase().includes(query))
      );
    }

    // Apply public recognition filtering: in recognition mode, non-admin views only see top 10
    const filteredRankings = LeaderboardEngine.filterPublicRankings(rankings, config, isAdmin);

    const total = filteredRankings.length;
    const paginated = filteredRankings.slice(offset, offset + limit);

    // Compute aggregate milestone progress
    const verifiedBuildersCount = participants.filter((p) => p.verification_status === 'verified').length;

    // Load Partner Wall (alphabetical, zero scores/ranks) for recognition mode
    const partnerWall = (await this.db.getPartnerWallColleges());

    // Spotlight college of the week
    let spotlightCollege = null;
    if (config.spotlightCollegeId) {
      const found = colleges.find((c) => c.id === config.spotlightCollegeId);
      if (found) {
        const collegeObj = {
          id: found.id,
          name: found.name,
          city: found.city,
          state: found.state,
          logoUrl: found.logo_consent ? found.logo_url : null,
        };
        spotlightCollege = {
          college: collegeObj,
          collegeId: found.id,
          collegeName: found.name,
          city: found.city,
          state: found.state,
          logoUrl: found.logo_consent ? found.logo_url : null,
          headline: config.spotlightHeadline || 'Spotlight Campus of the Week',
          text: config.spotlightText || 'Recognized for active innovation culture and student participation in VAYUTHON 2026.',
          imageUrl: config.spotlightImageUrl || (found.logo_consent ? found.logo_url : null) || '/banners/hero-venue-partner-v3.webp',
        };
      }
    }

    return {
      success: true,
      scope,
      themeSlug: params.themeSlug || null,
      publicDisplayMode: config.publicDisplayMode,
      publicDisplayLabel: config.publicDisplayLabel,
      showRankNumbersInTop10: config.showRankNumbersInTop10,
      total,
      limit,
      offset,
      isFrozen: Boolean(config.frozen),
      targetRegistrations: config.targetRegistrations,
      verifiedBuildersCount,
      lastUpdated: new Date().toISOString(),
      rankings: paginated,
      partnerWall,
      spotlightCollege,
    };
  }

  async getLeaderboardCollegeDetail(collegeId: string, isAdmin: boolean = false): Promise<CollegeDetailResponse> {
    this.connection.assertCanExecute();
    const college = this.connection.client
      ? (await this.connection.client.from('colleges').select(PUBLIC_COLLEGE_COLUMNS).eq('id', collegeId).maybeSingle()).data as CollegeRecord | null
      : (mockStorage.colleges as any[]).find(c => c.id === collegeId);
    if (!college) throw new Error(`College ${collegeId} not found`);

    const config = await this.db.getLeaderboardConfig();
    const allColleges = (await this.db.getColleges('', 'approved', true)) as CollegeRecord[];

    let participants: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client
        .from('participants')
        .select('id,email,confirmation_status,college_id,college,verification_status,verified_at,created_at,theme,referral_code,idea_submitted,idea_submitted_at,attendance_confirmed,participant_status,age_category,edition_slug')
        .eq('edition_slug', '2026');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.db.collegeEligibleParticipants(participants);


    const details = LeaderboardEngine.getCollegeDetails({
      college,
      allColleges,
      participants,
      config,
      isAdmin,
    });
    return { ...details, college: publicCollege(college) as CollegeRecord };
  }

  async createLeaderboardSnapshot(snapshotType: 'daily' | 'weekly' | 'manual' = 'daily') {
    this.connection.assertCanExecute();
    const config = await this.db.getLeaderboardConfig();
    const colleges = (await this.db.getColleges('', 'approved', true)) as CollegeRecord[];

    let participants: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client
        .from('participants')
        .select('*')
        .eq('edition_slug', '2026');
      participants = data || [];
    } else {
      participants = mockStorage.participants as any[];
    }
    participants = await this.db.collegeEligibleParticipants(participants);


    const scopes = ['overall', 'large', 'small', 'per_capita', 'rising'];
    const today = new Date().toISOString().split('T')[0];
    const generated: Array<{ scope: string; count: number }> = [];

    for (const sc of scopes) {
      const ranked = LeaderboardEngine.computeRankings({
        colleges,
        participants,
        config,
        scope: sc,
      });

      if (this.connection.isLive && this.connection.client) {
        await this.connection.client
          .from('leaderboard_snapshots')
          .upsert(
            {
              edition_slug: '2026',
              snapshot_date: today,
              snapshot_type: snapshotType,
              scope: sc,
              ranked_rows: ranked,
              created_at: new Date().toISOString(),
            },
            { onConflict: 'edition_slug,snapshot_date,scope' }
          );
      } else {
        const existingIdx = (mockStorage.leaderboardSnapshots as any[]).findIndex(
          (s) => s.snapshot_date === today && s.scope === sc
        );
        const record = {
          id: crypto.randomUUID(),
          edition_slug: '2026',
          snapshot_date: today,
          snapshot_type: snapshotType,
          scope: sc,
          ranked_rows: ranked,
          created_at: new Date().toISOString(),
        };
        if (existingIdx !== -1) {
          (mockStorage.leaderboardSnapshots as any[])[existingIdx] = record;
        } else {
          mockStorage.leaderboardSnapshots.push(record);
        }
      }
      generated.push({ scope: sc, count: ranked.length });
    }

    return {
      success: true,
      snapshotDate: today,
      snapshotType,
      scopes: generated,
    };
  }

  async getLatestSnapshotRows(snapshotType: 'daily' | 'weekly', scope: string): Promise<LeaderboardRow[]> {
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client
        .from('leaderboard_snapshots')
        .select('ranked_rows')
        .eq('edition_slug', '2026')
        .eq('scope', scope)
        .order('snapshot_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data?.ranked_rows as LeaderboardRow[]) || [];
    }

    const matching = (mockStorage.leaderboardSnapshots as any[])
      .filter((s) => s.scope === scope)
      .sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date));
    return matching[0]?.ranked_rows || [];
  }

  async logLeaderboardAudit(params: {
    actorId?: string;
    action: string;
    targetType: 'college' | 'registration' | 'participant' | 'config' | 'award' | 'content';
    targetId: string;
    reason?: string;
    details?: any;
  }) {
    const record = {
      id: crypto.randomUUID(),
      actor_id: params.actorId || null,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId,
      reason: params.reason || null,
      details: params.details || {},
      created_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      await this.connection.client.from('leaderboard_audit_log').insert(record);
    } else {
      mockStorage.leaderboardAuditLogs.push(record);
    }
  }

  async getLeaderboardAuditLogs(limit = 100) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client
        .from('leaderboard_audit_log')
        .select('*, profiles:actor_id(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(limit);
      return data || [];
    }
    return [...(mockStorage.leaderboardAuditLogs as any[])]
      .reverse()
      .slice(0, limit);
  }
}
