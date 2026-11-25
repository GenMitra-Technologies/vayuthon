import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { CreateStageSchema, UpdateStageSchema } from '../types/index.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminPresentationRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * GET /api/admin/presentation
 * Returns comprehensive presentation control overview
 */
adminPresentationRouter.get('/presentation', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const overview = await db.getAdminPresentationOverview(editionSlug);
    return c.json({ success: true, ...overview });
  } catch (err: any) {
    console.error('[AdminRoute] Error fetching presentation overview:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/presentation/set-presenting
 * Sets or clears the active presenting squad
 */
adminPresentationRouter.post('/presentation/set-presenting', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const body = await c.req.json().catch(() => ({}));
  const rawTeamId = body.teamId ?? body.presentingTeamId;
  const teamId = rawTeamId ? String(rawTeamId) : null;

  try {
    const updated = await db.updateConfig(editionSlug, { presenting_team_id: teamId });
    return c.json({
      success: true,
      message: teamId ? 'Squad set as active presenter.' : 'Presentation concluded.',
      presentingTeamId: teamId,
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error setting presenting squad:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/admin/presentation/config
 * Updates presentation configuration (enabled toggle, scale min/max, criteria, feedback)
 */
adminPresentationRouter.patch('/presentation/config', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const body = await c.req.json().catch(() => ({}));

  const updates: Record<string, unknown> = {};
  if ('enabled' in body) {
    updates.presentation_ranking_enabled = Boolean(body.enabled);
  }
  if ('published' in body) {
    updates.presentation_rankings_published = Boolean(body.published);
  }
  if ('presentingTeamId' in body) {
    updates.presenting_team_id = body.presentingTeamId ? String(body.presentingTeamId) : null;
  }
  if ('config' in body && body.config && typeof body.config === 'object') {
    updates.presentation_ranking_config = body.config;
  }

  try {
    const updated = await db.updateConfig(editionSlug, updates);
    return c.json({
      success: true,
      message: 'Presentation ranking configuration updated.',
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating presentation config:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/presentation/publish
 * Publishes or unpublishes final presentation peer scores
 */
adminPresentationRouter.post('/presentation/publish', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  const body = await c.req.json().catch(() => ({}));
  const published = body.published !== undefined ? Boolean(body.published) : true;

  try {
    const updated = await db.updateConfig(editionSlug, { presentation_rankings_published: published });
    return c.json({
      success: true,
      message: published ? 'Presentation rankings published successfully.' : 'Presentation rankings embargoed.',
      published,
      config: updated,
    });
  } catch (err: any) {
    console.error('[AdminRoute] Error publishing presentation rankings:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/presentation/leaderboard
 * Returns complete presentation results
 */
adminPresentationRouter.get('/presentation/leaderboard', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);

  try {
    const cfg = await db.getEventConfig(editionSlug);
    const wasPublished = Boolean(cfg.presentation_rankings_published);
    if (!wasPublished) {
      cfg.presentation_rankings_published = true;
    }
    const res = await db.getPublishedPresentationResults(editionSlug);
    if (!wasPublished) {
      cfg.presentation_rankings_published = false;
    }
    return c.json({ success: true, published: wasPublished, results: res.results });
  } catch (err: any) {
    console.error('[AdminRoute] Error fetching admin leaderboard:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

// ============================================================================
// MULTI-STAGE & STAGE JURY ENDPOINTS
// ============================================================================

/**
 * GET /api/admin/stages
 * Lists all presentation stages, venues, assigned judges, and currently active presenter
 */
adminPresentationRouter.get('/stages', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const stages = await db.listPresentationStages(editionSlug);
    return c.json({ success: true, stages });
  } catch (err: any) {
    console.error('[AdminRoute] Error listing presentation stages:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/stages
 * Creates a new physical or virtual stage/venue
 */
adminPresentationRouter.post('/stages', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }

  const parseResult = CreateStageSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  try {
    const stage = await db.createPresentationStage(editionSlug, parseResult.data);
    return c.json({ success: true, stage }, 201);
  } catch (err: any) {
    console.error('[AdminRoute] Error creating stage:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/admin/stages/:id
 * Updates stage details, active team presenter, status, or assigned jury panel
 */
adminPresentationRouter.patch('/stages/:id', async (c) => {
  const stageId = c.req.param('id');
  const db = new DatabaseService(c.env);
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }

  const parseResult = UpdateStageSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ success: false, error: 'Validation failed', details: parseResult.error.errors }, 400);
  }

  try {
    const updated = await db.updatePresentationStage(stageId, parseResult.data);
    return c.json({ success: true, stage: updated });
  } catch (err: any) {
    console.error('[AdminRoute] Error updating stage:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * DELETE /api/admin/stages/:id
 * Deletes a presentation stage
 */
adminPresentationRouter.delete('/stages/:id', async (c) => {
  const stageId = c.req.param('id');
  const db = new DatabaseService(c.env);
  try {
    const deleted = await db.deletePresentationStage(stageId);
    return c.json({ success: deleted });
  } catch (err: any) {
    console.error('[AdminRoute] Error deleting stage:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/admin/presentation/master-scoresheet
 * Compiles raw score metrics (Jury 100-pt rubric + Peer 1-10 ballots) across all stages and teams
 */
adminPresentationRouter.get('/presentation/master-scoresheet', async (c) => {
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const db = new DatabaseService(c.env);
  try {
    const masterData = await db.getMasterPresentationScoreSheet(editionSlug);
    return c.json({ success: true, ...masterData });
  } catch (err: any) {
    console.error('[AdminRoute] Error compiling master score sheet:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});
