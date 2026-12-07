import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class PresentationsService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'getEventConfig'
    | 'getTeamForUser'
    | 'getTeamForAdminSession'
    | 'juryWorkflow'
    | 'listPresentationStages'
  >;

  constructor(
    connection: PresentationsService['connection'],
    db: PresentationsService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  // ============================================================================
  // Live Presentation & Participant Peer Ranking
  // ============================================================================
  async getActivePresentation(userId: string, userEmail: string, editionSlug: string, scopedTeamId?: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const rankingConfig = config.presentation_ranking_config || {
      mode: 'single',
      scale_min: 1,
      scale_max: 10,
      allow_feedback: true,
      criteria: [{ key: 'overall', label: 'Overall Project Rating', max: 10 }],
    };

    const isEnabled = Boolean(config.presentation_ranking_enabled);
    const isPublished = Boolean(config.presentation_rankings_published);
    const presentingTeamId = config.presenting_team_id || null;

    const userTeam = scopedTeamId
      ? await this.db.getTeamForAdminSession(scopedTeamId, 'id, team_name, status')
      : await this.db.getTeamForUser(userId, userEmail, 'id, team_name, status');
    const isSelf = Boolean(userTeam && presentingTeamId && userTeam.id === presentingTeamId);

    if (!isEnabled || !presentingTeamId) {
      return {
        enabled: false,
        published: isPublished,
        isSelf: false,
        userTeamId: userTeam?.id || null,
        presenting: null,
        config: rankingConfig,
        myRanking: null,
      };
    }

    let presentingTeam: any = null;
    let presentingSubmission: any = null;

    if (this.connection.isLive && this.connection.client) {
      const { data: teamData, error: teamError } = await this.connection.client
        .from('teams')
        .select('id, team_name, problem_statement_title, solution_medium, submissions(*)')
        .eq('id', presentingTeamId)
        .maybeSingle();
      if (teamError) throw new Error('Unable to load the active presentation.');
      if (teamData) {
        presentingTeam = teamData;
        presentingSubmission = teamData.submissions?.[0] || null;
      }
    } else {
      presentingTeam = mockStorage.teams.find((t: any) => t.id === presentingTeamId) || null;
      presentingSubmission = (presentingTeam?.submissions?.[0] || (mockStorage.submissions as any[]).find((s) => s.team_id === presentingTeamId)) || null;
    }

    let myRanking: any = null;
    if (!scopedTeamId && this.connection.isLive && this.connection.client) {
      const { data: rankData, error: rankError } = await this.connection.client
        .from('squad_presentation_rankings')
        .select('scores, total_score, feedback')
        .eq('presenting_team_id', presentingTeamId)
        .eq('ranking_user_id', userId)
        .maybeSingle();
      if (rankError) throw new Error('Unable to verify your saved ballot.');
      if (rankData) {
        myRanking = {
          scores: rankData.scores,
          totalScore: Number(rankData.total_score),
          feedback: rankData.feedback || '',
        };
      }
    } else if (!scopedTeamId) {
      const rankData = (mockStorage.presentationRankings as any[]).find(
        (r) => r.presenting_team_id === presentingTeamId && r.ranking_user_id === userId
      );
      if (rankData) {
        myRanking = {
          scores: rankData.scores,
          totalScore: Number(rankData.total_score),
          feedback: rankData.feedback || '',
        };
      }
    }

    return {
      enabled: true,
      published: isPublished,
      isSelf,
      userTeamId: userTeam?.id || null,
      presenting: presentingTeam ? {
        id: presentingTeam.id,
        teamName: presentingTeam.team_name,
        problemStatement: presentingTeam.problem_statement_title,
        medium: presentingTeam.solution_medium,
        submission: presentingSubmission ? {
          title: presentingSubmission.title,
          summary: presentingSubmission.summary,
          githubUrl: presentingSubmission.github_url,
          liveDemoUrl: presentingSubmission.live_demo_url,
          demoVideoUrl: presentingSubmission.demo_video_url,
          techStack: presentingSubmission.tech_stack,
        } : null,
      } : null,
      config: rankingConfig,
      myRanking,
    };
  }

  async submitParticipantPresentationRanking(params: {
    userId: string;
    userEmail: string;
    editionSlug: string;
    stageId?: string;
    presentingTeamId?: string;
    scores: Record<string, number>;
    feedback?: string;
  }) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(params.editionSlug);
    if (!config.presentation_ranking_enabled || !config.presenting_team_id) {
      throw new Error('No presentation is currently open for ranking.');
    }

    if (params.presentingTeamId && params.presentingTeamId !== config.presenting_team_id) {
      throw new Error('The presentation changed. Review the current squad before voting.');
    }

    const userTeam = await this.db.getTeamForUser(params.userId, params.userEmail, 'id, team_name, status');
    if (!userTeam) {
      throw new Error('Only participants of registered squads can evaluate presentations.');
    }
    if (userTeam.id === config.presenting_team_id) {
      throw new Error('You cannot rank your own squad.');
    }

    const rankingConfig = config.presentation_ranking_config || {
      mode: 'single',
      scale_min: 1,
      scale_max: 10,
      criteria: [{ key: 'overall', max: 10 }],
    };

    const min = Number(rankingConfig.scale_min || 1);
    const max = Number(rankingConfig.scale_max || 10);
    const criteriaList = Array.isArray(rankingConfig.criteria) && rankingConfig.criteria.length > 0
      ? rankingConfig.criteria
      : [{ key: 'overall', max }];

    let sum = 0;
    for (const c of criteriaList) {
      const val = params.scores[c.key];
      if (typeof val !== 'number' || isNaN(val) || val < min || val > (c.max || max)) {
        throw new Error(`Score for "${c.label || c.key}" must be between ${min} and ${c.max || max}.`);
      }
      sum += val;
    }
    const totalScore = Number((sum / criteriaList.length).toFixed(2));
    const feedbackClean = params.feedback?.trim() || null;

    if (this.connection.isLive && this.connection.client) {
      const payload = {
        edition_slug: params.editionSlug,
        presenting_team_id: config.presenting_team_id,
        stage_id: params.stageId || null,
        ranking_team_id: userTeam.id,
        ranking_user_id: params.userId,
        scores: params.scores,
        total_score: totalScore,
        feedback: feedbackClean,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await this.connection.client
        .from('squad_presentation_rankings')
        .upsert(payload, { onConflict: 'presenting_team_id,ranking_user_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error submitting presentation ranking: ${error.message}`);
      return { success: true, totalScore, ranking: data };
    }

    const existingIdx = (mockStorage.presentationRankings as any[]).findIndex(
      (r) => r.presenting_team_id === config.presenting_team_id && r.ranking_user_id === params.userId
    );
    const entry = {
      id: existingIdx >= 0 ? (mockStorage.presentationRankings as any[])[existingIdx].id : `rank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      edition_slug: params.editionSlug,
      presenting_team_id: config.presenting_team_id,
      stage_id: params.stageId || null,
      ranking_team_id: userTeam.id,
      ranking_user_id: params.userId,
      scores: params.scores,
      total_score: totalScore,
      feedback: feedbackClean,
      created_at: existingIdx >= 0 ? (mockStorage.presentationRankings as any[])[existingIdx].created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      (mockStorage.presentationRankings as any[])[existingIdx] = entry;
    } else {
      (mockStorage.presentationRankings as any[]).push(entry);
    }

    return { success: true, totalScore, ranking: entry };
  }

  async getPublishedPresentationResults(editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    if (!config.presentation_rankings_published) {
      return { published: false, results: [] };
    }

    let allRankings: any[] = [];
    let allTeams: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      allRankings = await this.readPublishedInputs('squad_presentation_rankings',
        'id, presenting_team_id, scores, total_score', editionSlug, 'published ballots');
      allTeams = await this.readPublishedInputs('teams',
        'id, team_name, problem_statement_title, solution_medium', editionSlug, 'teams for published scores');
    } else {
      allRankings = (mockStorage.presentationRankings as any[]).filter((r) => r.edition_slug === editionSlug);
      allTeams = mockStorage.teams.filter((t: any) => t.edition_slug === editionSlug);
    }

    const teamMap = new Map<string, any>();
    for (const t of allTeams) {
      teamMap.set(t.id, t);
    }

    const grouped: Record<string, { totalScores: number[]; scoresByCriteria: Record<string, number[]> }> = {};
    for (const r of allRankings) {
      if (!grouped[r.presenting_team_id]) {
        grouped[r.presenting_team_id] = { totalScores: [], scoresByCriteria: {} };
      }
      grouped[r.presenting_team_id].totalScores.push(Number(r.total_score));
      if (r.scores && typeof r.scores === 'object') {
        for (const [key, val] of Object.entries(r.scores)) {
          if (!grouped[r.presenting_team_id].scoresByCriteria[key]) {
            grouped[r.presenting_team_id].scoresByCriteria[key] = [];
          }
          grouped[r.presenting_team_id].scoresByCriteria[key].push(Number(val));
        }
      }
    }

    const results = Object.entries(grouped).map(([teamId, data]) => {
      const team = teamMap.get(teamId);
      const avgScore = Number(
        (data.totalScores.reduce((a, b) => a + b, 0) / data.totalScores.length).toFixed(2)
      );
      const criteriaAverages: Record<string, number> = {};
      for (const [key, list] of Object.entries(data.scoresByCriteria)) {
        criteriaAverages[key] = Number((list.reduce((a, b) => a + b, 0) / list.length).toFixed(2));
      }

      return {
        teamId,
        teamName: team?.team_name || 'Squad',
        problemStatement: team?.problem_statement_title || '',
        medium: team?.solution_medium || 'hybrid',
        ballotCount: data.totalScores.length,
        finalScore: avgScore,
        criteriaAverages,
      };
    });

    results.sort((a, b) => b.finalScore - a.finalScore);
    const rankedResults = results.map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }));

    return { published: true, results: rankedResults };
  }

  private async readPublishedInputs(
    table: 'teams' | 'squad_presentation_rankings',
    columns: string,
    editionSlug: string,
    description: string,
  ): Promise<any[]> {
    const client = this.connection.client;
    if (!client) throw new Error(`Unable to load ${description}.`);
    const { data, count, error } = await client.from(table).select(columns, { count: 'exact' })
      .eq('edition_slug', editionSlug);
    if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < data.length) {
      throw new Error(`Unable to load ${description}.`);
    }

    const ids = new Set<string>();
    for (const result of data) {
      const row = result as unknown as { id?: unknown };
      if (!row || typeof row.id !== 'string' || !row.id || ids.has(row.id)) {
        throw new Error(`Unable to load ${description}.`);
      }
      ids.add(row.id);
    }
    if (count === data.length) return data;

    const complete = await this.readPresentationPages(table, columns, { edition_slug: editionSlug }, description);
    const byId = new Map(complete.map(row => [row.id, row]));
    if (complete.length !== count || [...ids].some(id => !byId.has(id))) {
      throw new Error(`Unable to load ${description}.`);
    }
    // Keep observed legacy ordering for published ties; append only rows not seen before.
    return [...[...ids].map(id => byId.get(id)), ...complete.filter(row => !ids.has(row.id))];
  }

  private async readPresentationPages(
    table: 'teams' | 'participants' | 'evaluations' | 'squad_presentation_rankings',
    columns: string,
    filters: Record<string, string>,
    description: string,
    confirmedTeamsOnly = false,
  ): Promise<any[]> {
    const client = this.connection.client;
    if (!client) throw new Error(`Unable to load ${description}.`);
    const rows: any[] = [];
    let cursor: string | undefined;
    while (true) {
      let query = client.from(table).select(columns);
      for (const [key, value] of Object.entries(filters)) query = query.eq(key, value);
      if (confirmedTeamsOnly) query = query.in('status', ['confirmed', 'checked_in']);
      query = query.order('id', { ascending: true });
      if (cursor) query = query.gt('id', cursor);
      const { data, error } = await query.limit(250);
      if (error || !Array.isArray(data)) throw new Error(`Unable to load ${description}.`);
      if (data.length === 0) return rows;
      for (const result of data) {
        const row = result as unknown as { id?: unknown };
        if (typeof row.id !== 'string' || !row.id || (cursor && row.id <= cursor)) {
          throw new Error(`Unable to load ${description}.`);
        }
        cursor = row.id;
        rows.push(row);
      }
    }
  }

  async getAdminPresentationOverview(editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const presentingTeamId = config.presenting_team_id || null;

    let confirmedTeams: any[] = [];
    let allParticipants: any[] = [];
    let rankingsForCurrent: any[] = [];
    let allRankings: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      confirmedTeams = (await this.readPresentationPages(
        'teams', 'id, team_name, problem_statement_title, solution_medium, status',
        { edition_slug: editionSlug }, 'presentation teams',
      )).sort((a, b) => String(a.team_name).localeCompare(String(b.team_name)));

      allParticipants = await this.readPresentationPages(
        'participants', 'id, team_id', { edition_slug: editionSlug }, 'presentation participants',
      );

      if (presentingTeamId) {
        rankingsForCurrent = await this.readPresentationPages(
          'squad_presentation_rankings', 'id, scores, total_score',
          { edition_slug: editionSlug, presenting_team_id: presentingTeamId }, 'current presentation ballots',
        );
      }

      allRankings = await this.readPresentationPages(
        'squad_presentation_rankings', 'id, presenting_team_id, total_score',
        { edition_slug: editionSlug }, 'presentation ballots',
      );
    } else {
      confirmedTeams = mockStorage.teams
        .filter((t: any) => t.edition_slug === editionSlug)
        .map((t: any) => ({
          id: t.id,
          team_name: t.team_name,
          problem_statement_title: t.problem_statement_title,
          solution_medium: t.solution_medium,
          status: t.status,
        }));
      allParticipants = mockStorage.participants.filter((p: any) => (p.edition_slug || '2026') === editionSlug);
      if (presentingTeamId) {
        rankingsForCurrent = (mockStorage.presentationRankings as any[]).filter(
          (r) => r.edition_slug === editionSlug && r.presenting_team_id === presentingTeamId
        );
      }
      allRankings = (mockStorage.presentationRankings as any[]).filter((r) => r.edition_slug === editionSlug);
    }

    const presentingTeam = presentingTeamId
      ? confirmedTeams.find((t) => t.id === presentingTeamId) || null
      : null;

    const eligibleParticipants = allParticipants.filter(
      (p) => !presentingTeamId || p.team_id !== presentingTeamId
    );

    const ballotCount = rankingsForCurrent.length;
    const avgScore = ballotCount > 0
      ? Number(
        (
          rankingsForCurrent.reduce((sum, r) => sum + Number(r.total_score), 0) / ballotCount
        ).toFixed(2)
      )
      : null;

    const criteriaAverages: Record<string, number> = {};
    if (ballotCount > 0) {
      const tally: Record<string, number[]> = {};
      for (const r of rankingsForCurrent) {
        if (r.scores && typeof r.scores === 'object') {
          for (const [k, v] of Object.entries(r.scores)) {
            if (!tally[k]) tally[k] = [];
            tally[k].push(Number(v));
          }
        }
      }
      for (const [k, list] of Object.entries(tally)) {
        criteriaAverages[k] = Number((list.reduce((a, b) => a + b, 0) / list.length).toFixed(2));
      }
    }

    const teamSummaryMap: Record<string, { ballots: number; sumScore: number }> = {};
    for (const r of allRankings) {
      if (!teamSummaryMap[r.presenting_team_id]) {
        teamSummaryMap[r.presenting_team_id] = { ballots: 0, sumScore: 0 };
      }
      teamSummaryMap[r.presenting_team_id].ballots += 1;
      teamSummaryMap[r.presenting_team_id].sumScore += Number(r.total_score);
    }

    const allTeamsSummary = Object.entries(teamSummaryMap).map(([teamId, d]) => {
      const t = confirmedTeams.find((team) => team.id === teamId);
      return {
        teamId,
        teamName: t?.team_name || 'Squad',
        problemStatement: t?.problem_statement_title || '',
        ballotCount: d.ballots,
        averageScore: Number((d.sumScore / d.ballots).toFixed(2)),
      };
    });

    return {
      enabled: Boolean(config.presentation_ranking_enabled),
      published: Boolean(config.presentation_rankings_published),
      presentingTeamId,
      presentingTeam,
      config: config.presentation_ranking_config || {
        mode: 'single',
        scale_min: 1,
        scale_max: 10,
        allow_feedback: true,
        criteria: [{ key: 'overall', label: 'Overall Project Rating', max: 10 }],
      },
      confirmedTeams,
      currentStats: {
        ballotCount,
        eligibleVoterCount: eligibleParticipants.length,
        averageScore: avgScore,
        criteriaAverages,
      },
      allTeamsSummary,
    };
  }

  // ============================================================================
  // Multi-Venue & Multi-Stage Presentations & Stage Jury
  // ============================================================================
  async listPresentationStages(editionSlug: string) {
    this.connection.assertCanExecute();
    let stages: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('presentation_stages')
        .select(`
          *,
          current_team:current_team_id(id, team_name, problem_statement_title, solution_medium),
          stage_judges(judge_id, profile:judge_id(id, full_name, email))
        `)
        .eq('edition_slug', editionSlug)
        .order('display_order', { ascending: true });
      if (error) throw new Error(`Database error listing stages: ${error.message}`);
      stages = data || [];
    } else {
      stages = (mockStorage.presentationStages as any[])
        .filter((s) => s.edition_slug === editionSlug)
        .map((s) => {
          const currentTeam = s.current_team_id
            ? mockStorage.teams.find((t: any) => t.id === s.current_team_id) || null
            : null;
          const assignedJudges = (mockStorage.stageJudges as any[])
            .filter((sj) => sj.stage_id === s.id)
            .map((sj) => {
              const prof = mockStorage.profiles.find((p: any) => p.id === sj.judge_id) || {
                id: sj.judge_id,
                full_name: 'Judge',
                email: 'judge@vayuthon.org',
              };
              return { judge_id: sj.judge_id, profile: prof };
            });
          return {
            ...s,
            current_team: currentTeam,
            stage_judges: assignedJudges,
          };
        });
    }
    return stages;
  }

  async createPresentationStage(editionSlug: string, input: {
    name: string;
    venueName: string;
    trackTheme?: string;
    displayOrder?: number;
  }) {
    this.connection.assertCanExecute();
    const stageData = {
      edition_slug: editionSlug,
      name: input.name,
      venue_name: input.venueName,
      track_theme: input.trackTheme || null,
      display_order: input.displayOrder || 1,
      status: 'IDLE',
      current_team_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('presentation_stages')
        .insert(stageData)
        .select()
        .single();
      if (error) throw new Error(`Database error creating stage: ${error.message}`);
      return data;
    }

    const newStage = {
      id: `stage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...stageData,
    };
    (mockStorage.presentationStages as any[]).push(newStage);
    return newStage;
  }

  async updatePresentationStage(stageId: string, input: {
    name?: string;
    venueName?: string;
    trackTheme?: string | null;
    currentTeamId?: string | null;
    status?: 'IDLE' | 'LIVE' | 'PAUSED' | 'CONCLUDED';
    displayOrder?: number;
    judgeIds?: string[];
  }) {
    this.connection.assertCanExecute();
    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (input.name !== undefined) updates.name = input.name;
    if (input.venueName !== undefined) updates.venue_name = input.venueName;
    if (input.trackTheme !== undefined) updates.track_theme = input.trackTheme;
    if (input.status !== undefined) updates.status = input.status;
    if (input.displayOrder !== undefined) updates.display_order = input.displayOrder;
    if (input.currentTeamId !== undefined) {
      updates.current_team_id = input.currentTeamId;
      updates.presentation_started_at = input.currentTeamId ? new Date().toISOString() : null;
      if (input.currentTeamId && !input.status) {
        updates.status = 'LIVE';
      } else if (!input.currentTeamId && !input.status) {
        updates.status = 'IDLE';
      }
    }

    let updatedStage: any = null;
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('presentation_stages')
        .update(updates)
        .eq('id', stageId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating stage: ${error.message}`);
      updatedStage = data;

      if (Array.isArray(input.judgeIds)) {
        await this.connection.client.from('stage_judges').delete().eq('stage_id', stageId);
        if (input.judgeIds.length > 0) {
          const rows = input.judgeIds.map((jid) => ({ stage_id: stageId, judge_id: jid }));
          await this.connection.client.from('stage_judges').insert(rows);
        }
      }
    } else {
      const idx = (mockStorage.presentationStages as any[]).findIndex((s) => s.id === stageId);
      if (idx === -1) throw new Error('Stage not found');
      mockStorage.presentationStages[idx] = {
        ...(mockStorage.presentationStages[idx] as any),
        ...updates,
      };
      updatedStage = mockStorage.presentationStages[idx];

      if (Array.isArray(input.judgeIds)) {
        mockStorage.stageJudges = (mockStorage.stageJudges as any[]).filter(
          (sj) => sj.stage_id !== stageId
        );
        for (const jid of input.judgeIds) {
          (mockStorage.stageJudges as any[]).push({
            id: `sj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            stage_id: stageId,
            judge_id: jid,
          });
        }
      }
    }

    return updatedStage;
  }

  async deletePresentationStage(stageId: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client.from('presentation_stages').delete().eq('id', stageId);
      if (error) throw new Error(`Database error deleting stage: ${error.message}`);
      return true;
    }
    const idx = (mockStorage.presentationStages as any[]).findIndex((s) => s.id === stageId);
    if (idx >= 0) {
      mockStorage.presentationStages.splice(idx, 1);
      mockStorage.stageJudges = (mockStorage.stageJudges as any[]).filter((sj) => sj.stage_id !== stageId);
      return true;
    }
    return false;
  }

  async getJudgeStageAssignment(judgeId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    const stages = await this.db.listPresentationStages(editionSlug);
    const assignedStages = stages.filter((st: any) =>
      st.stage_judges?.some((sj: any) => sj.judge_id === judgeId)
    );
    return {
      allStages: stages,
      assignedStages,
      primaryStage: assignedStages[0] || stages[0] || null,
    };
  }

  async getMasterPresentationScoreSheet(editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const { round } = await this.db.juryWorkflow().context(editionSlug, config.status);
    const stages = await this.db.listPresentationStages(editionSlug);
    let allEvaluations: any[] = [];
    let allPeerRankings: any[] = [];
    let confirmedTeams: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      confirmedTeams = await this.readPresentationPages(
        'teams', 'id, team_name, problem_statement_title, solution_medium, status',
        { edition_slug: editionSlug }, 'presentation teams', true,
      );
      allEvaluations = await this.readPresentationPages(
        'evaluations', 'id, team_id, judge_id, total_score, score_innovation, score_feasibility, score_impact, score_presentation, stage_id',
        { edition_slug: editionSlug, round_id: round.id, status: 'submitted' }, 'presentation evaluations',
      );
      allPeerRankings = await this.readPresentationPages(
        'squad_presentation_rankings', 'id, presenting_team_id, total_score, stage_id',
        { edition_slug: editionSlug }, 'presentation ballots',
      );
    } else {
      confirmedTeams = (mockStorage.teams as any[]).filter(
        (t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status)
      );
      allEvaluations = (mockStorage.evaluations as any[]).filter((e) => e.edition_slug === editionSlug && e.round_id === round.id && e.status === 'submitted');
      allPeerRankings = (mockStorage.presentationRankings as any[]).filter((r) => r.edition_slug === editionSlug);
    }

    const masterSheet = confirmedTeams.map((team) => {
      const teamEvals = allEvaluations.filter((e) => e.team_id === team.id);
      const teamPeers = allPeerRankings.filter((p) => p.presenting_team_id === team.id);

      const juryCount = teamEvals.length;
      const juryTotal = juryCount > 0
        ? Number((teamEvals.reduce((s, e) => s + Number(e.total_score), 0) / juryCount).toFixed(2))
        : null;

      const peerCount = teamPeers.length;
      const peerAvg = peerCount > 0
        ? Number((teamPeers.reduce((s, p) => s + Number(p.total_score), 0) / peerCount).toFixed(2))
        : null;

      const stageInfo = stages.find((st: any) =>
        teamEvals.some((e) => e.stage_id === st.id) || teamPeers.some((p) => p.stage_id === st.id)
      ) || null;

      return {
        roundKind: round.kind,
        teamId: team.id,
        teamName: team.team_name,
        problemStatement: team.problem_statement_title,
        medium: team.solution_medium,
        stage: stageInfo ? { id: stageInfo.id, name: stageInfo.name, venue: stageInfo.venue_name } : null,
        juryMetrics: {
          evaluationsCount: juryCount,
          averageTotal: juryTotal,
          scores: teamEvals.map((e) => ({
            judgeId: e.judge_id,
            total: Number(e.total_score),
            innovation: Number(e.score_innovation),
            feasibility: Number(e.score_feasibility),
            impact: Number(e.score_impact),
            presentation: Number(e.score_presentation),
          })),
        },
        peerMetrics: {
          ballotCount: peerCount,
          averageScore: peerAvg,
        },
      };
    });

    return {
      editionSlug,
      round,
      stages,
      masterSheet,
    };
  }
}
