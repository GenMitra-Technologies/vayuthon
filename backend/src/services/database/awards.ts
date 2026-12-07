import { LeaderboardEngine } from '../leaderboard-service.ts';
import type { CollegeRecord } from '../../types/index.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class AwardsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'collegeEligibleParticipants'
    | 'getAwards'
    | 'getCollegeById'
    | 'getColleges'
    | 'getLeaderboardConfig'
    | 'logLeaderboardAudit'
  >;

  constructor(
    connection: AwardsService['connection'],
    db: AwardsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ============================================================================
  // Awards Module & Recognition Methods
  // ============================================================================
  async getAwardCategories() {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('award_categories')
        .select('*')
        .order('display_order', { ascending: true });
      if (error || !Array.isArray(data)) throw new Error('Unable to load award categories.');
      return data;
    }
    return (mockStorage.awardCategories as any[]).sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  }

  async createAwardCategory(params: {
    id: string;
    name: string;
    description: string;
    ruleType: 'auto' | 'manual';
    ruleConfig?: Record<string, any>;
    eligibilityNotes?: string;
    active?: boolean;
    displayOrder?: number;
  }) {
    this.connection.assertCanExecute();
    const record = {
      id: params.id.trim(),
      name: params.name.trim(),
      description: params.description.trim(),
      rule_type: params.ruleType,
      rule_config: params.ruleConfig || {},
      eligibility_notes: params.eligibilityNotes || null,
      active: params.active ?? true,
      display_order: params.displayOrder ?? 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('award_categories')
        .insert(record)
        .select()
        .single();
      if (error) throw new Error(`Failed to create award category: ${error.message}`);
      return data;
    }
    mockStorage.awardCategories.push(record);
    return record;
  }

  async updateAwardCategory(id: string, updates: Partial<any>) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('award_categories')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw new Error(`Failed to update category: ${error.message}`);
      return data;
    }
    const cat = (mockStorage.awardCategories as any[]).find((c) => c.id === id);
    if (!cat) throw new Error(`Award category ${id} not found`);
    Object.assign(cat, updates, { updated_at: new Date().toISOString() });
    return cat;
  }

  async deleteAwardCategory(id: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.from('award_categories').delete().eq('id', id);
      if (error) throw new Error(`Failed to delete category: ${error.message}`);
    } else {
      mockStorage.awardCategories = (mockStorage.awardCategories as any[]).filter((c) => c.id !== id);
    }
    return { success: true };
  }

  async getAwards(publishedOnly = false) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      let query = this.connection.client
        .from('awards')
        .select('id,category_id,college_id,awarded_at,note,published,certificate_generated,colleges(name,city,state,logo_url,logo_consent),award_categories(name,description,rule_type)');
      if (publishedOnly) {
        query = query.eq('published', true);
      }
      const { data, error } = await query;
      if (error || !Array.isArray(data)) throw new Error('Unable to load awards.');
      return data.map((a: any) => ({
        id: a.id,
        categoryId: a.category_id,
        categoryName: a.award_categories?.name || a.category_id,
        categoryDescription: a.award_categories?.description,
        collegeId: a.college_id,
        collegeName: a.colleges?.name || a.college_id,
        city: a.colleges?.city,
        state: a.colleges?.state,
        logoUrl: a.colleges?.logo_consent ? a.colleges.logo_url : null,
        awardedAt: a.awarded_at,
        note: a.note,
        published: Boolean(a.published),
        certificateGenerated: Boolean(a.certificate_generated),
      }));
    }

    let list = mockStorage.awards as any[];
    if (publishedOnly) {
      list = list.filter((a) => a.published);
    }
    return list.map((a) => {
      const col = (mockStorage.colleges as any[]).find((c) => c.id === a.college_id);
      const cat = (mockStorage.awardCategories as any[]).find((c) => c.id === a.category_id);
      return {
        id: a.id,
        categoryId: a.category_id,
        categoryName: cat?.name || a.category_id,
        categoryDescription: cat?.description,
        collegeId: a.college_id,
        collegeName: col?.name || a.college_id,
        city: col?.city,
        state: col?.state,
        logoUrl: col?.logo_consent ? col.logo_url : null,
        awardedAt: a.awarded_at,
        note: a.note,
        published: Boolean(a.published),
        certificateGenerated: Boolean(a.certificate_generated),
      };
    });
  }

  async assignAward(params: {
    categoryId: string;
    collegeId: string;
    note?: string;
    published?: boolean;
    actorId?: string;
  }) {
    this.connection.assertCanExecute();
    const college = await this.db.getCollegeById(params.collegeId);
    if (!college) throw new Error(`College ${params.collegeId} not found`);

    const awardRecord = {
      id: `awd-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      category_id: params.categoryId,
      college_id: params.collegeId,
      awarded_at: new Date().toISOString(),
      note: params.note || null,
      published: params.published ?? false,
      certificate_generated: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('awards')
        .upsert(awardRecord, { onConflict: 'category_id,college_id' })
        .select()
        .single();
      if (error) throw new Error(`Failed to assign award: ${error.message}`);
    } else {
      const existingIdx = (mockStorage.awards as any[]).findIndex(
        (a) => a.category_id === params.categoryId && a.college_id === params.collegeId
      );
      if (existingIdx >= 0) {
        mockStorage.awards[existingIdx] = { ...mockStorage.awards[existingIdx], ...awardRecord };
      } else {
        mockStorage.awards.push(awardRecord);
      }
    }

    await this.db.logLeaderboardAudit({
      actorId: params.actorId,
      action: 'ASSIGN_AWARD',
      targetType: 'award',
      targetId: params.categoryId,
      reason: `Assigned award category '${params.categoryId}' to ${college.name}`,
      details: params,
    });

    return awardRecord;
  }

  async publishAwards(categoryIds?: string[], actorId?: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      let query = this.connection.client.from('awards').update({ published: true });
      if (categoryIds && categoryIds.length > 0) {
        query = query.in('category_id', categoryIds);
      }
      const { error } = await query;
      if (error) throw new Error(`Failed to publish awards: ${error.message}`);
    } else {
      (mockStorage.awards as any[]).forEach((a) => {
        if (!categoryIds || categoryIds.includes(a.category_id)) {
          a.published = true;
        }
      });
    }

    await this.db.logLeaderboardAudit({
      actorId,
      action: 'PUBLISH_AWARDS',
      targetType: 'award',
      targetId: 'all',
      reason: 'Published awards to public view',
      details: { categoryIds: categoryIds || 'all' },
    });

    return { success: true };
  }

  private async loadAutoAwardParticipants() {
    if (!this.connection.isLive || !this.connection.client) return mockStorage.participants as any[];
    // The project medium belongs to the squad; participant timestamps and scoring inputs stay on the builder row.
    const { data, error, count } = await this.connection.client.from('participants')
      .select('id,email,confirmation_status,college_id,verification_status,verified_at,created_at,theme,idea_submitted,idea_submitted_at,attendance_confirmed,participant_status,age_category,edition_slug,teams!participants_team_id_fkey(solution_medium)', { count: 'exact' })
      .eq('edition_slug', '2026');
    if (error || !Array.isArray(data) || count !== data.length) {
      throw new Error('Unable to verify all award participants.');
    }
    return data.map((row) => {
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      const { teams: _team, ...participant } = row;
      return { ...participant, solution_medium: team?.solution_medium ?? null };
    });
  }

  /**
   * Calculates auto award leaders based on current verified participants and institutional thresholds.
   */
  async calculateAutoAwards() {
    this.connection.assertCanExecute();
    const colleges = (await this.db.getColleges('', 'approved', true)) as CollegeRecord[];
    const participants = await this.db.collegeEligibleParticipants(await this.loadAutoAwardParticipants());


    const config = await this.db.getLeaderboardConfig();
    return LeaderboardEngine.calculateAutoAwards({
      colleges,
      participants,
      config,
    });
  }

  /**
   * Coverage Matrix helper: ensures every single partner college receives recognition.
   */
  async getAwardsCoverage() {
    this.connection.assertCanExecute();
    const colleges = (await this.db.getColleges('', 'approved', true)) as CollegeRecord[];
    const awards = await this.db.getAwards(false);

    const participants = await this.db.collegeEligibleParticipants(await this.loadAutoAwardParticipants());


    const config = await this.db.getLeaderboardConfig();
    const autoAwards = LeaderboardEngine.calculateAutoAwards({
      colleges,
      participants,
      config,
    });

    return LeaderboardEngine.calculateAwardsCoverage({
      colleges,
      awards: awards.map(award => ({
        id: award.id,
        college_id: award.collegeId,
        category_id: award.categoryId,
        college_name: award.collegeName,
        category_name: award.categoryName,
        awarded_at: award.awardedAt,
        note: award.note,
        published: award.published,
        certificate_generated: award.certificateGenerated,
      })),
      autoLeads: autoAwards.map((a) => ({
        categoryId: a.categoryId,
        leadingCollegeId: a.leadingCollegeId,
      })),
    });
  }
}
