import { Hono } from 'hono';
import { requireAuth } from '../middleware/auth.ts';
import { DatabaseService } from '../services/supabase.ts';
import { RegisterTeamInputSchema } from '../types/index.ts';
import { consentEvidence, modalConsentEvents } from '../services/consent.ts';
import { PaymentService } from '../services/payment-service.ts';
import { confirmOnSitePaymentWithEmail } from './payments.ts';
import { getRegistrationPlan, getSpotRegistrationPlans, REGISTRATION_PLANS } from '../../../shared/registration-plans.ts';

export const onboarderRouter = new Hono<{ Bindings: Record<string, string> }>();

// Onboarders provision captain access and confirm cash they physically receive.
// Coordinators and administrators can oversee and support desk operations.
onboarderRouter.use('*', requireAuth(['onboarder', 'helpdesk', 'coordinator', 'admin', 'super_admin'], { allowStaffGrants: true }));

onboarderRouter.get('/config', async (c) => {
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');

  return c.json({
    success: true,
    spotRegistration: {
      enabled: Boolean(config.spot_registration_enabled),
      editionSlug: config.edition_slug || c.env.EDITION_SLUG || '2026',
      feeUnit: 'per_team',
      paymentMode: config.spot_registration_payment_mode || 'both',
      plans: config.spot_registration_enabled
        ? getSpotRegistrationPlans(config)
        : Object.values(REGISTRATION_PLANS),
      regularPlans: Object.values(REGISTRATION_PLANS).filter(plan => getRegistrationPlan(plan.id, config.registration_plans)),
      spotPlans: config.spot_registration_enabled ? getSpotRegistrationPlans(config) : [],
      currency: config.currency || 'INR',
      minTeamSize: config.min_team_size,
      maxTeamSize: config.max_team_size,
      portalCheckoutEnabled: config.public_checkout_enabled === true,
      gateways: config.public_checkout_enabled === true && Array.isArray(config.enabled_payment_gateways)
        ? config.enabled_payment_gateways.filter((gateway: unknown) => gateway === 'razorpay' || gateway === 'cashfree')
        : [],
    },
  });
});

/** Admins can register a squad directly at any time after receiving the captain's
 * confirmation. Cash/UPI collections use the verified payment ledger; portal
 * payments still go through a configured gateway. */
onboarderRouter.post('/squads/register', async (c) => {
  const actor = c.get('user');
  if (!['admin', 'super_admin', 'helpdesk'].includes(c.get('role') || actor.role)) return c.json({ success: false, error: 'Only authorized desk staff can register a squad on behalf of its captain.' }, 403);
  const body = await c.req.json().catch(() => null) as any;
  if (!body || body.adminConsentAttestation !== true) return c.json({ success: false, error: 'Confirm the captain’s in-person consent before continuing.' }, 400);
  const parsed = RegisterTeamInputSchema.safeParse(body);
  if (!parsed.success) return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
  const input = parsed.data;
  if (input.participants.some((participant) => !/^\d{10}$/.test(participant.phone))) {
    return c.json({ success: false, error: 'Each builder must have a 10-digit mobile number.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(input.editionSlug);
  const capacity = await db.getRegistrationCapacity(input.editionSlug, config);
  if (capacity.full) return c.json({ success: false, error: 'Squad capacity has been reached.' }, 409);
  if (input.participants.length < config.min_team_size || input.participants.length > config.max_team_size) {
    return c.json({ success: false, error: `Squad size must be between ${config.min_team_size} and ${config.max_team_size} builders.` }, 400);
  }

  const isSpot = body.registrationMode ? body.registrationMode === 'spot' : Boolean(config.spot_registration_enabled);
  if (isSpot && !config.spot_registration_enabled) return c.json({ success: false, error: 'On-site registration is not currently enabled.' }, 403);
  const deferPayment = body.deferPayment === true;
  const spotPlans = isSpot ? getSpotRegistrationPlans(config) : [];
  const teamPass = spotPlans.find(plan => plan.id === 'team_pass');
  const meals = spotPlans.find(plan => plan.id === 'team_pass_meals');
  const selectedPlan = isSpot
    ? spotPlans.find(plan => plan.id === input.plan)
    : getRegistrationPlan(input.plan || 'team_pass', config.registration_plans) || REGISTRATION_PLANS[input.plan as keyof typeof REGISTRATION_PLANS];
  if (isSpot && (!teamPass || !meals)) return c.json({ success: false, error: 'Both spot registration plans must be available.' }, 409);
  if (!selectedPlan) return c.json({ success: false, error: 'Select a valid squad registration plan.' }, 400);
  const fee = selectedPlan.price;
  if ((isSpot || input.expectedPrice !== undefined) && input.expectedPrice !== fee) return c.json({ success: false, error: 'Spot prices changed. Refresh and review the prices before continuing.' }, 409);
  if (!Number.isFinite(fee) || fee < 0) return c.json({ success: false, error: 'The configured squad fee is invalid.' }, 409);
  const provider = fee <= 0 ? 'free_exemption' : input.preferredProvider;
  const isCashCollection = provider === 'cash_on_site';
  const mode = config.spot_registration_payment_mode || 'both';
  if (isSpot && (isCashCollection ? mode === 'portal' : mode === 'cash')) {
    return c.json({ success: false, error: 'The selected payment method is disabled for spot registration.' }, 403);
  }
  if (!deferPayment && !isCashCollection && fee > 0 && !['razorpay', 'cashfree'].includes(provider)) return c.json({ success: false, error: 'Select a valid payment method.' }, 400);
  if (!deferPayment && fee > 0 && !isCashCollection && (!config.public_checkout_enabled || !config.enabled_payment_gateways?.includes(provider))) {
    return c.json({ success: false, error: 'The selected online payment gateway is not enabled.' }, 403);
  }

  const collectionMethod = body.collectionMethod === 'upi' ? 'upi' : 'cash';
  const collectionReference = typeof body.collectionReference === 'string' ? body.collectionReference.trim() : '';
  if (isCashCollection && collectionMethod === 'upi' && (collectionReference.length < 6 || collectionReference.length > 64)) return c.json({ success: false, error: 'Enter the UPI UTR number (6 to 64 characters).' }, 400);
  const captain = input.participants.find((participant) => participant.isCaptain)!;
  const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
  let order: any = null;
  let createdTeamId: string | null = null;
  try {
    if (fee > 0 && isCashCollection) {
      order = { orderId: `cash_${crypto.randomUUID()}` };
    } else if (fee > 0 && !deferPayment) {
      order = await new PaymentService(c.env).createOrder(provider as 'razorpay' | 'cashfree', {
        teamId: `admin_spot_draft_${crypto.randomUUID()}`,
        teamName: input.teamName,
        editionSlug: input.editionSlug,
        amount: fee,
        amountSubunits: Math.round(fee * 100),
        currency: config.currency || 'INR',
        customer: { name: captain.name, email: captain.email!, phone: captain.phone! },
      });
    }
    const created = await db.createTeamAtomic({
      editionSlug: input.editionSlug,
      teamName: input.teamName,
      problemStatement: input.problemStatementTitle,
      solutionMedium: input.solutionMedium,
      theme: input.theme,
      captainName: captain.name,
      captainEmail: captain.email!,
      captainPhone: captain.phone!,
      captainConsent: true,
      participants: input.participants.map((participant) => ({
        name: participant.name, email: participant.email, phone: participant.phone,
        participant_status: participant.participantStatus, organization: participant.organization,
        job_role: participant.jobRole, college_id: participant.collegeId || undefined,
        college: participant.college, degree: participant.degree,
        graduation_year: participant.graduationYear, is_captain: participant.isCaptain,
      })),
      fee,
      orderId: deferPayment ? null : order?.orderId || null,
      provider,
      plan: selectedPlan.id,
      isAdminRegistration: true,
      spotPrices: teamPass && meals ? {
        teamPass: teamPass.price,
        meals: meals.price,
        surcharge: selectedPlan.id === meals.id ? meals.surcharge : teamPass.surcharge,
      } : undefined,
      attribution: { ...(input.attribution || {}), source: 'admin_direct_registration', recordedBy: actor.id },
    });
    createdTeamId = created.team_id;
    await db.recordConsentEvents(modalConsentEvents(captain.email!, input.editionSlug, input.consents, 'onboarder_desk', evidence, undefined, actor.id));
    const memberLinks = await db.confirmations().initialize(created.team_id, captain.email!, evidence);
    let paymentStatus = fee <= 0 ? 'success' : 'created';
    if (isCashCollection && fee > 0) {
      await confirmOnSitePaymentWithEmail(c.env, db, order.orderId, actor.id, collectionMethod, collectionReference || undefined);
      paymentStatus = 'success';
    }
    return c.json({ success: true, teamId: created.team_id, teamName: input.teamName, status: paymentStatus === 'success' ? 'confirmed' : 'pending_payment', memberLinks, payment: {
      required: fee > 0, deferred: deferPayment, fee, currency: config.currency || 'INR', provider, orderId: order?.orderId,
      amountSubunits: order?.amountSubunits, paymentSessionId: order?.paymentSessionId,
      checkoutKeyId: order?.checkoutKeyId, paymentStatus,
      paymentId: order?.paymentId,
    } }, 201);
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to register this squad.', teamId: createdTeamId }, createdTeamId ? 409 : 400);
  }
});

onboarderRouter.get('/overview', async (c) => {
  try {
    const overview = await new DatabaseService(c.env).getOnboarderOverview(c.env.EDITION_SLUG || '2026');
    return c.json({ success: true, overview });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load the onboarder overview.' }, 500);
  }
});

onboarderRouter.post('/captains', async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload.' }, 400); }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!/^[A-Za-z][A-Za-z .'-]{1,69}$/.test(fullName) || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8 || !/^[6-9]\d{9}$/.test(phone)) {
    return c.json({ success: false, error: 'Provide the captain’s name, valid email, 10-digit mobile number, and a temporary password of at least 8 characters.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const config = await db.getEventConfig(c.env.EDITION_SLUG || '2026');
  if (!config.spot_registration_enabled) return c.json({ success: false, error: 'Spot registration is not enabled for this edition.' }, 403);
  try {
    const result = await db.signUpUser({
      email, password, fullName, role: 'captain', spotRegistrationAuthorized: true,
      phone,
      organization: typeof body.organization === 'string' ? body.organization.trim() : undefined,
    });
    return c.json({ success: true, message: 'Captain account created. The captain must sign in and complete squad registration and authorization.', user: result.user }, 201);
  } catch (err: any) {
    const message = err.message || 'Unable to create captain account.';
    return c.json({ success: false, error: message }, message.includes('already') ? 409 : 400);
  }
});

onboarderRouter.post('/cash-payments/:orderId/confirm', async (c) => {
  const orderId = c.req.param('orderId');
  if (orderId.startsWith('cash_desk_') && c.get('user').impersonation) {
    return c.json({ success: false, error: 'Sign in directly to record a desk collection.' }, 403);
  }
  if (!/^(cash|cash_upgrade)_[A-Za-z0-9_-]+$/.test(orderId)) return c.json({ success: false, error: 'Invalid cash receipt reference.' }, 400);
  try {
    const body = await c.req.json().catch(() => ({}));
    if (orderId.startsWith('cash_desk_') && (body?.received !== true || !['cash', 'upi'].includes(body.method))) {
      return c.json({ success: false, error: 'Confirm that you received the displayed amount first.' }, 400);
    }
    const method = body.method === 'upi' ? 'upi' : 'cash';
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    if (method === 'upi' && (reference.length < 6 || reference.length > 64)) return c.json({ success: false, error: 'Enter a UPI UTR between 6 and 64 characters.' }, 400);
    const result = await confirmOnSitePaymentWithEmail(c.env, new DatabaseService(c.env), orderId, c.get('user').id, method, reference || undefined);
    return c.json({ message: result.duplicate ? 'Cash payment was already confirmed.' : 'Cash payment received and squad confirmed.', ...result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to confirm cash payment.' }, 400);
  }
});

onboarderRouter.get('/payments/:teamId', async (c) => {
  c.header('Cache-Control', 'no-store');
  const team = await new DatabaseService(c.env).findPaymentCollection(c.req.param('teamId'));
  if (!team) return c.json({ success: false, error: 'No squad found for this team ID.' }, 404);
  return c.json({ success: true, team: { id: team.id, publicId: team.public_id, teamName: team.team_name, captainName: team.captain_name, captainPhone: team.captain_phone, status: team.status, registrationPlan: team.registration_plan || team.registration_plan_id, originalPrice: team.original_price, amountPaid: team.amount_paid, payment: team.payments?.[0] || null } });
});

onboarderRouter.post('/visitors', async (c) => {
  const body: any = await c.req.json().catch(() => null);
  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : '';
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const organization = typeof body?.organization === 'string' ? body.organization.trim() : '';
  const purpose = typeof body?.purpose === 'string' ? body.purpose.trim() : '';
  if (!body || !/^[A-Za-z][A-Za-z .'-]{1,69}$/.test(fullName)) return c.json({ success: false, error: 'Enter a visitor name between 2 and 70 letters.' }, 400);
  if (phone && !/^[6-9]\d{9}$/.test(phone)) return c.json({ success: false, error: 'Enter a valid 10-digit Indian phone number.' }, 400);
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return c.json({ success: false, error: 'Enter a valid email address.' }, 400);
  if (organization.length > 120 || purpose.length > 240) return c.json({ success: false, error: 'Organisation or visit purpose is too long.' }, 400);
  const db = new DatabaseService(c.env); const editionSlug = c.env.EDITION_SLUG || '2026'; const config = await db.getEventConfig(editionSlug);
  if (config.visitor_registration_enabled === false) return c.json({ success: false, error: 'Visitor registration is currently closed.' }, 403);
  const fee = config.visitor_payment_required ? Number(config.visitor_fee || 0) : 0;
  const method = body.paymentMethod === 'upi' ? 'upi' : body.paymentMethod === 'cash' ? 'cash' : undefined;
  const reference = typeof body.paymentReference === 'string' ? body.paymentReference.trim() : '';
  if (fee > 0 && !method) return c.json({ success: false, error: 'Select cash or UPI payment before recording this visitor.' }, 400);
  if (method === 'upi' && reference.length < 6) return c.json({ success: false, error: 'Enter the UTR number for a UPI visitor payment.' }, 400);
  const mode = config.visitor_payment_mode || 'both';
  if (method && mode !== 'both' && method !== mode) return c.json({ success: false, error: `Visitor payments are currently ${mode.toUpperCase()} only.` }, 403);
  const visitor = await db.recordVisitor({ editionSlug, fullName, phone: phone || undefined, email: email || undefined, organization: organization || undefined, purpose: purpose || undefined, recordedBy: c.get('user').id, fee, paymentStatus: fee > 0 ? 'paid' : 'not_required', paymentMethod: method, paymentReference: reference || undefined });
  return c.json({ success: true, visitor }, 201);
});

onboarderRouter.get('/visitors', async (c) => {
  try {
    const visitors = await new DatabaseService(c.env).listVisitors(c.env.EDITION_SLUG || '2026');
    const paidVisitors = visitors.filter((visitor: any) => visitor.payment_status === 'paid');
    const amountFor = (method?: 'cash' | 'upi') => paidVisitors
      .filter((visitor: any) => !method || visitor.payment_method === method)
      .reduce((total: number, visitor: any) => total + Number(visitor.fee || 0), 0);

    return c.json({
      success: true,
      visitors: visitors.map((visitor: any) => ({
        id: visitor.id,
        publicId: visitor.public_id,
        fullName: visitor.full_name,
        phone: visitor.phone,
        email: visitor.email,
        organization: visitor.organization,
        purpose: visitor.purpose,
        fee: Number(visitor.fee || 0),
        paymentStatus: visitor.payment_status,
        paymentMethod: visitor.payment_method,
        paymentReference: visitor.payment_reference,
        checkedInAt: visitor.checked_in_at,
      })),
      summary: {
        totalVisitors: visitors.length,
        paidVisitors: paidVisitors.length,
        cashAmount: amountFor('cash'),
        upiAmount: amountFor('upi'),
        totalCollected: amountFor(),
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to load the visitor register.' }, 500);
  }
});
