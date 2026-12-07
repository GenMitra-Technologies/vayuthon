import { JuryRounds, type RoundKind } from '../jury-rounds.ts';
import { assignJudgesToSquads, computeGlobalLeaderboard } from '../scoring-engine.ts';
import type {
  SquadRecord,
  DomainJudge,
  EvaluationRecord,
  PeerRankingRecord,
} from '../scoring-engine.ts';
import type { DatabaseService } from '../supabase.ts';
import type { DatabaseConnection } from './connection.ts';
import { mockStorage } from './mock-storage.ts';

export class JudgingService {
  private readonly connection: Pick<DatabaseConnection, 'assertCanExecute' | 'client' | 'isLive'>;
  private readonly db: Pick<
    DatabaseService,
    | 'assignStaffToTeam'
    | 'getCurrentJuryDeliberation'
    | 'getEventConfig'
    | 'getGlobalLeaderboard'
    | 'getPrizes'
    | 'isAssignedToTeam'
    | 'isJudgeConflictedWithSquad'
    | 'juryAction'
    | 'juryWorkflow'
    | 'listAssignedTeamIds'
    | 'listJudgesWithExpertise'
  >;

  constructor(
    connection: JudgingService['connection'],
    db: JudgingService['db'],
  ) {
    this.connection = connection;
    this.db = db;
  }

  juryWorkflow() { this.connection.assertCanExecute(); return new JuryRounds(this.connection.client, mockStorage); }

  async getJuryWorkflow(edition: string) {
    const [state, floor, final, judges, prizes, legacy, config] = await Promise.all([
      this.db.juryWorkflow().state(edition), this.db.getGlobalLeaderboard(edition, 'floor'),
      this.db.getGlobalLeaderboard(edition, 'final'), this.db.listJudgesWithExpertise(edition), this.db.getPrizes(edition), this.db.getGlobalLeaderboard(edition, 'legacy'), this.db.getEventConfig(edition),
    ]);
    const openRound = state.rounds.find(round => round.kind !== 'legacy' && round.status === 'open');
    const matrix = openRound ? await this.getJudgingMatrix(edition) : null;
    const closeReview = openRound && matrix?.round.id === openRound.id ? {
      roundId: openRound.id,
      teams: matrix.matrix.map(team => ({
        teamId: team.teamId,
        teamName: team.teamName,
        completedCount: team.completedCount,
        requiredCount: openRound.kind === 'final' ? openRound.judge_ids.length : openRound.min_reviews,
        missingJudges: team.assignedJudges
          .filter(judge => judge.evaluationStatus !== 'submitted')
          .map(judge => ({ id: judge.judgeId, name: judge.judgeName })),
      })).filter(team => team.completedCount < team.requiredCount || team.missingJudges.length > 0),
    } : null;
    return { ...state, floor, final, judges, prizes, legacy, closeReview, feedbackReleased: Boolean(config.feedback_released) };
  }

  async juryAction(edition: string, actor: string, action: string, payload: any) {
    if (action === 'open' && payload.kind === 'final') {
      const state = await this.db.juryWorkflow().state(edition);
      for (const judgeId of payload.judgeIds || []) for (const teamId of state.finalistIds) {
        if (await this.db.isJudgeConflictedWithSquad(judgeId, teamId)) throw new Error('A selected final-panel judge has a conflict with a finalist. Choose an independent shared panel.');
      }
      if (!payload.allowGeneralists) {
        const [floor, judges] = await Promise.all([this.db.getGlobalLeaderboard(edition, 'floor'), this.db.listJudgesWithExpertise(edition)]);
        const normalize = (domain: string) => domain.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const team of floor.leaderboard.filter(t => state.finalistIds.includes(t.teamId))) {
          const qualified = judges.filter(j => (payload.judgeIds || []).includes(j.id) && j.expertiseDomains.some((d: string) => team.domainTags.map(normalize).includes(normalize(d))));
          if (qualified.length < (payload.minReviews || 2)) throw new Error(`Finalist '${team.teamName}' does not have enough matching domain experts in the selected panel. Choose qualified judges or explicitly allow generalist reviews.`);
        }
      }
    }
    if (action === 'lock' || action === 'deliberation') {
      const ranking = await this.db.getGlobalLeaderboard(edition, 'final');
      // Unresolved ties can be decided by documented deliberation, but review
      // coverage and conflicts cannot be bypassed by a reason.
      const blockers = ranking.readinessForPodiumLock.blockers.filter((b: string) => !b.startsWith('Unresolved tie'));
      if (blockers.length) throw new Error(blockers.join(' '));
      payload = { ...payload, ranking: ranking.leaderboard, calibration: ranking.calibration, expectedRoundRevision: ranking.round.revision };
    }
    return this.db.juryWorkflow().action(edition, actor, action, payload);
  }

  async isJudgeConflictedWithSquad(judgeId: string, teamId: string): Promise<boolean> {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data: judge, error: judgeError } = await this.connection.client
        .from('profiles')
        .select('email, organization')
        .eq('id', judgeId)
        .maybeSingle();
      if (judgeError || !judge || typeof judge.email !== 'string') {
        throw new Error('Unable to verify judge conflicts. Retry after the judge profile loads.');
      }

      const { data: team, error: teamError } = await this.connection.client
        .from('teams')
        .select(`
          captain_email, captain_user_id,
          participants(email, college)
        `)
        .eq('id', teamId)
        .maybeSingle();
      if (teamError || !team || !Array.isArray(team.participants)) {
        throw new Error('Unable to verify judge conflicts. Retry after the squad details load.');
      }

      if (team.captain_user_id === judgeId) return true;
      if (team.captain_email && team.captain_email.toLowerCase() === judge.email.toLowerCase()) return true;
      if (team.participants) {
        for (const p of team.participants) {
          if (p.email && p.email.toLowerCase() === judge.email.toLowerCase()) return true;
          if (
            judge.organization &&
            p.college &&
            judge.organization.trim().toLowerCase() === p.college.trim().toLowerCase() &&
            judge.organization.trim().length > 3
          ) {
            return true;
          }
        }
      }
      return false;
    }

    const judge = mockStorage.profiles.find((p: any) => p.id === judgeId) as any;
    const team = mockStorage.teams.find((t: any) => t.id === teamId) as any;
    if (!judge || !team) return false;

    if (team.captain_user_id === judgeId) return true;
    if (team.captain_email && team.captain_email.toLowerCase() === judge.email.toLowerCase()) return true;
    const teamParticipants = (mockStorage.participants as any[]).filter((p) => p.team_id === teamId);
    for (const p of teamParticipants) {
      if (p.email && p.email.toLowerCase() === judge.email.toLowerCase()) return true;
      if (
        judge.organization &&
        p.college &&
        judge.organization.trim().toLowerCase() === p.college.trim().toLowerCase() &&
        judge.organization.trim().length > 3
      ) {
        return true;
      }
    }
    return false;
  }

  async listTeamsForJudge(judgeId: string, editionSlug = '2026') {
    const config = await this.db.getEventConfig(editionSlug);
    const { round, finalistIds } = await this.db.juryWorkflow().context(editionSlug, config.status);
    const isFinal = round.kind === 'final';
    const assignedIds = isFinal ? (round.judge_ids.includes(judgeId) ? finalistIds : []) : await this.db.listAssignedTeamIds(judgeId, 'jury');
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const teamIds = assignedIds;
      if (!teamIds.length) return [];

      const { data: teams, error } = await this.connection.client
        .from('teams')
        .select(`
          id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags,
          submissions(title, summary, github_url, demo_video_url, live_demo_url, source_archive_url, evidence_url, results_summary),
          evaluations(round_id, judge_id, total_score, score_innovation, score_feasibility, score_impact, score_presentation, private_feedback, public_feedback, feedback_strengths, feedback_improvements, feedback_next_steps, status)
        `)
        .eq('edition_slug', editionSlug)
        .in('status', ['confirmed', 'checked_in'])
        .in('id', teamIds)
        .order('team_name', { ascending: true });

      if (error) throw new Error(`Database error listing teams for judge: ${error.message}`);

      const { data: judgeProfile } = await this.connection.client
        .from('profiles')
        .select('expertise_domains')
        .eq('id', judgeId)
        .maybeSingle();
      const judgeDomains: string[] = (judgeProfile?.expertise_domains || []).map((d: string) => d.toLowerCase());

      return (teams || []).map((t: any) => {
        const teamDomains: string[] = t.domain_tags || [];
        const matched = teamDomains.filter((d: string) => judgeDomains.includes(d.toLowerCase()));
        return {
          ...t,
          table_number: t.table_number || null,
          domain_tags: teamDomains,
          matchedExpertise: matched,
          myEvaluation: t.evaluations?.find((e: any) => e.judge_id === judgeId && e.round_id === round.id) || null,
        };
      });
    }

    const teamIds = assignedIds;
    const judgeProfile = mockStorage.profiles.find((p: any) => p.id === judgeId) as any;
    const judgeDomains: string[] = (judgeProfile?.expertise_domains || []).map((d: string) => d.toLowerCase());

    return (mockStorage.teams as any[])
      .filter((t) => t.edition_slug === editionSlug && teamIds.includes(t.id) && ['confirmed', 'checked_in'].includes(t.status))
      .map((t) => {
        const sub = (mockStorage.submissions as any[]).find((s) => s.team_id === t.id) || null;
        const myEval = (mockStorage.evaluations as any[]).find((e) => e.team_id === t.id && e.judge_id === judgeId && e.round_id === round.id) || null;
        const teamDomains: string[] = t.domain_tags || [];
        const matched = teamDomains.filter((d: string) => judgeDomains.includes(d.toLowerCase()));
        return {
          id: t.id,
          team_name: t.team_name,
          problem_statement_title: t.problem_statement_title,
          solution_medium: t.solution_medium,
          status: t.status,
          table_number: t.table_number || null,
          domain_tags: teamDomains,
          matchedExpertise: matched,
          submissions: sub ? [sub] : [],
          myEvaluation: myEval,
        };
      });
  }

  async submitEvaluation(judgeId: string, editionSlug: string, input: any) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    if (config.status !== 'FINAL_JURY' && config.status !== 'EVALUATION' && config.status !== 'FLOOR_EVALUATION') {
      throw new Error('Jury scoring is unavailable until the event is in FINAL_JURY or EVALUATION stage.');
    }
    const { round, finalistIds, podiumLock } = await this.db.juryWorkflow().context(editionSlug, config.status);
    if (input.roundId !== round.id) throw new Error('The evaluation round changed. Refresh your queue before scoring.');
    if (round.status !== 'open' || podiumLock) throw new Error('This evaluation round is closed or the podium is locked.');
    if (await this.db.isJudgeConflictedWithSquad(judgeId, input.teamId)) {
      throw new Error('Conflict of interest: You cannot evaluate your own squad.');
    }
    if (round.kind === 'final' && (!finalistIds.includes(input.teamId) || !round.judge_ids.includes(judgeId))) throw new Error('You are not assigned to this finalist in the final round.');
    if (round.kind !== 'final' && !(await this.db.isAssignedToTeam(input.teamId, judgeId, 'jury'))) {
      throw new Error('You are not assigned to score this squad.');
    }

    const evalStatus = input.status || 'draft';

    // Strict validation for submitted scorecards
    if (evalStatus === 'submitted') {
      const scores = [input.scoreInnovation, input.scoreFeasibility, input.scoreImpact, input.scorePresentation];
      const hasInvalidScores = scores.some((s) => typeof s !== 'number' || isNaN(s) || s < 0 || s > 25);
      if (hasInvalidScores) {
        throw new Error('Valid evaluation submission requires complete scores (0-25) across all criteria.');
      }

      if (
        !input.feedbackStrengths || input.feedbackStrengths.trim().length < 5 ||
        !input.feedbackImprovements || input.feedbackImprovements.trim().length < 5 ||
        !input.feedbackNextSteps || input.feedbackNextSteps.trim().length < 5
      ) {
        throw new Error('Valid evaluation submission requires non-empty feedback (minimum 5 characters) for Strengths, Areas for Improvement, and Recommended Next Steps.');
      }
    }

    // Check existing evaluation
    let existingEval: any = null;
    let existingIdx = -1;
    if (this.connection.isLive && this.connection.client) {
      const { data } = await this.connection.client
        .from('evaluations')
        .select('*')
        .eq('team_id', input.teamId)
        .eq('judge_id', judgeId)
        .eq('round_id', round.id)
        .maybeSingle();
      existingEval = data || null;
    } else {
      existingIdx = mockStorage.evaluations.findIndex(
        (e: any) => e.team_id === input.teamId && e.judge_id === judgeId && e.round_id === round.id
      );
      if (existingIdx >= 0) {
        existingEval = mockStorage.evaluations[existingIdx];
      }
    }

    // Check if podium is locked for this edition
    const hasPodiumLock = this.connection.isLive && this.connection.client
      ? await this.connection.client
        .from('podium_locks')
        .select('id')
        .eq('edition_slug', editionSlug)
        .limit(1)
        .maybeSingle()
        .then((r) => Boolean(r.data))
      : mockStorage.podiumLocks.some((l: any) => l.edition_slug === editionSlug);

    if (existingEval && existingEval.status === 'submitted') {
      if (hasPodiumLock) {
        throw new Error('Official podium is locked. Submitted evaluations cannot be modified without an auditable correction procedure.');
      }

      const isScoresSame =
        Number(existingEval.score_innovation) === Number(input.scoreInnovation) &&
        Number(existingEval.score_feasibility) === Number(input.scoreFeasibility) &&
        Number(existingEval.score_impact) === Number(input.scoreImpact) &&
        Number(existingEval.score_presentation) === Number(input.scorePresentation) &&
        (existingEval.feedback_strengths || '') === (input.feedbackStrengths || '') &&
        (existingEval.feedback_improvements || '') === (input.feedbackImprovements || '') &&
        (existingEval.feedback_next_steps || '') === (input.feedbackNextSteps || '') &&
        (existingEval.private_feedback || '') === (input.privateFeedback || '') &&
        (existingEval.public_feedback || '') === (input.publicFeedback || '') &&
        (existingEval.stage_id || null) === (input.stageId || null) && existingEval.status === evalStatus;

      // Repeated identical submission is deterministic and safe
      if (isScoresSame) {
        return existingEval;
      }

      // If modifying submitted evaluation, require auditable correction reason
      if (!input.correctionReason || input.correctionReason.trim().length < 5) {
        throw new Error('Submitted evaluations cannot be silently overwritten. An auditable correction reason (minimum 5 characters) is required.');
      }

      // Record correction in audit log
      const correctionRecord = {
        id: crypto.randomUUID(),
        evaluation_id: existingEval.id,
        team_id: input.teamId,
        judge_id: judgeId,
        edition_slug: editionSlug,
        prior_values: {
          total_score: existingEval.total_score,
          private_feedback: existingEval.private_feedback,
          public_feedback: existingEval.public_feedback,
          stage_id: existingEval.stage_id,
          score_innovation: existingEval.score_innovation,
          score_feasibility: existingEval.score_feasibility,
          score_impact: existingEval.score_impact,
          score_presentation: existingEval.score_presentation,
          feedback_strengths: existingEval.feedback_strengths,
          feedback_improvements: existingEval.feedback_improvements,
          feedback_next_steps: existingEval.feedback_next_steps,
          status: existingEval.status,
        },
        new_values: {
          total_score: [input.scoreInnovation, input.scoreFeasibility, input.scorePresentation, input.scoreImpact].every(s => typeof s === 'number') ? input.scoreInnovation + input.scoreFeasibility + input.scorePresentation + input.scoreImpact : null,
          private_feedback: input.privateFeedback || null,
          public_feedback: input.publicFeedback || null,
          stage_id: input.stageId || null,
          score_innovation: input.scoreInnovation,
          score_feasibility: input.scoreFeasibility,
          score_impact: input.scoreImpact,
          score_presentation: input.scorePresentation,
          feedback_strengths: input.feedbackStrengths,
          feedback_improvements: input.feedbackImprovements,
          feedback_next_steps: input.feedbackNextSteps,
          status: evalStatus,
        },
        actor_id: judgeId,
        reason: input.correctionReason.trim(),
        created_at: new Date().toISOString(),
      };

      if (!this.connection.isLive) {
        (mockStorage as any).evaluationCorrections ||= [];
        (mockStorage as any).evaluationCorrections.push(correctionRecord);
      }
    }

    const evalData = {
      round_id: round.id,
      correction_reason: input.correctionReason || null,
      judge_id: judgeId,
      team_id: input.teamId,
      edition_slug: editionSlug,
      score_innovation: input.scoreInnovation !== undefined ? input.scoreInnovation : null,
      score_feasibility: input.scoreFeasibility !== undefined ? input.scoreFeasibility : null,
      score_impact: input.scoreImpact !== undefined ? input.scoreImpact : null,
      score_presentation: input.scorePresentation !== undefined ? input.scorePresentation : null,
      stage_id: input.stageId || null,
      private_feedback: input.privateFeedback || null,
      public_feedback: input.publicFeedback || null,
      feedback_strengths: input.feedbackStrengths || null,
      feedback_improvements: input.feedbackImprovements || null,
      feedback_next_steps: input.feedbackNextSteps || null,
      status: evalStatus,
      updated_at: new Date().toISOString(),
    };

    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('evaluations')
        .upsert(evalData, { onConflict: 'team_id,judge_id,round_id' })
        .select()
        .single();
      if (error) throw new Error(`Database error saving evaluation: ${error.message}`);
      return data;
    }

    const total =
      input.scoreInnovation !== undefined &&
        input.scoreFeasibility !== undefined &&
        input.scoreImpact !== undefined &&
        input.scorePresentation !== undefined
        ? Number(input.scoreInnovation) +
        Number(input.scoreFeasibility) +
        Number(input.scoreImpact) +
        Number(input.scorePresentation)
        : null;

    if (existingIdx >= 0) {
      mockStorage.evaluations[existingIdx] = {
        ...mockStorage.evaluations[existingIdx],
        ...evalData,
        total_score: total,
      };
      return mockStorage.evaluations[existingIdx];
    } else {
      const newEval = {
        id: 'eval_' + Math.random().toString(36).substring(2, 10),
        ...evalData,
        total_score: total,
        created_at: new Date().toISOString(),
      };
      mockStorage.evaluations.push(newEval);
      return newEval;
    }
  }

  async listJudgesWithExpertise(editionSlug: string) {
    this.connection.assertCanExecute();
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('profiles')
        .select('id, email, full_name, role, organization, expertise_domains')
        .eq('role', 'judge')
        .order('full_name', { ascending: true });
      if (error) throw new Error(`Database error listing judges: ${error.message}`);
      return (data || []).map((j: any) => ({
        id: j.id,
        email: j.email,
        fullName: j.full_name,
        organization: j.organization,
        expertiseDomains: j.expertise_domains || [],
      }));
    }

    return (mockStorage.profiles as any[])
      .filter((p) => p.role === 'judge')
      .map((p) => ({
        id: p.id,
        email: p.email,
        fullName: p.full_name,
        organization: p.organization,
        expertiseDomains: p.expertise_domains || [],
      }));
  }

  async updateJudgeExpertise(judgeId: string, domains: string[]) {
    this.connection.assertCanExecute();
    const cleanDomains = domains.map((d) => d.trim().toLowerCase()).filter(Boolean);
    if (this.connection.isLive && this.connection.client) {
      const { data, error } = await this.connection.client
        .from('profiles')
        .update({ expertise_domains: cleanDomains, updated_at: new Date().toISOString() })
        .eq('id', judgeId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating judge expertise: ${error.message}`);
      return data;
    }

    const profile = mockStorage.profiles.find((p: any) => p.id === judgeId) as any;
    if (!profile) throw new Error(`Judge profile '${judgeId}' not found.`);
    profile.expertise_domains = cleanDomains;
    profile.updated_at = new Date().toISOString();
    return profile;
  }

  async updateSquadTable(editionSlug: string, teamId: string, tableNumber: string | null, allowDuplicate: boolean) {
    this.connection.assertCanExecute();
    const changes = { table_number: tableNumber, updated_at: new Date().toISOString() };
    if (this.connection.isLive && this.connection.client) {
      const teams = () => this.connection.client!.from('teams');
      if (tableNumber && !allowDuplicate) {
        const pattern = tableNumber.replace(/[\\%_]/g, (character) => '\\' + character);
        const candidates = teams().select('team_name').eq('edition_slug', editionSlug).neq('id', teamId);
        // PostgREST treats '*' as a LIKE wildcard, so compare literal asterisks exactly.
        const matching = tableNumber.includes('*')
          ? candidates.eq('table_number', tableNumber)
          : candidates.ilike('table_number', pattern);
        const { data: conflict, error } = await matching.limit(1).maybeSingle();
        if (error) throw error;
        if (conflict) return { conflict: conflict.team_name };
      }
      const { data, error } = await teams().update(changes)
        .eq('edition_slug', editionSlug).eq('id', teamId).select('table_number').maybeSingle();
      if (error) throw error;
      return data ? { tableNumber: data.table_number } : null;
    }

    const teams = mockStorage.teams.filter((team: any) => team.edition_slug === editionSlug);
    const team = teams.find((candidate: any) => candidate.id === teamId) as any;
    if (!team) return null;
    if (tableNumber && !allowDuplicate) {
      const conflict = teams.find((candidate: any) =>
        candidate.id !== teamId && candidate.table_number?.trim().toLowerCase() === tableNumber.toLowerCase()
      ) as any;
      if (conflict) return { conflict: conflict.team_name };
    }
    Object.assign(team, changes);
    return { tableNumber };
  }

  async updateSquadDomains(teamId: string, data: { tableNumber?: string; domainTags: string[] }) {
    this.connection.assertCanExecute();
    const cleanTags = data.domainTags.map((t) => t.trim().toLowerCase()).filter(Boolean);
    const updatePayload: Record<string, any> = {
      domain_tags: cleanTags,
      updated_at: new Date().toISOString(),
    };
    if (data.tableNumber !== undefined) {
      updatePayload.table_number = data.tableNumber.trim();
    }

    if (this.connection.isLive && this.connection.client) {
      const { data: team, error } = await this.connection.client
        .from('teams')
        .update(updatePayload)
        .eq('id', teamId)
        .select()
        .single();
      if (error) throw new Error(`Database error updating squad domains: ${error.message}`);
      return team;
    }

    const team = mockStorage.teams.find((t: any) => t.id === teamId) as any;
    if (!team) throw new Error(`Squad '${teamId}' not found.`);
    if (data.tableNumber !== undefined) {
      team.table_number = data.tableNumber.trim();
    }
    team.domain_tags = cleanTags;
    team.updated_at = new Date().toISOString();
    return team;
  }

  private async readJudgingPages(
    table: 'teams' | 'profiles' | 'team_staff_assignments' | 'evaluations' | 'squad_presentation_rankings',
    columns: string,
    filters: Record<string, string>,
    description: string,
  ): Promise<any[]> {
    const client = this.connection.client;
    if (!client) throw new Error(`Unable to load ${description}.`);
    const rows: any[] = [];
    let cursor: string | undefined;
    while (true) {
      let query = client.from(table).select(columns);
      for (const [column, value] of Object.entries(filters)) query = query.eq(column, value);
      if (table === 'teams') query = query.in('status', ['confirmed', 'checked_in']);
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

  async autoAssignDomainJudges(
    editionSlug: string,
    options: { minJudgesPerSquad?: number; allowGeneralistFallback?: boolean; maxWorkloadPerJudge?: number } = {},
    adminId: string
  ) {
    this.connection.assertCanExecute();
    const minJudges = options.minJudgesPerSquad ?? 2;
    const allowFallback = options.allowGeneralistFallback ?? true;

    // 1. Fetch eligible squads
    let squads: SquadRecord[] = [];
    let judges: DomainJudge[] = [];
    let existingAssignments: Array<{ teamId: string; staffId: string }> = [];

    if (this.connection.isLive && this.connection.client) {
      const tData = await this.readJudgingPages(
        'teams', 'id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags, captain_email, participants(email, college)',
        { edition_slug: editionSlug }, 'squads for judge assignments',
      );
      squads = tData.map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatementTitle: t.problem_statement_title,
        solutionMedium: t.solution_medium,
        status: t.status,
        tableNumber: t.table_number,
        domainTags: t.domain_tags || [],
        captainEmail: t.captain_email,
        participants: t.participants || [],
      }));

      const jData = await this.readJudgingPages(
        'profiles', 'id, email, full_name, organization, expertise_domains', { role: 'judge' }, 'profiles for judge assignments',
      );
      judges = jData.map((j: any) => ({
        id: j.id,
        email: j.email,
        fullName: j.full_name,
        organization: j.organization,
        expertiseDomains: j.expertise_domains || [],
      }));

      const aData = await this.readJudgingPages(
        'team_staff_assignments', 'id, team_id, staff_id', { assignment_type: 'jury' }, 'existing judge assignments',
      );
      existingAssignments = aData.map((a: any) => ({ teamId: a.team_id, staffId: a.staff_id }));
    } else {
      squads = (mockStorage.teams as any[])
        .filter((t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status))
        .map((t) => {
          const parts = (mockStorage.participants as any[]).filter((p) => p.team_id === t.id);
          return {
            id: t.id,
            teamName: t.team_name,
            problemStatementTitle: t.problem_statement_title,
            solutionMedium: t.solution_medium,
            status: t.status,
            tableNumber: t.table_number || null,
            domainTags: t.domain_tags || [],
            captainEmail: t.captain_email,
            participants: parts.map((p) => ({ email: p.email, college: p.college })),
          };
        });

      judges = (mockStorage.profiles as any[])
        .filter((p) => p.role === 'judge')
        .map((p) => ({
          id: p.id,
          email: p.email,
          fullName: p.full_name,
          organization: p.organization,
          expertiseDomains: p.expertise_domains || [],
        }));

      existingAssignments = (mockStorage.staffAssignments as any[])
        .filter((a) => a.assignment_type === 'jury')
        .map((a) => ({ teamId: a.team_id, staffId: a.staff_id }));
    }

    const result = assignJudgesToSquads(squads, judges, existingAssignments, {
      minJudgesPerSquad: minJudges,
      allowGeneralistFallback: allowFallback,
      maxWorkloadPerJudge: options.maxWorkloadPerJudge,
    });

    // Persist new assignments
    for (const a of result.assignments) {
      await this.db.assignStaffToTeam(a.teamId, a.judgeId, 'jury', adminId);
    }

    return {
      success: true,
      newAssignmentsCount: result.assignments.length,
      assignments: result.assignments,
      warnings: result.warnings,
      workloads: result.workloads,
      summary: result.squadAssignmentsSummary,
    };
  }

  async getJudgingMatrix(editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const { round, finalistIds } = await this.db.juryWorkflow().context(editionSlug, config.status);
    let squads: any[] = [];
    let judges: any[] = [];
    let assignments: any[] = [];
    let evaluations: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      squads = (await this.readJudgingPages(
        'teams', 'id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags',
        { edition_slug: editionSlug }, 'judging squads',
      )).sort((a, b) => {
        if (a.table_number == null || b.table_number == null) return (a.table_number == null ? 1 : 0) - (b.table_number == null ? 1 : 0);
        return String(a.table_number).localeCompare(String(b.table_number));
      });
      judges = await this.readJudgingPages(
        'profiles', 'id, email, full_name, organization, expertise_domains', { role: 'judge' }, 'judging profiles',
      );
      if (round.kind !== 'final') {
        assignments = await this.readJudgingPages(
          'team_staff_assignments', 'id, team_id, staff_id', { assignment_type: 'jury' }, 'judge assignments',
        );
      }
      evaluations = await this.readJudgingPages(
        'evaluations', 'id, team_id, judge_id, total_score, status',
        { edition_slug: editionSlug, round_id: round.id }, 'judging evaluations',
      );
    } else {
      squads = (mockStorage.teams as any[]).filter(
        (t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status)
      );
      judges = (mockStorage.profiles as any[]).filter((p) => p.role === 'judge');
      assignments = (mockStorage.staffAssignments as any[]).filter((a) => a.assignment_type === 'jury');
      evaluations = (mockStorage.evaluations as any[]).filter((e) => e.edition_slug === editionSlug && e.round_id === round.id);
    }

    if (round.kind === 'final') { squads = squads.filter(s => finalistIds.includes(s.id)); assignments = squads.flatMap(s => round.judge_ids.map(id => ({ team_id: s.id, staff_id: id }))); }
    const matrix = squads.map((squad) => {
      const squadDomains: string[] = (squad.domain_tags || []).map((d: string) => d.toLowerCase());
      const squadAssignments = assignments.filter((a) => a.team_id === squad.id);
      const assignedJudges = squadAssignments.map((a) => {
        const j = judges.find((x) => x.id === a.staff_id);
        const jDomains: string[] = (j?.expertise_domains || []).map((d: string) => d.toLowerCase());
        const matched = squadDomains.filter((d) => jDomains.includes(d));
        const ev = evaluations.find((e) => e.team_id === squad.id && e.judge_id === a.staff_id);
        return {
          judgeId: a.staff_id,
          judgeName: j ? j.full_name : 'Unknown Judge',
          organization: j?.organization || null,
          isExpertMatch: matched.length > 0,
          matchedDomains: matched,
          evaluationStatus: ev ? ev.status : 'pending',
          score: ev && ev.status === 'submitted' ? Number(ev.total_score) : null,
        };
      });

      const completedEvals = assignedJudges.filter((aj) => aj.evaluationStatus === 'submitted').length;
      const isReady = completedEvals >= round.min_reviews;
      const warnings: string[] = [];
      if (assignedJudges.length < round.min_reviews) {
        warnings.push(`Only ${assignedJudges.length}/${round.min_reviews} judges assigned.`);
      }
      if (completedEvals < round.min_reviews) {
        warnings.push(`Only ${completedEvals}/${round.min_reviews} evaluations completed.`);
      }

      return {
        teamId: squad.id,
        teamName: squad.team_name,
        tableNumber: squad.table_number || null,
        domainTags: squad.domain_tags || [],
        assignedJudges,
        assignedCount: assignedJudges.length,
        completedCount: completedEvals,
        isReady,
        warnings,
      };
    });

    return {
      editionSlug,
      round,
      totalSquads: squads.length,
      totalJudges: judges.length,
      matrix,
    };
  }

  async getGlobalLeaderboard(editionSlug: string, roundKind: RoundKind = 'final') {
    const workflow = await this.db.juryWorkflow().state(editionSlug);
    const round = workflow.rounds.find(r => r.kind === roundKind);
    if (!round) throw new Error('Unable to load the leaderboard round.');
    this.connection.assertCanExecute();
    let squads: SquadRecord[] = [];
    let evaluations: EvaluationRecord[] = [];
    let peerRankings: PeerRankingRecord[] = [];

    if (this.connection.isLive && this.connection.client) {
      const tData = await this.readJudgingPages(
        'teams', 'id, team_name, problem_statement_title, solution_medium, status, table_number, domain_tags',
        { edition_slug: editionSlug }, 'leaderboard squads',
      );
      squads = tData.map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatementTitle: t.problem_statement_title,
        solutionMedium: t.solution_medium,
        status: t.status,
        tableNumber: t.table_number,
        domainTags: t.domain_tags || [],
      }));

      const evData = await this.readJudgingPages(
        'evaluations', 'id, team_id, judge_id, score_innovation, score_feasibility, score_presentation, score_impact, total_score, status, stage_id, created_at, updated_at',
        { edition_slug: editionSlug, round_id: round.id }, 'leaderboard evaluations',
      );
      evaluations = evData.map((e: any) => ({
        id: e.id,
        teamId: e.team_id,
        judgeId: e.judge_id,
        scoreInnovation: Number(e.score_innovation),
        scoreFeasibility: Number(e.score_feasibility),
        scorePresentation: Number(e.score_presentation),
        scoreImpact: Number(e.score_impact),
        totalScore: Number(e.total_score),
        status: e.status,
        stageId: e.stage_id,
        createdAt: e.created_at,
        updatedAt: e.updated_at,
      }));

      const prData = await this.readJudgingPages(
        'squad_presentation_rankings', 'id, presenting_team_id, ranking_user_id, total_score, stage_id',
        { edition_slug: editionSlug }, 'leaderboard presentation votes',
      );
      peerRankings = prData.map((p: any) => ({
        id: p.id,
        presentingTeamId: p.presenting_team_id,
        rankingUserId: p.ranking_user_id,
        totalScore: Number(p.total_score),
        stageId: p.stage_id,
      }));
    } else {
      squads = (mockStorage.teams as any[])
        .filter((t) => t.edition_slug === editionSlug && ['confirmed', 'checked_in'].includes(t.status))
        .map((t) => ({
          id: t.id,
          teamName: t.team_name,
          problemStatementTitle: t.problem_statement_title,
          solutionMedium: t.solution_medium,
          status: t.status,
          tableNumber: t.table_number || null,
          domainTags: t.domain_tags || [],
        }));

      evaluations = (mockStorage.evaluations as any[])
        .filter((e) => e.edition_slug === editionSlug && e.round_id === round.id)
        .map((e) => ({
          id: e.id,
          teamId: e.team_id,
          judgeId: e.judge_id,
          scoreInnovation: Number(e.score_innovation),
          scoreFeasibility: Number(e.score_feasibility),
          scorePresentation: Number(e.score_presentation),
          scoreImpact: Number(e.score_impact),
          totalScore: Number(e.total_score),
          status: e.status,
          stageId: e.stage_id,
          feedbackStrengths: e.feedback_strengths,
          feedbackImprovements: e.feedback_improvements,
          feedbackNextSteps: e.feedback_next_steps,
          privateFeedback: e.private_feedback,
          createdAt: e.created_at,
          updatedAt: e.updated_at,
        }));

      peerRankings = (mockStorage.presentationRankings as any[])
        .filter((p) => p.edition_slug === editionSlug)
        .map((p) => ({
          id: p.id,
          presentingTeamId: p.presenting_team_id,
          rankingUserId: p.ranking_user_id,
          totalScore: Number(p.total_score),
          stageId: p.stage_id,
        }));
    }

    const config = await this.db.getEventConfig(editionSlug);
    let judges: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const jData = await this.readJudgingPages(
        'profiles', 'id, email, full_name, organization, expertise_domains', { role: 'judge' }, 'leaderboard judge profiles',
      );
      judges = jData.map((j: any) => ({
        id: j.id,
        email: j.email,
        fullName: j.full_name,
        organization: j.organization,
        expertiseDomains: j.expertise_domains || [],
      }));
    } else {
      judges = (mockStorage.profiles as any[])
        .filter((p) => p.role === 'judge')
        .map((j) => ({
          id: j.id,
          email: j.email,
          fullName: j.full_name,
          organization: j.organization,
          expertiseDomains: j.expertise_domains || [],
        }));
    }

    if (roundKind === 'final') squads = squads.filter(s => workflow.finalistIds.includes(s.id));
    const result = computeGlobalLeaderboard(squads, evaluations, peerRankings, editionSlug, round.min_reviews, judges, {
      calibrationPolicyApproved: true,
      allowFallbackReviewsToQualify: roundKind === 'floor' || round.allow_generalists,
    });
    if (roundKind === 'final') {
      if (round.status !== 'closed') result.readinessForPodiumLock.blockers.push('Close final judging before confirming winners.');
      const shared = round.judge_ids.filter(j => squads.length > 0 && squads.every(s => evaluations.some(e => e.teamId === s.id && e.judgeId === j && e.status === 'submitted')));
      if (shared.length !== round.judge_ids.length || shared.length < round.min_reviews) result.readinessForPodiumLock.blockers.push('Every selected final-panel judge must evaluate every finalist.');
      for (const row of result.leaderboard) if (!row.isEligibleForPodium) result.readinessForPodiumLock.blockers.push(`Finalist '${row.teamName}' needs ${round.min_reviews} qualifying final reviews.`);
      result.readinessForPodiumLock.isReady = result.readinessForPodiumLock.blockers.length === 0;
    }
    return { ...result, round, scoringPolicy: roundKind === 'final' ? 'final_round_raw_mean' : 'floor_round_raw_mean' };
  }

  async getGlobalTop3(editionSlug: string) {
    this.connection.assertCanExecute();
    const leaderboardResult = await this.db.getGlobalLeaderboard(editionSlug);
    let prizes: any[] = [];
    let currentLock: any = null;

    if (this.connection.isLive && this.connection.client) {
      const { data: pData, error: prizeError } = await this.connection.client
        .from('prizes')
        .select('*')
        .eq('edition_slug', editionSlug)
        .eq('category', 'podium')
        .order('display_order', { ascending: true });
      if (prizeError || !Array.isArray(pData)) throw new Error('Unable to load podium prizes.');
      prizes = pData;

      const { data: lData, error: lockError } = await this.connection.client
        .from('podium_locks')
        .select('*')
        .eq('edition_slug', editionSlug)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (lockError) throw new Error('Unable to load the podium lock.');
      currentLock = lData ?? null;
    } else {
      prizes = (mockStorage.prizes as any[]).filter(
        (p) => p.edition_slug === editionSlug && p.category === 'podium'
      );
      currentLock = (mockStorage.podiumLocks as any[])
        .filter((l) => l.edition_slug === editionSlug)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] || null;
    }

    const top3Squads = leaderboardResult.leaderboard.slice(0, 3);
    const prizeMappings = top3Squads.map((squad, idx) => {
      const matchedPrize = prizes[idx] || null;
      return {
        rank: squad.rank,
        teamId: squad.teamId,
        teamName: squad.teamName,
        finalJuryScore: squad.finalJuryScore,
        prize: matchedPrize
          ? {
            id: matchedPrize.id,
            rankOrTitle: matchedPrize.rank_or_title,
            cashAmount: matchedPrize.cash_amount,
            icon: matchedPrize.icon_or_emoji,
          }
          : null,
      };
    });

    return {
      editionSlug,
      isLocked: Boolean(currentLock),
      lockedPodium: currentLock,
      readiness: leaderboardResult.readinessForPodiumLock,
      calibration: leaderboardResult.calibration,
      top5Preview: leaderboardResult.top5Preview,
      top3Prizes: prizeMappings,
      audienceChoiceWinner: leaderboardResult.audienceChoiceRankings[0] || null,
    };
  }

  async lockPodiumWinners(adminId: string, editionSlug: string, input: any) {
    const result = await this.db.juryAction(editionSlug, adminId, 'lock', { reason: input.decisionReason, winners: input.confirmedWinners, deliberationId: input.deliberationId });
    return result.podiumLock;
  }

  async publishOfficialResults(adminId: string, editionSlug: string) {
    return this.db.juryAction(editionSlug, adminId, 'publish', { reason: 'Organizer published confirmed official winners.' });
  }

  async getPublicOfficialResults(editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    const isPublished = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status);

    if (!isPublished) {
      return {
        success: true,
        isPublished: false,
        message: 'Official results have not been published yet.',
        winners: [],
      };
    }

    let latestLock: any = null;
    let prizes: any[] = [];
    if (this.connection.isLive && this.connection.client) {
      const { data: lData, error: lockError } = await this.connection.client
        .from('podium_locks')
        .select('*')
        .eq('edition_slug', editionSlug)
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (lockError) throw new Error('Unable to load the published podium lock.');
      latestLock = lData ?? null;

      if (latestLock) {
        const { data: pData, error: prizeError } = await this.connection.client
          .from('prizes')
          .select('*')
          .eq('edition_slug', editionSlug);
        if (prizeError || !Array.isArray(pData)) throw new Error('Unable to load published podium prizes.');
        prizes = pData;
      }
    } else {
      latestLock = (mockStorage.podiumLocks as any[])
        .filter((l) => l.edition_slug === editionSlug && l.is_published)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] || null;
      prizes = (mockStorage.prizes as any[]).filter((p) => p.edition_slug === editionSlug);
    }

    if (!latestLock) {
      return {
        success: true,
        isPublished: true,
        message: 'Results are published, but official podium lock record is pending.',
        winners: [],
      };
    }

    // Sanitize winners: expose ONLY approved public fields
    // rank, teamName, solutionMedium, prize { rankOrTitle, cashAmount, icon }, finalJuryScore
    const prizeMap = new Map(prizes.map((p) => [p.id, p]));
    const rawWinners = Array.isArray(latestLock.ranking_data) ? latestLock.ranking_data.slice(0, 3) : [];
    const prizeMappings = Array.isArray(latestLock.prize_mappings) ? latestLock.prize_mappings : [];

    const sanitizedWinners = rawWinners.map((w: any, idx: number) => {
      const mapping = prizeMappings.find((m: any) => m.teamId === w.teamId || m.rank === w.rank) || prizeMappings[idx];
      const matchedPrize = mapping ? prizeMap.get(mapping.prizeId) : null;
      return {
        rank: w.rank || idx + 1,
        teamName: w.teamName,
        solutionMedium: w.solutionMedium || 'hybrid',
        finalJuryScore: Number(w.finalJuryScore || 0),
        prize: matchedPrize
          ? {
            rankOrTitle: matchedPrize.rank_or_title,
            cashAmount: matchedPrize.cash_amount,
            icon: matchedPrize.icon_or_emoji,
          }
          : null,
      };
    });

    return {
      success: true,
      isPublished: true,
      editionSlug,
      publishedAt: latestLock.published_at,
      winners: sanitizedWinners,
    };
  }

  async releaseJudgeFeedback(adminId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);
    if (!['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status)) {
      throw new Error(`Judge feedback cannot be released before official results are published. Current status: ${config.status}`);
    }

    const releasedAt = new Date().toISOString();
    if (this.connection.isLive && this.connection.client) {
      const { error } = await this.connection.client
        .from('event_config')
        .update({ feedback_released: true, feedback_released_at: releasedAt, updated_at: releasedAt })
        .eq('edition_slug', editionSlug);
      if (error) throw new Error(`Could not release judge feedback: ${error.message}`);
      return { success: true, feedbackReleasedAt: releasedAt };
    }

    mockStorage.config.feedback_released = true;
    (mockStorage.config as any).feedback_released_at = releasedAt;
    return { success: true, feedbackReleasedAt: releasedAt };
  }

  async getSquadFeedback(teamId: string, requestingUserId: string, editionSlug: string) {
    this.connection.assertCanExecute();
    const config = await this.db.getEventConfig(editionSlug);

    const isResultsPublished = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(config.status);
    const isFeedbackReleased = Boolean(config.feedback_released);

    if (!isResultsPublished) {
      return {
        gateOpen: false,
        message: 'Judge feedback will be released once official results are published.',
        status: config.status,
        feedbackReleased: false,
        evaluations: [],
      };
    }

    if (!isFeedbackReleased) {
      return {
        gateOpen: false,
        message: 'Official results are published; judge feedback release is pending organizer authorization.',
        status: config.status,
        feedbackReleased: false,
        evaluations: [],
      };
    }

    // Check authorization: user must be captain or participant in the squad, or an admin
    let isAuthorized = false;
    let evaluations: any[] = [];

    if (this.connection.isLive && this.connection.client) {
      const { data: userProfile, error: profileError } = await this.connection.client
        .from('profiles')
        .select('role, email')
        .eq('id', requestingUserId)
        .maybeSingle();

      if (profileError) throw new Error('Unable to verify squad feedback access.');
      if (userProfile?.role === 'admin' || userProfile?.role === 'super_admin') {
        isAuthorized = true;
      } else {
        const { data: team, error: teamError } = await this.connection.client
          .from('teams')
          .select(`
            captain_user_id, captain_email,
            participants(email)
          `)
          .eq('id', teamId)
          .maybeSingle();
        if (teamError) throw new Error('Unable to verify squad feedback access.');

        if (
          team?.captain_user_id === requestingUserId ||
          (team?.captain_email && team.captain_email.toLowerCase() === userProfile?.email?.toLowerCase()) ||
          team?.participants?.some((p: any) => p.email.toLowerCase() === userProfile?.email?.toLowerCase())
        ) {
          isAuthorized = true;
        }
      }

      if (!isAuthorized) {
        throw new Error('Access denied: You can only view feedback for your own squad.');
      }

      const { data: evData, error: evaluationsError } = await this.connection.client
        .from('evaluations')
        .select('id, round_id, total_score, score_innovation, score_feasibility, score_presentation, score_impact, feedback_strengths, feedback_improvements, feedback_next_steps, public_feedback, created_at')
        .eq('team_id', teamId)
        .eq('status', 'submitted');
      if (evaluationsError || !Array.isArray(evData)) throw new Error('Unable to load squad feedback.');
      evaluations = evData;
    } else {
      const userProfile = mockStorage.profiles.find((p: any) => p.id === requestingUserId) as any;
      if (userProfile?.role === 'admin' || userProfile?.role === 'super_admin') {
        isAuthorized = true;
      } else {
        const team = mockStorage.teams.find((t: any) => t.id === teamId) as any;
        const participants = (mockStorage.participants as any[]).filter((p) => p.team_id === teamId);
        if (
          team?.captain_user_id === requestingUserId ||
          (team?.captain_email && team.captain_email.toLowerCase() === userProfile?.email?.toLowerCase()) ||
          participants.some((p) => p.email.toLowerCase() === userProfile?.email?.toLowerCase())
        ) {
          isAuthorized = true;
        }
      }

      if (!isAuthorized) {
        throw new Error('Access denied: You can only view feedback for your own squad.');
      }

      evaluations = (mockStorage.evaluations as any[]).filter(
        (e) => e.team_id === teamId && e.status === 'submitted'
      );
    }

    const roundState = await this.db.juryWorkflow().state(editionSlug);
    const safeFeedback = evaluations.map((e, idx) => ({
      roundKind: roundState.rounds.find(r => r.id === e.round_id)?.kind || 'legacy',
      judgeLabel: `Judge #${idx + 1}`,
      strengths: e.feedback_strengths || 'Strong effort demonstrated.',
      areasForImprovement: e.feedback_improvements || 'Continue refining the architecture.',
      improvements: e.feedback_improvements || 'Continue refining the architecture.',
      recommendedNextSteps: e.feedback_next_steps || 'Conduct benchmarking and expand test coverage.',
      nextSteps: e.feedback_next_steps || 'Conduct benchmarking and expand test coverage.',
      publicFeedback: e.public_feedback || null,
      submittedAt: e.created_at,
      scores: {
        total: Number(e.total_score || (Number(e.score_innovation || 0) + Number(e.score_feasibility || 0) + Number(e.score_presentation || 0) + Number(e.score_impact || 0))),
      },
    }));

    return {
      gateOpen: true,
      teamId,
      evaluationsCount: safeFeedback.length,
      feedback: safeFeedback,
      scorecards: safeFeedback,
    };
  }

  // ==========================================
  // 5. GRAND FINALE JURY DELIBERATION & HEAD-TO-HEAD
  // ==========================================
  async initJuryDeliberation(editionSlug: string, topSquadIds: string[], title = 'Final Jury Deliberation', actorId = 'system_admin', reason = 'Organizer started final jury deliberation.') {
    const state = await this.db.juryWorkflow().state(editionSlug);
    if (state.rounds.find(r => r.kind === 'final')?.status !== 'closed') throw new Error('Close final judging before deliberation.');
    const result = await this.db.juryAction(editionSlug, actorId, 'deliberation', { teamIds: topSquadIds, title, reason });
    return result.session;
  }

  async getCurrentJuryDeliberation(editionSlug: string, summaryForJudgeId?: string) {
    const { rounds } = await this.db.juryWorkflow().state(editionSlug);
    const finalRound = rounds.find(r => r.kind === 'final')!;
    if (summaryForJudgeId && (finalRound.status !== 'closed' || !finalRound.judge_ids.includes(summaryForJudgeId))) return null;
    let session: any = null;
    let votes: any[] = [];

    if (this.connection.client) {
      const { data, error: sessionError } = await this.connection.client
        .from('jury_deliberations')
        .select('*')
        .eq('edition_slug', editionSlug).eq('round_id', finalRound.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (sessionError) throw new Error('Unable to load jury deliberation.');
      session = data;

      if (session && !summaryForJudgeId) {
        const { data: vData, error: voteError } = await this.connection.client
          .from('jury_deliberation_votes')
          .select('*, profiles:judge_id(full_name)')
          .eq('deliberation_id', session.id);
        if (voteError || !Array.isArray(vData)) throw new Error('Unable to load jury deliberation votes.');
        votes = vData;
      }
    } else {
      session = [...(mockStorage.juryDeliberations as any[])]
        .reverse()
        .find((d) => d.edition_slug === editionSlug && d.round_id === finalRound.id);

      if (session && !summaryForJudgeId) {
        votes = (mockStorage.juryDeliberationVotes as any[]).filter(
          (v) => v.deliberation_id === session.id
        );
      }
    }

    if (!session) return null;
    if (summaryForJudgeId) return { status: session.status };

    const ranking = await this.db.getGlobalLeaderboard(editionSlug, 'final');
    const topSquads = (session.top_squad_ids || []).map((squadId: string) => {
      const row = ranking.leaderboard.find(r => r.teamId === squadId);
      return {
        id: squadId, name: row?.teamName || 'Finalist', tableNumber: row?.tableNumber || 'TBA', projectTitle: row?.teamName || 'Finalist', track: row?.domainTags.join(', ') || 'Open Innovation', headToHeadVotes: votes.filter(v => v.selected_squad_id === squadId).length,
        metrics: row ? { innovation: row.subScores.domainInnovation / 2.5, technicalDepth: row.subScores.technicalDepth / 2.5, impact: row.subScores.realWorldImpact / 2.5, presentation: row.subScores.liveDemonstration / 2.5 } : null,
      };
    });

    return {
      ...session,
      topSquads,
      votesCount: votes.length,
      votes,
    };
  }

  async castJuryDeliberationVote(
    deliberationId: string,
    judgeId: string,
    selectedSquadId: string,
    rationale?: string,
    editionSlug = '2026'
  ) {
    const session = await this.db.getCurrentJuryDeliberation(editionSlug);
    const state = await this.db.juryWorkflow().state(editionSlug);
    const final = state.rounds.find(r => r.kind === 'final')!;
    if (!session || session.id !== deliberationId || !['active', 'head_to_head'].includes(session.status) || state.podiumLock || final.status !== 'closed' || !final.judge_ids.includes(judgeId) || !session.top_squad_ids.includes(selectedSquadId) || !rationale || rationale.trim().length < 5) throw new Error('Voting is closed, unauthorized, or the candidate/rationale is invalid.');
    const vote = {
      id: crypto.randomUUID(),
      deliberation_id: deliberationId,
      judge_id: judgeId,
      selected_squad_id: selectedSquadId,
      rationale: rationale || 'Superior technical depth and hardware prototype fidelity.',
      created_at: new Date().toISOString(),
    };

    if (this.connection.client) {
      const { data, error } = await this.connection.client
        .from('jury_deliberation_votes')
        .upsert(vote, { onConflict: 'deliberation_id,judge_id' })
        .select()
        .single();
      if (error) throw new Error(`Failed to record deliberation vote: ${error.message}`);
      return data;
    }

    const existingIdx = (mockStorage.juryDeliberationVotes as any[]).findIndex(
      (v) => v.deliberation_id === deliberationId && v.judge_id === judgeId
    );
    if (existingIdx >= 0) {
      mockStorage.juryDeliberationVotes[existingIdx] = vote;
    } else {
      mockStorage.juryDeliberationVotes.push(vote);
    }
    return vote;
  }

  async certifyJuryDeliberation(deliberationId: string, podium: Array<{ squadId: string; rank: number; title: string; prizeId: string }>, certifiedBy: string, reason: string, editionSlug = '2026') {
    return this.db.juryAction(editionSlug, certifiedBy, 'lock', { deliberationId, reason, winners: podium.map(p => ({ teamId: p.squadId, rank: p.rank, prizeId: p.prizeId })) });
  }
}
