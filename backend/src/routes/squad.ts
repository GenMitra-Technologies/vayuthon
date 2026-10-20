import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import { SubmitProjectInputSchema } from '../types/index.ts';

export const squadRouter = new Hono<{ Bindings: Record<string, string> }>();

// All squad endpoints require authentication (restricted to builders and admin)
squadRouter.use('*', requireAuth(['captain', 'participant']));

/**
 * Fetch current user's team details, roster, payment and submission
 * GET /api/squad/my-team
 */
squadRouter.get('/my-team', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  const team = await db.getTeamForUser(user.id, user.email);
  if (!team) {
    return c.json(
      {
        success: false,
        error: 'No squad registration found for your account. You can register your team from the home page.',
      },
      404
    );
  }

  return c.json({
    success: true,
    team: {
      id: team.id,
      teamName: team.team_name,
      problemStatementTitle: team.problem_statement_title,
      solutionMedium: team.solution_medium,
      captain: {
        name: team.captain_name,
        email: team.captain_email,
        phone: team.captain_phone,
        isMe: team.captain_email === user.email || team.captain_user_id === user.id,
      },
      status: team.status,
      hardwareDetails: team.hardware_details,
      safetyClearanceRequired: team.safety_clearance_required,
      safetyCleared: team.safety_cleared,
      participants: team.participants?.map((p: any) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        phone: p.phone,
        college: p.college,
        degree: p.degree,
        graduationYear: p.graduation_year,
        isCaptain: p.is_captain,
        checkedInAt: p.checked_in_at,
      })),
      payment: team.payments?.[0]
        ? {
          orderId: team.payments[0].order_id,
          provider: team.payments[0].provider,
          amount: team.payments[0].amount,
          status: team.payments[0].status,
          receipt: team.payments[0].receipt,
          verifiedAt: team.payments[0].verified_at,
        }
        : null,
      submission: team.submissions?.[0] || null,
      createdAt: team.created_at,
    },
  });
});

/**
 * Submit or update project deliverables
 * POST /api/squad/submit-project
 */
squadRouter.post('/submit-project', requireAuth(['captain', 'admin', 'participant']), async (c) => {
  const user = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = SubmitProjectInputSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.errors.map((e) => ({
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

  // Verify ownership of the team
  const team = await db.getTeamForUser(user.id, user.email);
  if (!team || (team.id !== input.teamId && user.role !== 'admin')) {
    return c.json(
      {
        success: false,
        error: 'Forbidden: You can only submit deliverables for your own squad.',
      },
      403
    );
  }

  try {
    const submission = await db.submitProject(team.id, editionSlug, input);
    return c.json({
      success: true,
      message: 'Project deliverables submitted successfully!',
      submission,
    });
  } catch (err: any) {
    console.error('[SquadRoute] Submission error:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});
