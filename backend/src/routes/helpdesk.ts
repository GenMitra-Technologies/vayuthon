import { closeCashfreeOrdersForDesk, deskCollectionQuote, DeskCollectionBlocked } from '../services/desk-collection.ts';
import { CashfreeProvider } from '../services/providers/cashfree.ts';
import { registrationCutoffReached, checkoutClosedMessage } from '../utils/registration-cutoff.ts';
import { crmMobile } from '../../../shared/crm-manual-leads.ts';
import { describeCrmPayment } from '../services/crm-payment-guidance.ts';
import { crmContactChannels, crmQueues, crmStatuses, validCrmDate, validCrmTime, type CrmQueue } from '../../../shared/crm-follow-up.ts';
import { CrmLeadMoved } from '../services/database/payments.ts';
import { isRegistrationFollowUpStage } from '../../../shared/registration-follow-up.ts';
import { currentRegistrationPayments } from '../services/pending-registration-plan.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import { PaymentService } from '../services/payment-service.ts';
import { sha256 } from '../services/consent.ts';
import { getRegistrationPlan } from '../../../shared/registration-plans.ts';
import { confirmOnSitePaymentWithEmail, dispatchConfirmationEmailSafe } from './payments.ts';

export const helpdeskRouter = new Hono<{ Bindings: Record<string, string> }>();
const staffOnly = requireAuth(['helpdesk', 'admin', 'super_admin'], { allowStaffGrants: true });
const crmStaffOnly = [staffOnly, async (c: Parameters<typeof staffOnly>[0], next: Parameters<typeof staffOnly>[1]) => {
  if (c.get('user').impersonation) return c.json({ success: false, error: 'Sign in directly to manage CRM leads.' }, 403);
  c.header('Cache-Control', 'private, no-store');
  await next();
}] as const;
const crmUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

helpdeskRouter.get('/leads/owners', ...crmStaffOnly, async (c) => {
  try {
    return c.json({ success: true, viewerId: c.get('user').id, owners: await new DatabaseService(c.env).listCrmOwners() });
  } catch {
    return c.json({ success: false, error: 'Unable to load lead owners.' }, 500);
  }
});

helpdeskRouter.post('/leads/manual', ...crmStaffOnly, async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ success: false, error: 'Malformed lead details.' }, 400);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const mobile = crmMobile(body.mobile);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const organization = typeof body.organization === 'string' ? body.organization.trim() : '';
  const collegeId = body.collegeId ?? null;
  if (!name || name.length > 120) return c.json({ success: false, error: 'Enter a name of at most 120 characters.' }, 400);
  if (!mobile) return c.json({ success: false, error: 'Enter a valid 10-digit Indian mobile number.' }, 400);
  if ((body.email != null && typeof body.email !== 'string') || (email && (email.length > 254 || !/^[a-z0-9._+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)))) {
    return c.json({ success: false, error: 'Enter a valid email address or leave it blank.' }, 400);
  }
  if ((body.organization != null && typeof body.organization !== 'string') || organization.length > 160) {
    return c.json({ success: false, error: 'Enter a college or organisation of at most 160 characters.' }, 400);
  }
  if (collegeId !== null && (typeof collegeId !== 'string' || !crmUuid.test(collegeId))) {
    return c.json({ success: false, error: 'Select a valid college or type its name.' }, 400);
  }
  try {
    const db = new DatabaseService(c.env);
    const college = collegeId ? await db.getCollegeById(collegeId) : null;
    if (collegeId && college?.status !== 'approved') return c.json({ success: false, error: 'That college is no longer listed. Type its name instead.' }, 400);
    const lead = await db.createManualCrmLead(c.env.EDITION_SLUG || '2026', c.get('user').id,
      { name, mobile, email: email || null, organization: college?.name || organization || null, collegeId });
    return c.json({ success: true, lead }, 201);
  } catch (error) {
    if (error instanceof CrmLeadMoved) return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: 'Unable to save the manual lead. Please try again.' }, 503);
  }
});

helpdeskRouter.get('/leads', ...crmStaffOnly, async (c) => {
  const query = (c.req.query('q') || '').trim();
  const registrationStage = c.req.query('registrationStage') || '';
  const queue = c.req.query('queue') || '';
  if (queue && !Object.hasOwn(crmQueues, queue)) return c.json({ success: false, error: 'Choose a valid follow-up queue.' }, 400);
  if (registrationStage && !isRegistrationFollowUpStage(registrationStage)) return c.json({ success: false, error: 'Choose a valid registration stage.' }, 400);
  const page = Math.max(1, Math.min(10000, Number.parseInt(c.req.query('page') || '1', 10) || 1));
  const pageSize = Math.max(10, Math.min(100, Number.parseInt(c.req.query('pageSize') || '25', 10) || 25));
  if (query && query.length < 2) return c.json({ success: false, error: 'Enter at least 2 characters to search.' }, 400);
  const manual = c.req.query('source') === 'manual';
  try {
    const db = new DatabaseService(c.env);
    const edition = c.env.EDITION_SLUG || '2026';
    const filter = queue ? queue as CrmQueue : undefined;
    const actor = c.get('user').id;
    const result = manual
      ? await db.listManualCrmLeads(edition, query, Math.min(25, pageSize), page, filter, actor)
      : await db.listHelpdeskLeads(edition, query, pageSize, page, isRegistrationFollowUpStage(registrationStage) ? registrationStage : undefined, filter, actor);
    return c.json({ success: true, ...result, page: result.page, pageSize: manual ? Math.min(25, pageSize) : pageSize });
  } catch (error: any) {
    if (manual) return c.json({ success: false, error: 'Unable to load manual leads. Please try again.' }, 503);
    return c.json({ success: false, error: error.message || 'Unable to load leads.' }, 500);
  }
});

helpdeskRouter.get('/leads/:teamId/payment-guidance', ...crmStaffOnly, async (c) => {
  const teamId = c.req.param('teamId') || '';
  if (!crmUuid.test(teamId)) return c.json({ success: false, error: 'Select a valid squad first.' }, 400);
  try {
    const editionSlug = c.env.EDITION_SLUG || '2026';
    const db = new DatabaseService(c.env);
    const team = await db.getCrmPaymentSnapshot(teamId, editionSlug);
    if (!team) return c.json({ success: false, error: 'Squad not found in this event edition.' }, 404);
    const config = team.status === 'pending_payment' ? await db.getEventConfig(editionSlug) : null;
    return c.json({ success: true, guidance: describeCrmPayment(team, config) });
  } catch {
    return c.json({ success: false, error: 'Unable to load payment guidance.' }, 503);
  }
});

helpdeskRouter.put('/leads/:teamId', ...crmStaffOnly, async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload.' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return c.json({ success: false, error: 'Malformed JSON payload.' }, 400);
  const { ownerId, followUpTime, channel, expectedUpdatedAt } = body;
  const stage = body.stage ?? 'new';
  const nextFollowUpAt = body.nextFollowUpAt ?? null;
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (typeof stage !== 'string' || !Object.hasOwn(crmStatuses, stage)) return c.json({ success: false, error: 'Choose a valid follow-up status.' }, 400);
  if (nextFollowUpAt !== null && (typeof nextFollowUpAt !== 'string' || !validCrmDate(nextFollowUpAt))) return c.json({ success: false, error: 'Enter a valid follow-up date.' }, 400);
  if (followUpTime != null && (typeof followUpTime !== 'string' || !validCrmTime(followUpTime) || !nextFollowUpAt)) return c.json({ success: false, error: 'Enter a valid follow-up date and time (IST).' }, 400);
  if (channel !== undefined && (typeof channel !== 'string' || !Object.hasOwn(crmContactChannels, channel))) return c.json({ success: false, error: 'Choose a valid contact method.' }, 400);
  if (ownerId != null && (typeof ownerId !== 'string' || !crmUuid.test(ownerId))) return c.json({ success: false, error: 'Choose a valid lead owner.' }, 400);
  if (expectedUpdatedAt != null && (typeof expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(expectedUpdatedAt)))) return c.json({ success: false, error: 'Reload the lead before saving.' }, 400);
  if (note.length > 2000) return c.json({ success: false, error: 'Notes must be 2,000 characters or fewer.' }, 400);
  try {
    const target = c.req.param('teamId') || '';
    const account = target.startsWith('user:');
    const manual = target.startsWith('manual:');
    const id = account ? target.slice(5) : manual ? target.slice(7) : target;
    if (!crmUuid.test(id)) return c.json({ success: false, error: 'Select a valid lead first.' }, 400);
    const db = new DatabaseService(c.env);
    if (ownerId && !(await db.listCrmOwners()).some(owner => owner.id === ownerId)) {
      return c.json({ success: false, error: 'Select a lead owner with current CRM access.' }, 400);
    }
    const input = { stage, nextFollowUpAt, note, ownerId, followUpTime, channel, expectedUpdatedAt, editionSlug: c.env.EDITION_SLUG || '2026' };
    const result = manual ? await db.updateManualCrmLead(id, c.get('user').id, input)
      : account ? await db.updateHelpdeskUserLead(id, c.get('user').id, input)
        : await db.updateHelpdeskLead(id, c.get('user').id, input);
    return c.json({ success: true, lead: result });
  } catch (error: any) {
    if (error instanceof CrmLeadMoved) return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: error.message || 'Unable to save lead details.' }, 500);
  }
});

helpdeskRouter.get('/payment-options', staffOnly, async (c) => {
  try {
    const config = await new DatabaseService(c.env).getEventConfig(c.env.EDITION_SLUG || '2026');
    if (registrationCutoffReached(config.registration_close_at)) return c.json({ success: true, gateways: [] });
    const gateways = config.public_checkout_enabled === true && Array.isArray(config.enabled_payment_gateways)
      ? config.enabled_payment_gateways.filter((gateway: unknown): gateway is 'razorpay' | 'cashfree' => gateway === 'razorpay' || gateway === 'cashfree')
      : [];
    return c.json({ success: true, gateways });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to load payment options.' }, 500);
  }
});

helpdeskRouter.get('/squads/search', staffOnly, async (c) => {
  const query = (c.req.query('q') || '').trim();
  if (query.length < 2 || query.length > 120) return c.json({ success: false, error: 'Enter at least 2 characters to search.' }, 400);
  try {
    const editionSlug = c.env.EDITION_SLUG || '2026';
    const db = new DatabaseService(c.env);
    const [squads, config] = await Promise.all([db.searchHelpdeskSquads(query, editionSlug), db.getEventConfig(editionSlug).catch(() => null)]);
    c.header('Cache-Control', 'private, no-store');
    return c.json({ success: true, squads: squads.map((team: any) => {
      const quote = !config || c.get('user').impersonation ? null : deskCollectionQuote(team, config);
      const { deferred_coupon_reservation_id, checkout_started_at, spot_registration_surcharge, spot_team_pass_price, spot_team_pass_meals_price, ...display } = team;
      return { ...display, deskCollection: quote && {
        plan: quote.plan, amountSubunits: quote.amountSubunits, currency: quote.currency, closesCashfree: quote.orders.length > 0,
      } };
    }) });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to search squad accounts.' }, 500);
  }
});

helpdeskRouter.post('/desk-collections/prepare', staffOnly, async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const actor = c.get('user');
  if (actor.impersonation) return c.json({ success: false, error: 'Sign in directly to record a desk collection.' }, 403);
  const body = await c.req.json().catch(() => null);
  if (!body || !crmUuid.test(typeof body.teamId === 'string' ? body.teamId : '') ||
    !Number.isSafeInteger(body.amountSubunits) || body.amountSubunits <= 0 ||
    !['team_pass', 'team_pass_meals'].includes(body.plan) || typeof body.currency !== 'string' ||
    typeof body.closeCashfree !== 'boolean') {
    return c.json({ success: false, error: 'Select a squad and confirm the displayed balance.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || '2026';
  try {
    const [teams, config] = await Promise.all([db.searchHelpdeskSquads(body.teamId, edition, 1), db.getEventConfig(edition)]);
    const team = teams.find((row: any) => row.id === body.teamId);
    if (!team) return c.json({ success: false, error: 'Squad not found in this edition.' }, 404);
    const quote = deskCollectionQuote(team, config);
    if (!quote || quote.plan !== body.plan || quote.amountSubunits !== body.amountSubunits || quote.currency !== body.currency ||
      (quote.orders.length > 0) !== body.closeCashfree) {
      return c.json({ success: false, error: 'The squad or its payment options changed. Look it up again before accepting payment.' }, 409);
    }
    if ((await db.getRegistrationCapacity(edition, config)).full || await db.getDiscountReservationForTeam(team.id)) {
      return c.json({ success: false, error: 'Squad capacity or a coupon reservation prevents this collection. Do not collect yet.' }, 409);
    }
    const closedOrders = quote.orders.length ? await closeCashfreeOrdersForDesk(quote.orders, new CashfreeProvider(c.env)) : [];
    const result = await db.prepareExistingSquadCollection({
      teamId: team.id, edition, actorId: actor.id, plan: quote.plan, amountSubunits: quote.amountSubunits, currency: quote.currency, closedOrders,
    });
    if (!result?.success) throw new Error('Desk collection was not confirmed.');
    return c.json({ success: true, message: quote.orders.length
      ? 'Cashfree checkout closed. Ready to collect at the desk; payment is not recorded yet.'
      : 'Ready to collect at the desk; payment is not recorded yet.' });
  } catch (error) {
    if (error instanceof DeskCollectionBlocked) return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: 'Could not verify that the desk collection was prepared. Do not collect yet.' }, 503);
  }
});

helpdeskRouter.post('/payment-links', staffOnly, async (c) => {
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload.' }, 400); }
  const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : '';
  const requestedProvider = body.provider === 'razorpay' || body.provider === 'cashfree' ? body.provider : undefined;
  if (!teamId) return c.json({ success: false, error: 'Select a squad first.' }, 400);

  const db = new DatabaseService(c.env);
  try {
    const matches = await db.searchHelpdeskSquads(teamId, c.env.EDITION_SLUG || '2026', 1);
    const team = matches.find((item: any) => item.id === teamId);
    if (!team) return c.json({ success: false, error: 'Squad not found in this event edition.' }, 404);
    const payments = [...currentRegistrationPayments(team.payments)].sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    if (['confirmed', 'checked_in'].includes(team.status) || payments.some((payment: any) => payment.status === 'success')) {
      return c.json({ success: false, error: 'This squad already has a successful payment.' }, 409);
    }

    const config = await db.getEventConfig(team.edition_slug || c.env.EDITION_SLUG || '2026');
    const closeAt = config.registration_close_at;
    const closed = () => c.json({ success: false, error: checkoutClosedMessage(closeAt) }, 410);
    if (registrationCutoffReached(closeAt)) return closed();
    const gateways = config.public_checkout_enabled === true && Array.isArray(config.enabled_payment_gateways)
      ? config.enabled_payment_gateways.filter((gateway: unknown): gateway is 'razorpay' | 'cashfree' => gateway === 'razorpay' || gateway === 'cashfree')
      : [];
    if (!gateways.length) return c.json({ success: false, error: 'Online checkout is not currently enabled.' }, 403);

    const activeAttempt = payments.find((payment: any) => {
      if (!['created', 'processing'].includes(payment.status)) return false;
      // Links created while local payment simulation was enabled are not valid
      // provider orders. Do not keep recycling them after simulation is turned off.
      return !String(payment.order_id || '').startsWith('cf_sim_')
        && !String(payment.order_id || '').startsWith('order_sim_');
    });
    let provider: 'razorpay' | 'cashfree';
    let orderId: string;
    let amount: number;
    let currency: string;
    if (activeAttempt) {
      if (activeAttempt.provider !== 'razorpay' && activeAttempt.provider !== 'cashfree') {
        return c.json({ success: false, error: 'This squad has an on-site collection pending. Record that collection instead of creating an online link.' }, 409);
      }
      if (requestedProvider && requestedProvider !== activeAttempt.provider) {
        return c.json({ success: false, error: `A ${activeAttempt.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'} payment is already pending. Reuse its order to avoid creating a second charge.` }, 409);
      }
      provider = activeAttempt.provider;
      orderId = activeAttempt.order_id;
      amount = Number(activeAttempt.amount);
      currency = String(activeAttempt.currency || 'INR').toUpperCase();
    } else {
      provider = requestedProvider || gateways[0];
      if (!gateways.includes(provider)) return c.json({ success: false, error: 'The selected payment gateway is not enabled.' }, 403);
      const selectedPlan = getRegistrationPlan(team.registration_plan || team.registration_plan_id || 'team_pass', config.registration_plans);
      if (!payments.length && team.public_checkout_deferred && !selectedPlan) {
        return c.json({ success: false, error: 'This saved plan is no longer available. Confirm the new plan before creating a payment link.' }, 409);
      }
      const originalPrice = Number(team.original_price ?? selectedPlan?.price ?? 0);
      const couponDiscount = Number(team.coupon_discount || 0);
      const amountPaid = Number(team.amount_paid || 0);
      amount = Math.max(0, originalPrice - couponDiscount - amountPaid);
      currency = String(config.currency || 'INR').toUpperCase();
      if (!Number.isFinite(amount) || amount <= 0) return c.json({ success: false, error: 'No valid outstanding payment balance was found.' }, 409);
      const amountSubunits = Math.round(amount * 100);
      if (!Number.isSafeInteger(amountSubunits) || amountSubunits <= 0) return c.json({ success: false, error: 'The outstanding balance is invalid.' }, 409);
      if (registrationCutoffReached(closeAt)) return closed();
      const order = await new PaymentService(c.env).createOrder(provider, {
        orderExpiresAt: closeAt ?? undefined,
        teamId: team.id, teamName: team.team_name, editionSlug: team.edition_slug,
        amount, amountSubunits, currency,
        customer: { name: team.captain_name, email: team.captain_email, phone: team.captain_phone },
      });
      if (provider === 'cashfree' && (!order.paymentSessionId || order.paymentSessionId.startsWith('session_sim_') || order.orderId.startsWith('cf_sim_'))) {
        return c.json({ success: false, error: 'Cashfree did not return a valid checkout session. Confirm local payment simulation is disabled and create a new payment link.' }, 503);
      }
      orderId = order.orderId;
      amount = Number(order.amountSubunits) / 100;
      currency = String(order.currency || currency).toUpperCase();
      await db.createPaymentAttempt({ teamId: team.id, editionSlug: team.edition_slug, provider, orderId, amount, amountSubunits: order.amountSubunits, currency, receipt: `HELP-${String(team.id).slice(0, 8)}`,
        firstAttempt: payments.length === 0 ? { expectedPlan: team.registration_plan || team.registration_plan_id } : undefined });
    }

    if (!Number.isFinite(amount) || amount <= 0) return c.json({ success: false, error: 'The payment order has an invalid amount.' }, 409);
    const randomToken = new Uint8Array(32);
    crypto.getRandomValues(randomToken);
    const tokenValue = Array.from(randomToken, (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (registrationCutoffReached(closeAt)) return closed();
    const expiresAt = new Date(Math.min(Date.now() + 72 * 60 * 60 * 1000, closeAt ? Date.parse(closeAt) : Infinity)).toISOString();
    await db.createHelpdeskPaymentLink({ tokenHash: await sha256(tokenValue), teamId: team.id, orderId, createdBy: c.get('user').id, expiresAt });

    let siteOrigin = c.env.PUBLIC_SITE_URL || ((c.env.ENVIRONMENT || 'development').toLowerCase() !== 'production' ? 'http://localhost:4321' : '');
    try { siteOrigin = new URL(siteOrigin).origin; } catch { return c.json({ success: false, error: 'Set PUBLIC_SITE_URL before generating payment links.' }, 500); }
    const paymentUrl = new URL('/pay', siteOrigin);
    paymentUrl.searchParams.set('token', tokenValue);
    return c.json({ success: true, teamId: team.id, teamName: team.team_name, captainName: team.captain_name, captainPhone: team.captain_phone, provider, orderId, amount, currency, paymentUrl: paymentUrl.toString(), expiresAt });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to create a payment link.' }, 400);
  }
});

helpdeskRouter.get('/payment-links/:token', async (c) => {
  const token = c.req.param('token');
  if (!/^[a-f0-9]{64}$/.test(token)) return c.json({ success: false, error: 'This payment link is invalid.' }, 404);
  const db = new DatabaseService(c.env);
  try {
    const link = await db.getHelpdeskPaymentLink(await sha256(token));
    if (!link || link.revoked_at || new Date(link.expires_at).getTime() <= Date.now()) return c.json({ success: false, error: 'This payment link has expired or is no longer available.' }, 410);
    const [payment, team] = await Promise.all([db.getPayment(link.order_id), db.getTeamById(link.team_id)]);
    if (!payment || !team || payment.team_id !== team.id) return c.json({ success: false, error: 'The payment request could not be found.' }, 404);
    if (payment.status === 'success' || ['confirmed', 'checked_in'].includes(team.status)) return c.json({ success: true, status: 'paid', teamName: team.team_name });
    if (!['created', 'processing'].includes(payment.status) || !['razorpay', 'cashfree'].includes(payment.provider)) return c.json({ success: false, error: 'This payment request is no longer active.' }, 410);

    if (payment.provider === 'cashfree' && (payment.order_id.startsWith('cf_sim_') || payment.order_id.startsWith('order_sim_'))) {
      return c.json({ success: false, error: 'This payment link was created in local simulation and cannot be paid. Ask helpdesk to create a new link.' }, 410);
    }

    const config = await db.getEventConfig(team.edition_slug || c.env.EDITION_SLUG || '2026');
    const payments = new PaymentService(c.env);
    let checkout: any;
    if (payment.provider === 'razorpay') {
      const gatewayOrder = await payments.getRazorpayOrder(payment.order_id);
      if (gatewayOrder.status === 'paid') {
        const result = await db.markPaymentSuccess({ orderId: payment.order_id, capturedAmountSubunits: gatewayOrder.amountPaidSubunits || gatewayOrder.amountSubunits, capturedCurrency: gatewayOrder.currency });
        if (!result.duplicate) await dispatchConfirmationEmailSafe(c.env, db, result.teamId, Number(payment.amount) || 0);
        return c.json({ success: true, status: 'paid', teamName: team.team_name });
      }
      if (!['created', 'attempted'].includes(gatewayOrder.status)) return c.json({ success: false, error: 'This payment attempt has closed. Ask support for a new link.' }, 410);
      if (gatewayOrder.amountSubunits && gatewayOrder.amountSubunits !== payment.amount_subunits) return c.json({ success: false, error: 'Payment amount does not match the squad record.' }, 409);
      checkout = { checkoutKeyId: payments.getRazorpayCheckoutKeyId(), orderId: payment.order_id, amountSubunits: payment.amount_subunits, currency: payment.currency || 'INR' };
    } else {
      const gatewayOrder = await payments.getCashfreeOrder(payment.order_id);
      if (gatewayOrder?.status === 'PAID') {
        const result = await db.markPaymentSuccess({ orderId: payment.order_id, capturedAmountSubunits: gatewayOrder.amount ? Math.round(gatewayOrder.amount * 100) : undefined, capturedCurrency: gatewayOrder.currency || undefined });
        if (!result.duplicate) await dispatchConfirmationEmailSafe(c.env, db, result.teamId, Number(payment.amount) || 0);
        return c.json({ success: true, status: 'paid', teamName: team.team_name });
      }
      if (gatewayOrder?.status !== 'ACTIVE' || !gatewayOrder.paymentSessionId) return c.json({ success: false, error: 'This payment attempt has closed. Ask support for a new link.' }, 410);
      checkout = { paymentSessionId: gatewayOrder.paymentSessionId, orderId: payment.order_id, currency: gatewayOrder.currency || 'INR' };
    }
    if (registrationCutoffReached(config.registration_close_at)) {
      return c.json({ success: false, error: checkoutClosedMessage(config.registration_close_at) }, 410);
    }
    return c.json({ success: true, status: 'pending', teamName: team.team_name, amount: Number(payment.amount), currency: payment.currency || 'INR', provider: payment.provider, checkout });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to load this payment request.' }, 500);
  }
});

helpdeskRouter.post('/cash-payments/:orderId/confirm', staffOnly, async (c) => {
  const orderId = c.req.param('orderId');
  if (orderId?.startsWith('cash_desk_') && c.get('user').impersonation) return c.json({ success: false, error: 'Sign in directly to record a desk collection.' }, 403);
  if (!orderId || !/^(cash|cash_upgrade)_[A-Za-z0-9_-]+$/.test(orderId)) return c.json({ success: false, error: 'Invalid cash receipt reference.' }, 400);
  const body: any = await c.req.json().catch(() => ({}));
  if (orderId.startsWith('cash_desk_') && (body?.received !== true || !['cash', 'upi'].includes(body.method))) {
    return c.json({ success: false, error: 'Confirm that you received the displayed amount first.' }, 400);
  }
  const method = body.method === 'upi' ? 'upi' : 'cash';
  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  if (method === 'upi' && reference.length < 6) return c.json({ success: false, error: 'Enter the UTR number for a UPI payment.' }, 400);
  try {
    const result = await confirmOnSitePaymentWithEmail(c.env, new DatabaseService(c.env), orderId, c.get('user').id, method, reference || undefined);
    return c.json({ ...result, message: result.duplicate ? 'Payment was already confirmed.' : 'Payment recorded and squad confirmed.' });
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Unable to record this collection.' }, 400);
  }
});
