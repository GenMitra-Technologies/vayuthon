import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import { SubmitProjectInputSchema } from '../types/index.ts';
import { RegisterTeamInputSchema } from '../types/index.ts';
import { PaymentService } from '../services/payment-service.ts';

export const squadRouter = new Hono<{ Bindings: Record<string, string> }>();

// All squad endpoints require authentication (restricted to builders and admin)
squadRouter.use('*', requireAuth(['captain', 'participant']));

const teamSelects = {
  overview: 'id, public_id, team_name, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_user_id, status, feedback_token, created_at',
  team: 'id, public_id, team_name, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_user_id, status, participants(id, name, email, phone, college, degree, graduation_year, is_captain, checked_in_at)',
  payment: 'id, public_id, team_name, status, payments(order_id, provider, amount, status, receipt, verified_at)',
  submission: 'id, public_id, team_name, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_user_id, status, submissions(*)',
} as const;

function teamPayload(team: any, user: { id: string; email: string }) {
  return {
    id: team.id,
    publicId: team.public_id,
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
    feedbackToken: team.feedback_token,
    participants: team.participants?.map((p: any) => ({ id: p.id, name: p.name, email: p.email, phone: p.phone, college: p.college, degree: p.degree, graduationYear: p.graduation_year, isCaptain: p.is_captain, checkedInAt: p.checked_in_at })),
    payment: team.payments?.[0] ? { orderId: team.payments[0].order_id, provider: team.payments[0].provider, amount: team.payments[0].amount, status: team.payments[0].status, receipt: team.payments[0].receipt, verifiedAt: team.payments[0].verified_at } : undefined,
    submission: team.submissions?.[0] || undefined,
  };
}

async function getWorkspaceTeam(c: any, scope: keyof typeof teamSelects) {
  const user = c.get('user');
  const team = await new DatabaseService(c.env).getTeamForUser(user.id, user.email, teamSelects[scope]);
  if (!team) return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
  return c.json({ success: true, team: teamPayload(team, user) });
}

squadRouter.get('/overview', (c) => getWorkspaceTeam(c, 'overview'));
squadRouter.get('/team', (c) => getWorkspaceTeam(c, 'team'));
squadRouter.get('/payment', (c) => getWorkspaceTeam(c, 'payment'));
squadRouter.get('/submission', (c) => getWorkspaceTeam(c, 'submission'));

/** Complete a desk-issued spot registration. Only the captain account created
 * by an onboarder can bypass the public registration window or select cash. */
squadRouter.post('/spot-register', async (c) => {
  const user = c.get('user');
  const parsed = RegisterTeamInputSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
  const input = parsed.data;
  const db = new DatabaseService(c.env);
  const profile = await db.getProfile(user.id);
  if (!profile?.spot_registration_authorized) return c.json({ success: false, error: 'This account has not been authorized for on-site registration.' }, 403);
  const config = await db.getEventConfig(input.editionSlug);
  if (!config.spot_registration_enabled) return c.json({ success: false, error: 'On-site registration is not currently enabled.' }, 403);
  if (input.participants.some((participant) => participant.isCaptain && participant.email !== user.email)) {
    return c.json({ success: false, error: 'The signed-in desk-issued captain must remain the squad captain.' }, 403);
  }
  if (input.participants.length < config.min_team_size || input.participants.length > config.max_team_size) {
    return c.json({ success: false, error: `Squad size must be between ${config.min_team_size} and ${config.max_team_size} members.` }, 400);
  }
  const fee = Number(config.spot_registration_fee || 0);
  const mode = config.spot_registration_payment_mode || 'both';
  const requestedProvider = fee > 0 ? input.preferredProvider : 'free_exemption';
  if (requestedProvider === 'cash_on_site' && !['cash', 'both'].includes(mode)) return c.json({ success: false, error: 'Cash payment is not enabled for on-site registration.' }, 403);
  if (requestedProvider !== 'cash_on_site' && fee > 0 && !['portal', 'both'].includes(mode)) return c.json({ success: false, error: 'Portal payment is not enabled for on-site registration.' }, 403);
  const captain = input.participants.find((participant) => participant.isCaptain)!;
  let orderResult: any;
  try {
    orderResult = requestedProvider === 'cash_on_site'
      ? { orderId: `cash_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, amountSubunits: Math.round(fee * 100) }
      : await new PaymentService(c.env).createOrder(requestedProvider, { teamId: `spot_draft_${Date.now()}`, teamName: input.teamName, editionSlug: input.editionSlug, amount: fee, amountSubunits: Math.round(fee * 100), currency: config.currency || 'INR', customer: { name: captain.name, email: captain.email, phone: captain.phone } });
    const result = await db.createTeamAtomic({
      editionSlug: input.editionSlug, teamName: input.teamName, problemStatement: input.problemStatementTitle, solutionMedium: input.solutionMedium,
      captainName: captain.name, captainEmail: captain.email, captainPhone: captain.phone, captainConsent: input.captainConsent,
      participants: input.participants.map((participant) => ({ name: participant.name, email: participant.email, phone: participant.phone, college: participant.college, degree: participant.degree, graduation_year: participant.graduationYear, is_captain: participant.isCaptain })),
      fee, orderId: orderResult?.orderId || null, provider: requestedProvider, isSpotRegistration: true,
    });
    return c.json({ success: true, teamId: result.team_id, teamName: input.teamName, status: result.status, payment: { required: fee > 0, fee, feeUnit: 'per_team', currency: config.currency || 'INR', provider: requestedProvider, orderId: orderResult?.orderId, amountSubunits: orderResult?.amountSubunits, paymentSessionId: orderResult?.paymentSessionId, status: fee > 0 ? 'unpaid' : 'paid' } }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: 'Spot registration failed', message: err.message }, 400);
  }
});

/** A personal, opaque check-in credential for the signed-in builder. */
squadRouter.get('/checkin-pass', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  try {
    const participant = await db.getCheckinPassForUser(user.email);
    if (!participant?.checkin_token) {
      return c.json({ success: false, error: 'No participant check-in pass is linked to this account.' }, 404);
    }
    if (!['confirmed', 'checked_in'].includes((participant.teams as any)?.status)) {
      return c.json({
        success: false,
        code: 'PAYMENT_PENDING',
        error: 'Your check-in pass will be available after payment is confirmed by the onboarding desk.',
      }, 403);
    }
    return c.json({
      success: true,
      pass: {
        token: participant.checkin_token,
        name: participant.name,
        checkedInAt: participant.checked_in_at,
        teamName: (participant.teams as any)?.team_name || null,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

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
      publicId: team.public_id,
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
      feedbackToken: team.feedback_token,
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
