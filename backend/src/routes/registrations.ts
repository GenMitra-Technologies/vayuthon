import { CAPACITY_FULL_MESSAGE } from '../../../shared/registration-capacity.ts';
import { consentEvidence, modalConsentEvents } from '../services/consent.ts';
import { allChoices } from '../../../shared/consent.ts';
import { Hono } from 'hono';
import { RegisterTeamInputSchema } from '../types/index.ts';
import { DatabaseService } from '../services/supabase.ts';
import { PaymentService } from '../services/payment-service.ts';
import { ReminderService } from '../services/reminder-service.ts';
import { formatDateTimeIST } from '../utils/timezone.ts';
import { getRegistrationPlan } from '../../../shared/registration-plans.ts';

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
  if (!input.plan) return c.json({ success: false, error: 'A registration plan is required.' }, 400);
  const selectedPlan = getRegistrationPlan(input.plan, config.registration_plans);
  if (!selectedPlan && input.plan === 'team_pass_meals' && Array.isArray(config.registration_plans)
    && config.registration_plans.some((plan: any) => plan.id === 'team_pass_meals' && plan.active === false)) {
    return c.json({ success: false, error: 'Team Pass + Meals is sold out. Choose Team Pass to continue.' }, 409);
  }
  if (!selectedPlan) return c.json({ success: false, error: 'Select a valid registration plan.' }, 400);

  // The caller sends the price it displayed. Reject stale forms before creating
  // a gateway order so the captain can review the updated amount first.
  if (input.expectedPrice !== undefined && input.expectedPrice !== selectedPlan.price) {
    return c.json({ success: false, error: 'Registration price changed. Refresh and review the current price before continuing.' }, 409);
  }

  if ((await db.getRegistrationCapacity(input.editionSlug, config)).full) {
    return c.json({ success: false, error: CAPACITY_FULL_MESSAGE, full: true }, 409);
  }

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

  // Plan prices are fixed per team and are never multiplied by roster size.
  let totalFee: number = selectedPlan.price;
  {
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

  }
  const originalFee = selectedPlan.price;

  // Find captain
  const captain = input.participants.find((p) => p.isCaptain) || input.participants[0];

  // 5. Initialize payment order if fee > 0
  let orderResult = null;
  let provider = totalFee > 0 ? input.preferredProvider : 'free_exemption';

  if (totalFee > 0) {
    const enabledGateways = Array.isArray(config.enabled_payment_gateways)
      ? config.enabled_payment_gateways.filter((gateway: unknown): gateway is 'razorpay' | 'cashfree' => gateway === 'razorpay' || gateway === 'cashfree')
      : [];
    if ((provider !== 'razorpay' && provider !== 'cashfree') || !enabledGateways.includes(provider)) {
      return c.json({ success: false, error: 'The selected payment gateway is not enabled by event administration.' }, 403);
    }
  }

  let couponReservation: any = null;
  let reservationOrderId: string | null = null;
  try {
    const orderIdForReservation = `coupon_${crypto.randomUUID()}`;
    if (input.couponCode && totalFee > 0) {
      reservationOrderId = orderIdForReservation;
      couponReservation = await db.reserveDiscountCoupon({ editionSlug: input.editionSlug, code: input.couponCode, email: captain.email!, teamName: input.teamName, orderId: orderIdForReservation, originalAmount: originalFee });
      if (couponReservation.discountAmount <= 0) throw new Error('This coupon does not reduce the registration fee.');

      // SECURITY FIX: Validate number before using it
      const finalAmount = Number(couponReservation.finalAmount);
      if (!Number.isFinite(finalAmount)) {
        throw new Error('Invalid coupon discount amount received');
      }
      if (finalAmount < 0) {
        throw new Error('Coupon discount cannot make the amount payable negative.');
      }
      totalFee = finalAmount;

      if (totalFee === 0) provider = 'free_exemption';
    }
    if (totalFee > 0) {
    orderResult = await paymentService.createOrder(provider, {
      teamId: `draft_${Date.now()}`,
      teamName: input.teamName,
      editionSlug: input.editionSlug,
      amount: totalFee,
      // SECURITY FIX #8: Use safe conversion to prevent overflow
      amountSubunits: (() => {
        const subunits = Math.round(totalFee * 100);
        if (!Number.isSafeInteger(subunits)) {
          throw new Error(`Amount ${totalFee} results in unsafe integer when converted to subunits`);
        }
        return subunits;
      })(),
      currency: config.currency || 'INR',
      customer: {
        name: captain.name,
        email: captain.email!,
        phone: captain.phone!,
      },
    });
    } else orderResult = null;
  } catch (err: any) {
    if (reservationOrderId) {
      await db.releaseDiscountReservation(reservationOrderId).catch((releaseErr) => {
        console.error('Failed to release discount reservation:', releaseErr);
      });
    }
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
      hardwareDetails: input.hardwareDetails,
      theme: input.theme || 'Open Innovation',
      referralCode: input.referralCode,
      attribution: input.attribution,
      captainName: captain.name,
      captainEmail: captain.email!,
      captainPhone: captain.phone!,
      captainConsent: input.captainConsent,
      participants: input.participants.map((p) => ({
        name: p.name,
        email: p.email,
        phone: p.phone,
        participant_status: p.participantStatus, organization: p.organization, job_role: p.jobRole,
        college: p.college,
        college_id: p.collegeId || undefined,
        degree: p.degree,
        graduation_year: p.graduationYear,
        is_captain: p.isCaptain,
        theme: p.theme || input.theme || 'Open Innovation',
        referral_code: p.referralCode || input.referralCode || undefined,
        share_with_sponsors: false,
      })),
      fee: totalFee,
      plan: input.plan,
      originalPrice: originalFee,
      couponDiscount: couponReservation ? Number(couponReservation.discountAmount) : 0,
      couponReservationId: reservationOrderId,
      orderId: totalFee > 0 ? (orderResult?.orderId || null) : (couponReservation ? reservationOrderId : null),
      provider: provider,
    } as any);

    await db.recordConsentEvents(modalConsentEvents(captain.email!, input.editionSlug, input.consents, 'self_web', evidence));
    const memberLinks = await db.confirmations().initialize(result.team_id, captain.email!, evidence);
    if (totalFee === 0) {
      const team = await db.getTeamById(result.team_id);
      await new ReminderService(c.env).sendPaymentConfirmationEmail({
        teamId: result.team_id, teamName: input.teamName, captainEmail: captain.email!, captainName: captain.name,
        referralCode: team?.referral_code, fee: 0, plan: input.plan,
      }).catch((err) => console.warn('[Registrations] Free coupon confirmation email failed:', err?.message || err));
    }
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
          feeUnit: 'per_team',
          plan: selectedPlan,
          currency: config.currency,
          provider: provider,
          orderId: orderResult?.orderId,
          amountSubunits: orderResult?.amountSubunits,
          paymentSessionId: orderResult?.paymentSessionId,
          checkoutKeyId: orderResult?.checkoutKeyId,
          originalFee,
          discount: couponReservation ? Number(couponReservation.discountAmount) : 0,
          couponCode: couponReservation?.code,
        },
      },
      201
    );
  } catch (err: any) {
    if (reservationOrderId) await db.releaseDiscountReservation(reservationOrderId).catch(() => {});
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

registrationsRouter.post('/waitlist', async (c) => {
  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const editionSlug = body?.editionSlug || c.env.EDITION_SLUG || '2026';

  if (!name || name.length < 2) {
    return c.json({ success: false, error: 'Name must contain at least 2 characters.' }, 400);
  }
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return c.json({ success: false, error: 'A valid email address is required.' }, 400);
  }
  if (!phone || phone.replace(/\D/g, '').length < 10) {
    return c.json({ success: false, error: 'A valid 10-digit phone number is required.' }, 400);
  }

  const db = new DatabaseService(c.env);
  try {
    const entry = await db.joinWaitlist({
      editionSlug,
      name,
      email,
      phone,
      squadDetails: body.squadDetails || {
        teamName: body.teamName || null,
        problemStatement: body.problemStatement || null,
        size: body.size || null,
      },
    });

    return c.json({
      success: true,
      message: "You've been added to the waitlist! We will notify you if spots open up.",
      waitlist: entry,
    }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to join waitlist' }, 500);
  }
});

registrationsRouter.get('/unsubscribe', async (c) => {
  const teamId = c.req.query('teamId');
  const token = c.req.query('token');

  if (!teamId) {
    return c.html('<h3>Invalid unsubscribe link</h3>', 400);
  }

  const reminderService = new ReminderService(c.env);
  if (token) {
    const valid = await reminderService.verifyToken(teamId, token);
    if (!valid && c.env.ENVIRONMENT === 'production') {
      return c.html('<h3>Invalid or expired unsubscribe token</h3>', 403);
    }
  }

  const db = new DatabaseService(c.env);
  await db.unsubscribeFromReminders(teamId);

  return c.html(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Unsubscribed from Reminders</title>
  <style>
    body { font-family: -apple-system, sans-serif; text-align: center; padding: 48px; background: #F8FAFC; color: #0B0F19; }
    .box { max-width: 460px; margin: 0 auto; background: #fff; padding: 32px; border-radius: 12px; border: 1px solid #CBD5E1; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Unsubscribed</h2>
    <p>You have unsubscribed from squad reminder emails for VAYUTHON 2026.</p>
  </div>
</body>
</html>
  `);
});

registrationsRouter.post('/unsubscribe', async (c) => {
  const body = await c.req.json().catch(() => null);
  const teamId = body?.teamId;
  if (!teamId) return c.json({ success: false, error: 'teamId is required' }, 400);

  const db = new DatabaseService(c.env);
  await db.unsubscribeFromReminders(teamId);
  return c.json({ success: true, message: 'Unsubscribed from reminder emails.' });
});

registrationsRouter.get('/feedback', async (c) => {
  const teamId = c.req.query('teamId');
  const reason = c.req.query('reason') || 'other';
  const token = c.req.query('token');
  const editionSlug = c.env.EDITION_SLUG || '2026';

  if (!teamId) {
    return c.html('<h3>Invalid feedback link</h3>', 400);
  }

  const reminderService = new ReminderService(c.env);
  if (token) {
    const valid = await reminderService.verifyToken(teamId, token);
    if (!valid && c.env.ENVIRONMENT === 'production') {
      return c.html('<h3>Invalid feedback token</h3>', 403);
    }
  }

  const db = new DatabaseService(c.env);
  await db.recordAbandonmentFeedback({
    editionSlug,
    teamId,
    reason,
  });

  return c.html(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Feedback Recorded</title>
  <style>
    body { font-family: -apple-system, sans-serif; text-align: center; padding: 48px; background: #F8FAFC; color: #0B0F19; }
    .box { max-width: 460px; margin: 0 auto; background: #fff; padding: 32px; border-radius: 12px; border: 1px solid #CBD5E1; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Thank You for Your Feedback!</h2>
    <p>Your response (${reason}) helps our organizing team improve VAYUTHON.</p>
  </div>
</body>
</html>
  `);
});

registrationsRouter.post('/feedback', async (c) => {
  const body = await c.req.json().catch(() => null);
  const teamId = body?.teamId;
  const reason = body?.reason || 'other';
  const notes = body?.notes;
  const editionSlug = c.env.EDITION_SLUG || '2026';

  if (!teamId) return c.json({ success: false, error: 'teamId is required' }, 400);

  const db = new DatabaseService(c.env);
  const feedback = await db.recordAbandonmentFeedback({
    editionSlug,
    teamId,
    reason,
    notes,
  });

  return c.json({ success: true, message: 'Feedback recorded successfully.', feedback });
});
