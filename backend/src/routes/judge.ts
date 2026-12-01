import { Hono } from 'hono';
import { z } from 'zod';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import { SubmitEvaluationInputSchema, DeliberationVoteSchema } from '../types/index.ts';

export const judgeRouter = new Hono<{ Bindings: Record<string, string> }>();

// All judge endpoints require 'judge', 'admin', or 'super_admin' role
judgeRouter.use('*', requireAuth(['judge', 'admin', 'super_admin'], { allowStaffGrants: true }));

const judgeReportNotes = z.object({
  strengths: z.string().trim().min(1).max(700),
  improvements: z.string().trim().min(1).max(700),
  nextSteps: z.string().trim().min(1).max(700),
});

const judgeReportCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('detail'), teamId: z.uuid() }),
  z.object({ action: z.literal('submit'), teamId: z.uuid(), revision: z.number().int().nonnegative(), notes: judgeReportNotes }),
]);

judgeRouter.use('/project-reports', requireAuth(['judge'], { allowStaffGrants: true }));

judgeRouter.get('/project-reports', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  try {
    const reports = await new DatabaseService(c.env).projectReportOperation({
      p_edition: c.env.EDITION_SLUG || '2026', p_action: 'judge_list', p_actor: c.get('user').id,
    });
    return c.json({ reports });
  } catch (error) {
    console.error('[JudgeReports] List failed:', error);
    return c.json({ error: 'Could not load report assignments.' }, 500);
  }
});

judgeRouter.post('/project-reports', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const parsed = judgeReportCommand.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Enter all three feedback sections before submitting.' }, 400);
  const command = parsed.data;
  try {
    const result = await new DatabaseService(c.env).projectReportOperation({
      p_edition: c.env.EDITION_SLUG || '2026', p_actor: c.get('user').id, p_team: command.teamId,
      p_action: command.action === 'detail' ? 'judge_detail' : 'judge_save',
      p_revision: command.action === 'submit' ? command.revision : undefined,
      p_notes: command.action === 'submit' ? command.notes : undefined,
    });
    return c.json(result);
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : null;
    if (error instanceof Error && code === 'P0001') return c.json({ error: error.message }, 409);
    if (code === '42501') return c.json({ error: 'You are not assigned to this project report.' }, 403);
    console.error('[JudgeReports] Command failed:', error);
    return c.json({ error: 'Could not update the project report.' }, 500);
  }
});

/**
 * List squads queued for evaluation with deliverables
 * GET /api/judge/teams
 */
judgeRouter.get('/teams', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    const editionSlug = c.env.EDITION_SLUG || '2026';
    const config = await db.getEventConfig(editionSlug);
    if (config.status !== 'FINAL_JURY' && config.status !== 'EVALUATION' && config.status !== 'FLOOR_EVALUATION') {
      return c.json({
        success: true,
        stageOpen: false,
        totalTeams: 0,
        teams: [],
      });
    }
    const { round } = await db.juryWorkflow().context(editionSlug, config.status);
    const teams = await db.listTeamsForJudge(user.id, editionSlug);
    if (c.req.query('summary') === 'true') return c.json({ success: true, stageOpen: round.status === 'open', round, totalTeams: teams.length, teams: [] });
    const stageContext = await db.getJudgeStageAssignment(user.id, editionSlug);

    return c.json({
      success: true,
      stageOpen: round.status === 'open',
      round,
      totalTeams: teams.length,
      stageAssignment: stageContext,
      teams: teams.map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatement: t.problem_statement_title,
        medium: t.solution_medium,
        status: t.status,
        tableNumber: t.table_number || null,
        domainTags: t.domain_tags || [],
        matchedExpertise: t.matchedExpertise || [],
        submission: (Array.isArray(t.submissions) ? t.submissions[0] : t.submissions) || null,
        myEvaluation: t.myEvaluation || null,
        roundId: round.id,
        roundKind: round.kind,
        roundStatus: round.status,
      })),
    });
  } catch (err: any) {
    console.error('[JudgeRoute] Error listing teams:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Submit or update rubric scorecard for a squad
 * POST /api/judge/evaluate
 */
judgeRouter.post('/evaluate', async (c) => {
  const user = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = SubmitEvaluationInputSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.issues.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
      400
    );
  }

  const input = parseResult.data;
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const evaluation = await db.submitEvaluation(user.id, editionSlug, input);
    return c.json({
      success: true,
      message: 'Evaluation scorecard saved successfully!',
      evaluation,
    });
  } catch (err: any) {
    console.error('[JudgeRoute] Evaluation error:', err.message);
    const message = err.message || 'Unable to save scorecard';
    const isAccessDenied =
      message.includes('FINAL_JURY') ||
      message.includes('not assigned') ||
      message.includes('Conflict of interest');
    return c.json({ success: false, error: message }, isAccessDenied ? 403 : 409);
  }
});

/**
 * GET /api/judge/deliberation/current
 * Active Grand Finale jury deliberation session
 */
judgeRouter.get('/deliberation/current', async (c) => {
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    c.header('Cache-Control', 'no-store');
    const summaryForJudgeId = c.req.query('summary') === 'true' ? c.get('user').id : undefined;
    const session = await db.getCurrentJuryDeliberation(editionSlug, summaryForJudgeId);
    const { votes, ...safeSession } = session || {};
    return c.json({ success: true, session: session ? safeSession : null });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/judge/deliberation/vote
 * Judge casts vote in deliberation round
 */
judgeRouter.post('/deliberation/vote', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = DeliberationVoteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const vote = await db.castJuryDeliberationVote(
      parsed.data.deliberationId,
      user.id,
      parsed.data.selectedSquadId,
      parsed.data.rationale,
      c.env.EDITION_SLUG || '2026'
    );

    return c.json({ success: true, vote });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

