import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import { UpdateMentorTicketSchema } from '../types/index.ts';

export const mentorRouter = new Hono<{ Bindings: Record<string, string> }>();

// Mentor endpoints accessible by mentor, coordinator, and admin roles
mentorRouter.use('*', requireAuth(['mentor', 'coordinator', 'admin', 'super_admin'], { allowStaffGrants: true }));

/**
 * List all squads with problem statement and deliverables for mentor guidance
 * GET /api/mentor/teams
 */
mentorRouter.get('/teams', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    if (c.req.query('summary') === 'true') {
      const teamIds = await db.listAssignedTeamIds(user.id, 'mentor');
      return c.json({ success: true, totalTeams: teamIds.length, teams: [] });
    }
    const teams = await db.listTeamsForMentor(user.id);
    return c.json({
      success: true,
      totalTeams: teams.length,
      teams: teams.map((t: any) => ({
        id: t.id,
        teamName: t.team_name,
        problemStatement: t.problem_statement_title,
        medium: t.solution_medium,
        status: t.status,
        hardwareDetails: t.hardware_details,
        captainName: t.captain_name,
        captainEmail: t.captain_email,
        participantCount: t.participants?.length || 0,
        participants: t.participants?.map((p: any) => ({
          name: p.name,
          email: p.email,
          college: p.college,
          isCaptain: p.is_captain,
        })) || [],
        submission: (Array.isArray(t.submissions) ? t.submissions[0] : t.submissions) || null,
      })),
    });
  } catch (err: any) {
    console.error('[MentorRoute] Error listing teams:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/mentor/tickets
 * Live ticket dispatch queue for mentors
 */
mentorRouter.get('/tickets', async (c) => {
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const tickets = await db.getMentorTickets(editionSlug);
    return c.json({ success: true, tickets });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/mentor/tickets/:id/claim
 * Mentor claims a ticket
 */
mentorRouter.patch('/tickets/:id/claim', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const ticketId = c.req.param('id');

  try {
    const ticket = await db.claimMentorTicket(ticketId, user.id);
    return c.json({ success: true, ticket });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

mentorRouter.patch('/tickets/:id/release', async (c) => {
  const db = new DatabaseService(c.env);
  try {
    const ticket = await db.releaseMentorTicket(c.req.param('id'), c.get('user').id, c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, ticket });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 409);
  }
});

/**
 * PATCH /api/mentor/tickets/:id/resolve
 * Mentor resolves a ticket with optional notes
 */
mentorRouter.patch('/tickets/:id/resolve', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const ticketId = c.req.param('id');

  try {
    const body = await c.req.json().catch(() => null);
    const parsed = UpdateMentorTicketSchema.safeParse(body);
    if (!parsed.success) return c.json({ success: false, error: 'Invalid resolution payload.' }, 400);
    const notes = parsed.data.resolutionNotes;

    const ticket = await db.resolveMentorTicket(ticketId, user.id, notes);
    return c.json({ success: true, ticket });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

