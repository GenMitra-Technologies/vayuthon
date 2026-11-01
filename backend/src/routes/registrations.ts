import { consentEvidence, consentEvents } from '../services/consent.ts';
import { allChoices } from '../../../shared/consent.ts';
import { Hono } from 'hono';
import { RegisterTeamInputSchema } from '../types/index.ts';
import { DatabaseService } from '../services/supabase.ts';
import { PaymentService } from '../services/payment-service.ts';
import { formatDateTimeIST } from '../utils/timezone.ts';

export const registrationsRouter = new Hono<{ Bindings: Record<string, string> }>();

registrationsRouter.post('/', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }
  const parseResult = RegisterTeamInputSchema.safeParse(body);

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

  const input = parseResult.data;
  const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
  if (input.preferredProvider === 'cash_on_site') {
    return c.json({ success: false, error: 'Cash payment is available only through an onboarder-issued spot-registration account.' }, 403);
  }
  const db = new DatabaseService(c.env);
  const paymentService = new PaymentService(c.env);

  // 1. Fetch current event configuration
  const config = await db.getEventConfig(input.editionSlug);

  // 2. Enforce registration status and temporal window
  if (config.status !== 'REGISTRATION_OPEN') {
    return c.json(
      {
        success: false,
        error: `Registration is currently closed for edition ${input.editionSlug} (status: ${config.status}).`,
      },
      403
    );
  }

  const now = new Date();
  if (config.registration_open_at && now < new Date(config.registration_open_at)) {
    const formattedOpen = formatDateTimeIST(config.registration_open_at) || config.registration_open_at;
    return c.json(
      {
        success: false,
        error: `Registration has not yet opened for edition ${input.editionSlug}. Opens at: ${formattedOpen}`,
      },
      403
    );
  }

  if (config.registration_close_at && now > new Date(config.registration_close_at)) {
    const formattedClose = formatDateTimeIST(config.registration_close_at) || config.registration_close_at;
    return c.json(
      {
        success: false,
        error: `Registration deadline passed on ${formattedClose}.`,
      },
      403
    );
  }

  // 3. Enforce squad size
  if (
    input.participants.length < config.min_team_size ||
    input.participants.length > config.max_team_size
  ) {
    return c.json(
      {
        success: false,
        error: `Squad size must be between ${config.min_team_size} and ${config.max_team_size} members. Received: ${input.participants.length}`,
      },
      400
    );
  }

  // 4. Calculate fee based on configuration
  const baseFee = Number(config.registration_fee || 0);
  let totalFee = 0;
  if (baseFee > 0) {
    // Public checkout is controlled by the event administrator in event_config.
    if (config.public_checkout_enabled !== true) {
      return c.json(
        {
          success: false,
          error: 'Portal checkout is not enabled by event administration.',
        },
        403
      );
    }

    if (config.fee_unit === 'per_participant') {
      totalFee = baseFee * input.participants.length;
    } else {
      totalFee = baseFee; // per_team
    }
  }

  // Find captain
  const captain = input.participants.find((p) => p.isCaptain) || input.participants[0];

  // 5. Initialize payment order if fee > 0
  let orderResult = null;
  const provider = totalFee > 0 ? input.preferredProvider : 'free_exemption';

  if (totalFee > 0) {
    const enabledGateways = Array.isArray(config.enabled_payment_gateways)
      ? config.enabled_payment_gateways.filter((gateway: unknown): gateway is 'razorpay' | 'cashfree' => gateway === 'razorpay' || gateway === 'cashfree')
      : [];
    if ((provider !== 'razorpay' && provider !== 'cashfree') || !enabledGateways.includes(provider)) {
      return c.json({ success: false, error: 'The selected payment gateway is not enabled by event administration.' }, 403);
    }
  }

  try {
    orderResult = await paymentService.createOrder(provider, {
      teamId: `draft_${Date.now()}`,
      teamName: input.teamName,
      editionSlug: input.editionSlug,
      amount: totalFee,
      amountSubunits: Math.round(totalFee * 100),
      currency: config.currency || 'INR',
      customer: {
        name: captain.name,
        email: captain.email!,
        phone: captain.phone!,
      },
    });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: 'Payment order initialization failed',
        message: err.message,
      },
      502
    );
  }

  // 6. Execute atomic team & participant write
  try {
    const result = await db.createTeamAtomic({
      editionSlug: input.editionSlug,
      teamName: input.teamName,
      problemStatement: input.problemStatementTitle,
      solutionMedium: input.solutionMedium,
      theme: input.theme || 'Open Innovation',
      referralCode: input.referralCode,
      captainName: captain.name,
      captainEmail: captain.email!,
      captainPhone: captain.phone!,
      captainConsent: input.captainConsent,
      participants: input.participants.map((p) => ({
        name: p.name,
        email: p.email,
        phone: p.phone,
        college: p.college,
        college_id: p.collegeId || undefined,
        degree: p.degree,
        graduation_year: p.graduationYear,
        is_captain: p.isCaptain,
        theme: p.theme || input.theme || 'Open Innovation',
        referral_code: p.referralCode || input.referralCode || undefined,
        share_with_sponsors: false,
        age_category: p.ageCategory,
        date_of_birth: p.ageCategory === 'minor' ? p.dateOfBirth : null,
        guardian_name: p.ageCategory === 'minor' ? p.guardianName : null,
        guardian_relationship: p.ageCategory === 'minor' ? p.guardianRelationship : null,
        guardian_phone: p.ageCategory === 'minor' ? p.guardianPhone : null,
        guardian_confirmation_status: p.ageCategory === 'minor' ? 'pending' : 'not_required',
      })),
      fee: totalFee,
      orderId: orderResult?.orderId || null,
      provider: provider,
    } as any);

    await db.recordConsentEvents(consentEvents(captain.email!, input.editionSlug, allChoices(input.consents), 'self_web', evidence));
    const memberLinks = await db.confirmations().initialize(result.team_id, captain.email!, evidence);
    c.header('Cache-Control', 'no-store');
    return c.json(
      {
        success: true,
        message:
          totalFee <= 0
            ? 'Team registered and confirmed successfully! (Free Open Access)'
            : 'Team registration initiated. Complete payment checkout to confirm squad.',
        memberLinks,
        teamId: result.team_id,
        status: result.status,
        payment: {
          required: totalFee > 0,
          fee: totalFee,
          feeUnit: config.fee_unit,
          currency: config.currency,
          provider: provider,
          orderId: orderResult?.orderId,
          amountSubunits: orderResult?.amountSubunits,
          paymentSessionId: orderResult?.paymentSessionId,
          checkoutKeyId: orderResult?.checkoutKeyId,
        },
      },
      201
    );
  } catch (err: any) {
    return c.json(
      {
        success: false,
        error: 'Registration failed',
        message: err.message,
      },
      400
    );
  }
});
