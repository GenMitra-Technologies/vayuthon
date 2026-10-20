import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';

export const volunteerRouter = new Hono<{ Bindings: Record<string, string> }>();

// Volunteer endpoints accessible by volunteer and admin roles
volunteerRouter.use('*', requireAuth(['volunteer', 'admin']));

/**
 * List all participants across all squads for check-in desk
 * GET /api/volunteer/roster
 */
volunteerRouter.get('/roster', async (c) => {
  const db = new DatabaseService(c.env);

  try {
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

/**
 * Update check-in status for a participant
 * POST /api/volunteer/checkin
 */
volunteerRouter.post('/checkin', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  if (!body.participantId || typeof body.checkedIn !== 'boolean') {
    return c.json(
      {
        success: false,
        error: 'Missing required fields: participantId (string) and checkedIn (boolean)',
      },
      400
    );
  }

  const db = new DatabaseService(c.env);

  try {
    const updated = await db.updateParticipantCheckIn(body.participantId, body.checkedIn);
    if (!updated) {
      return c.json({ success: false, error: 'Participant not found' }, 404);
    }

    return c.json({
      success: true,
      message: body.checkedIn ? 'Participant marked as checked in' : 'Check-in undone',
      participant: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        checkedInAt: updated.checked_in_at,
      },
    });
  } catch (err: any) {
    console.error('[VolunteerRoute] Error updating check-in:', err.message);
    return c.json({ success: false, error: err.message }, 500);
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
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
    return c.json({ success: false, error: 'Invalid check-in pass.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const participant = await db.checkInWithToken(token);
    if (!participant) return c.json({ success: false, error: 'Check-in pass not found.' }, 404);
    return c.json({
      success: true,
      participant: {
        id: participant.id,
        name: participant.name,
        email: participant.email,
        checkedInAt: participant.checked_in_at,
        teamName: (participant.teams as any)?.team_name || null,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});
