import { CertificateBatchError } from '../services/database/credentials.ts';
import { Hono } from 'hono';
import { z } from 'zod';
import { DatabaseService } from '../services/supabase.ts';
import {
  AutoAssignJudgesSchema,
  CertifyDeliberationSchema,
  InitDeliberationSchema,
  LockPodiumSchema,
  UpdateJudgeExpertiseSchema,
  UpdateSquadDomainsSchema,
} from '../types/index.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminJudgingRouter = new Hono<{ Bindings: Record<string, string> }>();

function reportErrorCode(error: unknown) {
  return error instanceof Error && 'code' in error ? error.code : undefined;
}

function reportSchemaUnavailable(error: unknown) {
  return ['PGRST202', '42883', '42P01', '42703'].some(code => code === reportErrorCode(error));
}

const reportCommand = z.object({
  action: z.enum(['generate', 'detail', 'save', 'approve', 'publish', 'publish_batch', 'reopen', 'correct', 'notify']),
  teamId: z.string().uuid().optional(),
  revision: z.number().int().nonnegative().optional(),
  notes: z.object({
    strengths: z.string().trim().max(700),
    improvements: z.string().trim().max(700),
    nextSteps: z.string().trim().max(700),
  }).optional(),
  reason: z.string().trim().min(5).max(500).optional(),
  batch: z.array(z.object({ teamId: z.string().uuid(), revision: z.number().int().nonnegative() })).min(1).optional(),
}).refine(data => data.action === 'generate' || (data.action === 'publish_batch' ? Boolean(data.batch) : Boolean(data.teamId)));

adminJudgingRouter.get('/project-reports', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  try {
    const result = await new DatabaseService(c.env).projectReportOperation({
      p_edition: c.env.EDITION_SLUG || '2026',
      p_action: 'list',
      p_actor: c.get('user').id,
    });
    return c.json(result);
  } catch (error) {
    if (reportSchemaUnavailable(error)) {
      return c.json({ error: 'The connected database is missing the project report schema. Verify that the project reports migration is applied.' }, 503);
    }
    console.error('[ProjectReports] List failed:', error);
    return c.json({ error: 'Could not load project reports.' }, 500);
  }
});

adminJudgingRouter.post('/project-reports', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const command = reportCommand.safeParse(await c.req.json().catch(() => null));
  if (!command.success) return c.json({ error: 'Invalid report request.' }, 400);
  const { action, teamId, revision, notes, reason, batch } = command.data;
  if (['save', 'correct'].includes(action) && !notes) {
    return c.json({ error: 'Report feedback is required.' }, 400);
  }
  try {
    const result = await new DatabaseService(c.env).projectReportOperation({
      p_edition: c.env.EDITION_SLUG || '2026',
      p_action: action,
      p_actor: c.get('user').id,
      p_team: teamId,
      p_revision: revision,
      p_notes: notes,
      p_reason: reason,
      p_batch: batch,
    });
    return c.json(result);
  } catch (error) {
    if (reportSchemaUnavailable(error)) {
      return c.json({ error: 'The connected database is missing the project report schema. Verify that the project reports migration is applied.' }, 503);
    }
    if (error instanceof Error && reportErrorCode(error) === 'P0001') {
      return c.json({ error: error.message }, 409);
    }
    console.error('[ProjectReports] Command failed:', action, error);
    return c.json({ error: 'Could not update the report. Check the Worker logs for the database error.' }, 500);
  }
});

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

const certificateScope = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('participant') }).strict(),
  z.object({ kind: z.literal('winner') }).strict(),
  z.object({ kind: z.literal('special_award'), teamId: z.string().uuid(), prizeId: z.string().uuid() }).strict(),
]);
const certificateBatchRequest = z.object({
  scope: certificateScope,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  selected: z.array(z.string().min(1).max(120)).min(1).max(2000).optional(),
}).strict();

adminJudgingRouter.get('/credentials/options', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  try {
    const options = await new DatabaseService(c.env).getCertificateOptions(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, ...options });
  } catch (error) {
    if (error instanceof CertificateBatchError) {
      return c.json({ success: true, teams: [], awards: [], unavailableReason: error.message });
    }
    return c.json({ success: false, error: 'Could not load certificate options.' }, 503);
  }
});

adminJudgingRouter.post('/credentials/preview', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const scope = certificateScope.safeParse(await c.req.json().catch(() => null));
  if (!scope.success) return c.json({ success: false, error: 'Select a valid certificate type and award.' }, 400);
  try {
    const batch = await new DatabaseService(c.env).previewCertificates(c.env.EDITION_SLUG || '2026', scope.data);
    return c.json({ success: true, ...batch });
  } catch (error) {
    if (error instanceof CertificateBatchError) return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: 'Could not verify certificate eligibility. Retry the preview.' }, 503);
  }
});

adminJudgingRouter.post('/credentials/generate', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('user');
  if (actor.impersonation) return c.json({ success: false, error: 'Use your administrator account to issue certificates.' }, 403);
  const input = certificateBatchRequest.safeParse(await c.req.json().catch(() => null));
  if (!input.success) return c.json({ success: false, error: 'Preview the certificate batch before issuing.' }, 400);
  try {
    const result = await new DatabaseService(c.env).generateVerifiableCredentials(
      c.env.EDITION_SLUG || '2026', input.data.scope, input.data.digest, input.data.selected, actor.id);
    return c.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof CertificateBatchError) return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: 'Could not confirm issuance. Preview again before retrying.' }, 503);
  }
});

adminJudgingRouter.patch('/credentials/:id', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('user');
  if (actor.impersonation) return c.json({ success: false, error: 'Use your administrator account to edit certificates.' }, 403);
  const id = z.string().min(1).max(120).safeParse(c.req.param('id'));
  const input = z.discriminatedUnion('action', [
    z.object({ action: z.literal('correct'), value: z.string().trim().min(2).max(120) }).strict(),
    z.object({ action: z.literal('revoke'), value: z.string().trim().min(8).max(500) }).strict(),
  ]).safeParse(await c.req.json().catch(() => null));
  if (!id.success || !input.success) return c.json({ success: false, error: 'Enter a valid corrected name or revocation reason.' }, 400);
  try {
    await new DatabaseService(c.env).updateCertificate(c.env.EDITION_SLUG || '2026', id.data, input.data.action, input.data.value, actor.id);
    return c.json({ success: true });
  } catch (error) {
    if (error instanceof CertificateBatchError) return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: 'Could not confirm the certificate change. Reload before retrying.' }, 503);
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
      eventStatus: config.status,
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
