import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import { RedeemItemSchema } from '../types/index.ts';

export const volunteerRouter = new Hono<{ Bindings: Record<string, string> }>();

// Volunteer and check-in endpoints accessible by volunteer, coordinator, onboarder and admin roles
volunteerRouter.use('*', requireAuth(['volunteer', 'coordinator', 'onboarder', 'admin', 'super_admin'], { allowStaffGrants: true }));

/**
 * List all participants across all squads for check-in desk
 * GET /api/volunteer/roster
 */
volunteerRouter.get('/roster', async (c) => {
  const db = new DatabaseService(c.env);

  try {
    if (c.req.query('summary') === 'true') {
      const summary = await db.getVolunteerCheckInSummary();
      return c.json({ success: true, ...summary, participants: [] });
    }
    const participants = await db.listParticipantsForVolunteer();
    const checkedInCount = participants.filter((p: any) => Boolean(p.checked_in_at)).length;

    return c.json({
      success: true,
      totalParticipants: participants.length,
      checkedInCount,
      pendingCount: participants.length - checkedInCount,
      participants: participants.map((p: any) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        phone: p.phone,
        college: p.college,
        degree: p.degree,
        graduationYear: p.graduation_year,
        isCaptain: p.is_captain,
        checkedInAt: p.checked_in_at,
        teamId: p.teams?.id || p.team_id,
        teamName: p.teams?.team_name || 'Unassigned',
        solutionMedium: p.teams?.solution_medium || 'hybrid',
        teamStatus: p.teams?.status || 'pending',
      })),
    });
  } catch (err: any) {
    console.error('[VolunteerRoute] Error listing roster:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

// Only the arrival tools are shared with volunteers, not Desk Consent or guardian approval.
volunteerRouter.use('/no-qr/*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (c.get('user').impersonation) return c.json({ success: false, error: 'Sign in directly to record arrivals.' }, 403);
  await next();
});

volunteerRouter.get('/no-qr/roster', async (c) => {
  try {
    const participants = await new DatabaseService(c.env).listNoQrRoster(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, participants });
  } catch {
    return c.json({ success: false, error: 'Could not load the check-in roster. Try again.' }, 500);
  }
});

volunteerRouter.post('/no-qr/:id', async (c) => {
  const id = c.req.param('id') || '';
  const body = await c.req.json().catch(() => null);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
    || body?.photoIdChecked !== true || !['adult', 'minor'].includes(body?.verifiedAge)) {
    return c.json({ success: false, error: 'Match the photo ID and verify age before check-in.' }, 400);
  }
  try {
    const result = await new DatabaseService(c.env).checkInAtDesk(id, c.env.EDITION_SLUG || '2026', body.verifiedAge);
    if (!result) return c.json({ success: false, error: 'Active participant not found for this edition.' }, 404);
    if (!result.eligible) return c.json({
      success: false, error: result.error || 'Squad is not confirmed. Send them to the onboarding payment desk.',
    }, 409);
    return c.json({ success: true, checkedInAt: result.participant.checked_in_at, confirmationStatus: result.participant.confirmation_status || 'pending' });
  } catch {
    return c.json({ success: false, error: 'Unable to confirm check-in. Retry before admitting.' }, 500);
  }
});

/**
 * Scan/paste a builder's opaque QR payload. The QR contains only a random
 * participant token; no PII is exposed to the scanner.
 */
volunteerRouter.post('/checkin-token', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
    return c.json({ success: false, error: 'Invalid check-in pass.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const classification = body.ageDecision;
    if (classification === 'minor' || classification === 'under13') {
      const participant = await db.classifyEntranceAge(token, classification, c.get('user').id);
      if (!participant) return c.json({ success: false, error: 'Check-in pass not found.' }, 404);
      return c.json({
        success: false,
        code: classification === 'under13' ? 'UNDER_13_NOT_ELIGIBLE' : 'PARENT_FORM_REQUIRED',
        error: classification === 'under13' ? 'Under 13 - not eligible.' : 'Do not admit - see Onboarder desk',
        participantId: participant.id,
      }, 409);
    }
    const checkIn = await db.checkInWithToken(token);
    if (!checkIn) return c.json({ success: false, error: 'Check-in pass not found.' }, 404);
    if (!checkIn.eligible) {
      return c.json({
        success: false,
        code: checkIn.error ? 'GUARDIAN_CONSENT_PENDING' : 'PAYMENT_PENDING',
        error: checkIn.error || 'Payment is pending. Please direct this squad to the onboarding payment desk.',
        participantId: checkIn.participant?.id,
      }, 409);
    }
    const participant = checkIn.participant;
    return c.json({
      success: true,
      participant: {
        id: participant.id,
        name: participant.name,
        email: participant.email,
        checkedInAt: participant.checked_in_at,
        confirmationStatus: participant.confirmation_status || 'pending',
        teamName: (participant.teams as any)?.team_name || null,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * Verify a visitor admission by its printed/public VAYU visitor ID. This is
 * deliberately separate from recording visitor admissions, which remains an
 * onboarder-only capability.
 */
volunteerRouter.post('/visitors/:publicId/verify', async (c) => {
  const publicId = c.req.param('publicId').trim().toUpperCase();
  if (!/^VAYU\d{2}-VS-\d+$/.test(publicId)) {
    return c.json({ success: false, error: 'Enter a valid VAYU visitor ID.' }, 400);
  }

  try {
    const result = await new DatabaseService(c.env).verifyVisitor(
      publicId,
      c.env.EDITION_SLUG || '2026',
      c.get('user').id,
    );
    if (!result) return c.json({ success: false, error: 'Visitor admission not found.' }, 404);
    return c.json({ success: true, alreadyVerified: result.alreadyVerified, visitor: result.visitor });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to verify this visitor.' }, 500);
  }
});

/**
 * Redeem meal or swag item using builder's QR/token
 * POST /api/volunteer/redeem
 */
volunteerRouter.post('/redeem', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const body = await c.req.json();
    const parsed = RedeemItemSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const result = await db.redeemItem(
      editionSlug,
      parsed.data.participantToken,
      parsed.data.itemType,
      user.id,
      parsed.data.notes
    );

    return c.json(result);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * Get live redemption stats for catering and logistics
 * GET /api/volunteer/redemptions/stats
 */
volunteerRouter.get('/redemptions/stats', async (c) => {
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const stats = await db.getRedemptionStats(editionSlug);
    return c.json({ success: true, stats });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

