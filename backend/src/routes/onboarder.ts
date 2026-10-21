import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';
import { PaymentService } from '../services/payment-service.ts';
import { RegisterTeamInputSchema } from '../types/index.ts';

export const onboarderRouter = new Hono<{ Bindings: Record<string, string> }>();

// Spot registration is intentionally a staff-only workflow. It remains
// available after public registration has closed, but only when an admin has
// explicitly enabled it in Event Config.
onboarderRouter.use('*', requireAuth(['onboarder', 'admin']));

onboarderRouter.get('/config', async (c) => {
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');

  return c.json({
    success: true,
    spotRegistration: {
      enabled: Boolean(config.spot_registration_enabled),
      fee: Number(config.spot_registration_fee || 0),
      feeUnit: 'per_team',
      currency: config.currency || 'INR',
      minTeamSize: config.min_team_size,
      maxTeamSize: config.max_team_size,
    },
  });
});

onboarderRouter.post('/registrations', async (c) => {
  const body = await c.req.json();
  const parsed = RegisterTeamInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
  }

  const input = parsed.data;
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(input.editionSlug);

  if (!config.spot_registration_enabled) {
    return c.json({ success: false, error: 'Spot registration is not enabled for this edition.' }, 403);
  }

  if (input.participants.length < config.min_team_size || input.participants.length > config.max_team_size) {
    return c.json({
      success: false,
      error: `Squad size must be between ${config.min_team_size} and ${config.max_team_size} members. Received: ${input.participants.length}`,
    }, 400);
  }

  const fee = Number(config.spot_registration_fee || 0);
  if (fee > 0 && c.env.ENABLE_PAID_REGISTRATION !== 'true') {
    return c.json({ success: false, error: 'Spot-registration checkout is not enabled by event administration.' }, 403);
  }

  const captain = input.participants.find((participant) => participant.isCaptain) || input.participants[0];
  const provider = fee > 0 ? input.preferredProvider : 'free_exemption';
  const paymentService = new PaymentService(c.env);

  let orderResult;
  try {
    orderResult = await paymentService.createOrder(provider, {
      teamId: `spot_draft_${Date.now()}`,
      teamName: input.teamName,
      editionSlug: input.editionSlug,
      amount: fee,
      amountSubunits: Math.round(fee * 100),
      currency: config.currency || 'INR',
      customer: { name: captain.name, email: captain.email, phone: captain.phone },
    });
  } catch (err: any) {
    return c.json({ success: false, error: 'Payment order initialization failed', message: err.message }, 502);
  }

  try {
    const result = await db.createTeamAtomic({
      editionSlug: input.editionSlug,
      teamName: input.teamName,
      problemStatement: input.problemStatementTitle,
      solutionMedium: input.solutionMedium,
      captainName: captain.name,
      captainEmail: captain.email,
      captainPhone: captain.phone,
      captainConsent: input.captainConsent,
      participants: input.participants.map((participant) => ({
        name: participant.name,
        email: participant.email,
        phone: participant.phone,
        college: participant.college,
        degree: participant.degree,
        graduation_year: participant.graduationYear,
        is_captain: participant.isCaptain,
      })),
      fee,
      orderId: orderResult?.orderId || null,
      provider,
    });

    return c.json({
      success: true,
      message: fee > 0
        ? 'Spot registration created. Complete checkout to confirm the squad.'
        : 'Squad registered and confirmed through on-site registration.',
      teamId: result.team_id,
      teamName: input.teamName,
      status: result.status,
      payment: {
        required: fee > 0,
        fee,
        feeUnit: 'per_team',
        currency: config.currency || 'INR',
        provider,
        orderId: orderResult?.orderId,
        amountSubunits: orderResult?.amountSubunits,
        paymentSessionId: orderResult?.paymentSessionId,
        status: fee > 0 ? 'unpaid' : 'paid',
      },
    }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: 'Spot registration failed', message: err.message }, 400);
  }
});
