import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import {
  AutoAssignJudgesSchema,
  CertifyDeliberationSchema,
  GenerateCredentialsSchema,
  InitDeliberationSchema,
  LockPodiumSchema,
  UpdateJudgeExpertiseSchema,
  UpdateSquadDomainsSchema,
} from '../types/index.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminJudgingRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * GET /api/admin/judges/expertise
 * List all judges with their assigned expertise domains
 */
adminJudgingRouter.get('/judges/expertise', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const judges = await db.listJudgesWithExpertise(editionSlug);
    return c.json({ success: true, total: judges.length, judges });
  } catch (err: any) {
    console.error('[AdminRoute] Error listing judges expertise:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PUT /api/admin/judges/:id/expertise
 * Assign or update expertise domains for a judge
 */
const handleUpdateJudgeExpertise = async (c: any) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const judgeId = c.req.param('id') || body?.judgeId;
  if (!judgeId) {
    return c.json({ success: false, error: 'judgeId parameter is required' }, 400);
  }

  const parseResult = UpdateJudgeExpertiseSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.issues }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateJudgeExpertise(judgeId, parseResult.data.domains);
    return c.json({ success: true, message: 'Judge expertise domains updated.', judge: updated });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating judge expertise:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
};

adminJudgingRouter.put('/judges/:id/expertise', handleUpdateJudgeExpertise);
adminJudgingRouter.put('/judges/expertise', handleUpdateJudgeExpertise);

/**
 * PUT /api/admin/teams/:id/domains
 * Update squad domain tags and table number
 */
adminJudgingRouter.put('/teams/:id/domains', async (c) => {
  const teamId = c.req.param('id');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = UpdateSquadDomainsSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.issues }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const updated = await db.updateSquadDomains(teamId, parseResult.data);
    return c.json({ success: true, message: 'Squad domain tags and table updated.', team: updated });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating squad domains:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/judging/auto-assign
 * Run the deterministic domain-matched judge assignment engine
 */
adminJudgingRouter.post('/judging/auto-assign', async (c) => {
  const user = c.get('user');
  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const parseResult = AutoAssignJudgesSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.issues }, 400);
  }

  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const result = await db.autoAssignDomainJudges(editionSlug, parseResult.data, user.id);
    return c.json({
      ...result,
      success: true,
      message: `Assigned ${result.newAssignmentsCount} judge evaluation slots across squads.`,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Auto-assign error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/judging/matrix
 * Retrieve complete judging assignment matrix with expertise matching and evaluation status
 */
adminJudgingRouter.get('/judging/matrix', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const matrixData = await db.getJudgingMatrix(editionSlug);
    return c.json({ success: true, ...matrixData });
  } catch (err: any) {
    console.error('[AdminRoute] Matrix error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/scoring/leaderboard
 * Computes unified global leaderboard across all rooms and venues with calibration and tie-breaks
 */
adminJudgingRouter.get('/scoring/leaderboard', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const result = await db.getGlobalLeaderboard(editionSlug);
    return c.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[AdminRoute] Leaderboard error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/scoring/top3
 * Global Top 5 preview, podium prizes mapping, and readiness checks
 */
adminJudgingRouter.get('/scoring/top3', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const result = await db.getGlobalTop3(editionSlug);
    return c.json({ success: true, ...result });
  } catch (err: any) {
    console.error('[AdminRoute] Top3 review error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/scoring/lock-podium
 * Atomically locks the official Top 3 prize winners
 */
adminJudgingRouter.post('/scoring/lock-podium', async (c) => {
  const user = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = LockPodiumSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.issues }, 400);
  }

  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const lock = await db.lockPodiumWinners(user.id, editionSlug, parseResult.data);
    return c.json({
      success: true,
      message: 'Official event podium locked atomically. Results ready for publication.',
      podiumLock: lock,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Lock podium error:', err.message);
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/event/publish-results
 * Formally marks results published in event lifecycle
 */
adminJudgingRouter.post('/event/publish-results', async (c) => {
  const user = c.get('user');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const res = await db.publishOfficialResults(user.id, editionSlug);
    return c.json({
      ...res,
      success: true,
      message: 'Official event results published to public and participant leaderboards.',
    });
  } catch (err: any) {
    console.error('[AdminRoute] Publish results error:', err.message);
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/event/release-feedback
 * Authorizes constructive feedback release to squads once event has formally concluded
 */
adminJudgingRouter.post('/event/release-feedback', async (c) => {
  const user = c.get('user');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const res = await db.releaseJudgeFeedback(user.id, editionSlug);
    return c.json({
      ...res,
      success: true,
      message: 'Judge constructive feedback released to participating squads.',
    });
  } catch (err: any) {
    console.error('[AdminRoute] Release feedback error:', err.message);
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/credentials/generate
 * Generates verifiable digital credentials for participants and winners
 */
adminJudgingRouter.post('/credentials/generate', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json().catch(() => ({}));
    const parsed = GenerateCredentialsSchema.safeParse(body);
    const overwrite = parsed.success ? parsed.data.overwrite : false;

    const result = await db.generateVerifiableCredentials(editionSlug, overwrite);
    return c.json({
      ...result,
      message: `Issued ${result.issuedCount} certificates: ${result.winnerCount || 0} winner and ${result.participantCount || 0} participation.`,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/deliberation/init
 * Initializes Grand Finale Jury Deliberation session
 */
adminJudgingRouter.post('/deliberation/init', async (c) => {
  const user = c.get('user');
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = InitDeliberationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const session = await db.initJuryDeliberation(
      editionSlug,
      parsed.data.topSquadIds,
      parsed.data.title,
      user.id,
      parsed.data.reason
    );

    return c.json({ success: true, session });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/admin/deliberation/current
 * Active Grand Finale jury deliberation session
 */
adminJudgingRouter.get('/deliberation/current', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const session = await db.getCurrentJuryDeliberation(editionSlug);
    return c.json({ success: true, session });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/deliberation/certify
 * Certifies Grand Finale deliberation podium
 */
adminJudgingRouter.post('/deliberation/certify', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    const body = await c.req.json();
    const parsed = CertifyDeliberationSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const result = await db.certifyJuryDeliberation(
      parsed.data.deliberationId,
      parsed.data.podium,
      user.id,
      parsed.data.decisionReason,
      c.env.EDITION_SLUG || '2026'
    );

    const session = await db.getCurrentJuryDeliberation(c.env.EDITION_SLUG || '2026');
    return c.json({ ...result, success: true, session, message: 'Deliberation certified and winners locked. Publish results when ready to announce them.' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/admin/submissions
 * Private workspace listing every confirmed squad and its current submission.
 */
adminJudgingRouter.get('/submissions', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const [squads, config] = await Promise.all([
      db.listAdminSubmissions(editionSlug),
      db.getEventConfig(editionSlug),
    ]);
    const submittedCount = squads.filter((squad: any) => Boolean(squad.submission)).length;
    return c.json({
      success: true,
      squads,
      summary: { totalSquads: squads.length, submittedCount, missingCount: squads.length - submittedCount },
      submissionStartAt: config.submission_open_at || null,
      submissionDeadline: config.submission_deadline || null,
      documentationSubmissionStartAt: config.documentation_submission_open_at || null,
      documentationSubmissionDeadline: config.documentation_submission_deadline || null,
      documentationSummary: {
        submittedCount: squads.filter((squad: any) => Boolean(squad.documentationSubmission)).length,
        missingCount: squads.filter((squad: any) => !squad.documentationSubmission).length,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load squad submissions.' }, 500);
  }
});
