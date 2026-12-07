import { buildCollegeCircularKit } from '../services/college-circular.ts';
import { requireAuth } from '../middleware/auth.ts';
import { publicCollege } from '../services/public-data.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { SpocCollegeNotAssignedError } from '../services/database/colleges.ts';
import { CollegeInputSchema, PartnerOnboardInputSchema } from '../types/index.ts';

export const collegesRouter = new Hono<{ Bindings: Record<string, string> }>();

/**
 * GET /api/colleges/partner-wall
 * Public alphabetical list of approved partner colleges with logos (zero scores/ranks)
 */
collegesRouter.get('/partner-wall', async (c) => {
  try {
    const db = new DatabaseService(c.env);
    const colleges = await db.getPartnerWallColleges();
    return c.json({ success: true, colleges });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to fetch partner wall' }, 500);
  }
});

/**
 * POST /api/colleges/partner-onboard
 * Public partner onboarding application
 */
collegesRouter.post('/partner-onboard', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = PartnerOnboardInputSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.flatten(),
      },
      400
    );
  }

  try {
    const db = new DatabaseService(c.env);
    const college = await db.onboardPartnerCollege(parseResult.data);
    return c.json(
      {
        success: true,
        message: 'Application submitted for review. Organizers will share access after approval.',
        submittedForReview: true,
        college: publicCollege(college),
        circularKit: buildCollegeCircularKit({
          name: college.name,
          coordinatorName: parseResult.data.coordinatorName,
          coordinatorEmail: parseResult.data.coordinatorEmail,
          principalName: parseResult.data.principalName,
          principalDesignation: parseResult.data.principalDesignation,
        }),
      },
      201
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to submit partner application' }, 500);
  }
});

/**
 * GET /api/colleges/portal/:token
 * Private coordinator dashboard endpoint (zero peer comparison, strictly isolated)
 */
collegesRouter.get('/portal', requireAuth(), async (c) => {
  c.header('Cache-Control', 'no-store');
  const email = c.get('user').email;

  try {
    const db = new DatabaseService(c.env);
    const dashboard = await db.getCollegePrivateDashboard(email);
    return c.json({ success: true, ...dashboard });
  } catch (err) {
    if (err instanceof SpocCollegeNotAssignedError) return c.json({ success: false, error: err.message }, 403);
    return c.json({ success: false, error: 'The SPOC dashboard is temporarily unavailable. Please try again.' }, 503);
  }
});

/**
 * PATCH /api/colleges/portal/:token/status
 * Coordinator updates their institutional progress flags (circular issued, milestone target)
 */
collegesRouter.patch('/portal/status', requireAuth(), async (c) => {
  c.header('Cache-Control', 'no-store');
  const email = c.get('user').email;

  try {
    const body = (await c.req.json().catch(() => ({}))) as any;
    const db = new DatabaseService(c.env);
    const dashboard = await db.getCollegePrivateDashboard(email);
    const collegeId = dashboard.college.id;

    const updates: any = {};
    if (typeof body.circularIssued === 'boolean') updates.circularIssued = body.circularIssued;
    if (typeof body.kitSent === 'boolean') updates.kitSent = body.kitSent;
    if (typeof body.milestoneTarget === 'number' && body.milestoneTarget > 0) updates.milestoneTarget = body.milestoneTarget;

    const updated = await db.updateCollege(collegeId, updates);
    return c.json({ success: true, college: publicCollege(updated) });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to update SPOC status' }, 500);
  }
});

/**
 * GET /api/colleges & GET /api/colleges/search
 * Typeahead search for registration form & partner onboarding (approved colleges)
 */
const handleCollegeSearch = async (c: any) => {
  const q = c.req.query('q') || '';
  const limitParam = parseInt(c.req.query('limit') || '200', 10);
  const limit = Math.min(Math.max(1, isNaN(limitParam) ? 200 : limitParam), 500);
  try {
    const db = new DatabaseService(c.env);
    const colleges = await db.getColleges(q, 'approved', true, limit);
    return c.json({
      success: true,
      colleges: colleges.map((col: any) => ({
        id: col.id,
        name: col.name,
        city: col.city,
        state: col.state,
        logoUrl: col.logo_consent ? col.logo_url : null,
        aliases: col.aliases || [],
        sizeCategory: col.size_category,
        partnerStatus: col.partner_status || 'interested',
        isPartner: col.partner_status === 'partner',
      })),
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to search colleges' }, 500);
  }
};

collegesRouter.get('/search', handleCollegeSearch);
collegesRouter.get('/', handleCollegeSearch);

/**
 * POST /api/colleges
 * "My college isn't listed" - creates a pending college record
 */
collegesRouter.post('/', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = CollegeInputSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.flatten(),
      },
      400
    );
  }

  try {
    const db = new DatabaseService(c.env);
    // Unlisted colleges added by registrants default to 'pending'
    const created = await db.createCollege({
      ...parseResult.data,
      status: 'pending',
    });

    return c.json(
      {
        success: true,
        message: 'College submitted for administrative review and approval.',
        college: publicCollege(created),
      },
      201
    );
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Failed to submit college' }, 500);
  }
});
