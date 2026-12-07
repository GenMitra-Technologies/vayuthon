import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { CollegeInputSchema, MergeCollegesSchema, UpdateCollegeSchema } from '../types/index.ts';
import { invalidateLeaderboardCache } from './leaderboard.ts';

// Mounted after the admin router's shared authorization middleware.
export const adminCollegesRouter = new Hono<{ Bindings: Record<string, string> }>();

// ============================================================================
// Admin College vs College Leaderboard & Verification Endpoints
// ============================================================================

/**
 * GET /api/admin/colleges
 * List all colleges (approved + pending) with search
 */
adminCollegesRouter.get('/colleges', async (c) => {
  const query = c.req.query('q') || '';
  const status = (c.req.query('status') as any) || 'all';
  try {
    const db = new DatabaseService(c.env);
    const rawColleges = await db.getColleges(query, status);
    const colleges = (rawColleges || []).map((col: any) => ({
      ...col,
      partnerStatus: col.partner_status || col.partnerStatus || 'interested',
      principalName: col.principal_name || col.principalName || '',
      principalDesignation: col.principal_designation || col.principalDesignation || 'Principal',
      coordinatorName: col.coordinator_name || col.coordinatorName || '',
      coordinatorEmail: col.coordinator_email || col.coordinatorEmail || '',
      coordinatorPhone: col.coordinator_phone || col.coordinatorPhone || '',
      studentStrength: col.student_strength ?? col.studentStrength ?? null,
      sizeCategory: col.size_category || col.sizeCategory || 'small',
      circularIssued: Boolean(col.circular_issued ?? col.circularIssued),
      kitSent: Boolean(col.kit_sent ?? col.kitSent),
      logoConsent: Boolean(col.logo_consent ?? col.logoConsent),
      logoUrl: col.logo_url || col.logoUrl || '',
    }));
    return c.json({ success: true, colleges });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/admin/colleges
 * Create a new college record
 */
adminCollegesRouter.post('/colleges', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = CollegeInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const college = await db.createCollege(parsed.data, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, college }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * PATCH /api/admin/colleges/:id
 * Update college metadata, approve pending college, or update student strength
 */
adminCollegesRouter.patch('/colleges/:id', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = UpdateCollegeSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const college = await db.updateCollege(id, parsed.data, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, college });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * DELETE /api/admin/colleges/:id
 * Delete a college and unlink participants
 */
adminCollegesRouter.delete('/colleges/:id', async (c) => {
  const id = c.req.param('id');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const db = new DatabaseService(c.env);
    await db.deleteCollege(id, actorId);
    invalidateLeaderboardCache();
    return c.json({ success: true, message: 'College removed successfully' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/colleges/merge
 * Consolidate duplicate colleges: repoint registrations, merge aliases, remove source
 */
adminCollegesRouter.post('/colleges/merge', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const parsed = MergeCollegesSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
    }
    const db = new DatabaseService(c.env);
    const res = await db.mergeColleges(
      parsed.data.sourceCollegeId,
      parsed.data.targetCollegeId,
      parsed.data.reason,
      actorId
    );
    invalidateLeaderboardCache();
    return c.json({ ...res, message: 'Colleges merged and registrations repointed successfully!' });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/colleges/import
 * Bulk import colleges from CSV
 */
adminCollegesRouter.post('/colleges/import', async (c) => {
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    if (!body.csvText || typeof body.csvText !== 'string') {
      return c.json({ success: false, error: "Missing 'csvText' string field in request body" }, 400);
    }
    const db = new DatabaseService(c.env);
    const result = await db.importCollegesCSV(body.csvText, actorId);
    invalidateLeaderboardCache();
    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * POST /api/admin/colleges/backfill
 * Backfill existing registrations with college text to colleges table
 */
adminCollegesRouter.post('/colleges/backfill', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const res = await db.backfillParticipantColleges();
    invalidateLeaderboardCache();
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegesRouter.get('/college-contact-requests', async c => {
  c.header('Cache-Control', 'no-store');
  return c.json({ success: true, requests: await new DatabaseService(c.env).listCollegeContactRequests() });
});
adminCollegesRouter.patch('/college-contact-requests/:id', async c => {
  const body = await c.req.json().catch(() => null);
  if (!body || !['approved','rejected'].includes(body.status)) return c.json({ error: 'Invalid review status' }, 400);
  const request = await new DatabaseService(c.env).reviewCollegeContactRequest(c.req.param('id'), body.status, c.get('user').id);
  invalidateLeaderboardCache();
  return c.json({ success: true, request });
});

/**
 * GET /api/admin/leaderboard/pipeline
 * Partner College Onboarding Pipeline
 */
adminCollegesRouter.get('/leaderboard/pipeline', async (c) => {
  const statusFilter = c.req.query('partner_status');
  try {
    const db = new DatabaseService(c.env);
    const colleges = (await db.getColleges('', 'all')) as any[];
    let filtered = colleges;
    if (statusFilter && statusFilter !== 'all') {
      filtered = filtered.filter((c) => (c.partner_status || 'interested') === statusFilter);
    }
    return c.json({
      success: true,
      colleges: filtered.map((c) => ({
        id: c.id,
        name: c.name,
        city: c.city,
        state: c.state,
        partnerStatus: c.partner_status || 'interested',
        principalName: c.principal_name,
        principalDesignation: c.principal_designation,
        coordinatorName: c.coordinator_name,
        coordinatorEmail: c.coordinator_email,
        coordinatorPhone: c.coordinator_phone,
        logoConsent: Boolean(c.logo_consent),
        logoUrl: c.logo_url,
        milestoneTarget: c.milestone_target || 50,
        circularIssued: Boolean(c.circular_issued),
        kitSent: Boolean(c.kit_sent),

      })),
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Credibility Content Management
 */
adminCollegesRouter.get('/credibility', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const content = await db.getCredibilityContent(true);
    return c.json({ success: true, credibility: content });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

adminCollegesRouter.put('/credibility/:key', async (c) => {
  const key = c.req.param('key');
  const actor = c.get('user' as any);
  const actorId = actor?.id;
  try {
    const body = await c.req.json();
    const db = new DatabaseService(c.env);
    const res = await db.updateCredibilityContent(key, body, actorId);
    return c.json(res);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});
