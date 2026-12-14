import { registrationFailure } from '../utils/registration-errors.ts';
import { registrationCutoffReached, checkoutClosedMessage } from '../utils/registration-cutoff.ts';
import { cashfreeOrdersForPlanChange, currentRegistrationPayments, isPlanChangeCaptain, pendingRegistrationPlanOptions, planChangeLocked } from '../services/pending-registration-plan.ts';
import { dispatchConfirmationEmailSafe } from './payments.ts';
import { getRegistrationPlan, getSpotRegistrationPlans } from '../../../shared/registration-plans.ts';
import { areTeamEditsOpen, isEditWindowOpen } from '../utils/edit-windows.ts';
import { accommodationAcknowledgments, accommodationCheckInDate, accommodationConsentVersion, isAccommodationArrivalWindow, outstationOnlyMessage } from '../../../shared/accommodation.ts';
import { isAccommodationEligible } from '../services/database/accommodation.ts';
import { validateSubmissionArtifacts } from '../../../shared/submission-paths.ts';
import { CAPACITY_FULL_MESSAGE } from '../../../shared/registration-capacity.ts';
import { modalConsentEvents, consentEvidence } from '../services/consent.ts';
import { allChoices } from '../../../shared/consent.ts';
import { Hono } from 'hono';
import { DatabaseService } from '../services/supabase.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  SubmitProjectInputSchema,
  SubmitPresentationRankingSchema,
  CreateMentorTicketSchema,
  CreateSquadComplaintSchema,
  UpdateParticipantInputSchema,
  AddParticipantInputSchema,
} from '../types/index.ts';
import { RegisterTeamInputSchema } from '../types/index.ts';
import { PaymentService } from '../services/payment-service.ts';

export const squadRouter = new Hono<{ Bindings: Record<string, string> }>();

// Authenticated squad and event presentation router
squadRouter.use('*', requireAuth(['captain', 'participant', 'admin', 'super_admin', 'judge', 'mentor', 'coordinator', 'volunteer', 'onboarder', 'helpdesk'], { allowStaffGrants: true }));
squadRouter.use('*', async (c, next) => {
  const user = c.get('user');
  if (user.impersonation && user.impersonation.mode !== 'account' && c.req.method !== 'GET' && c.req.method !== 'HEAD' && c.req.method !== 'OPTIONS') {
    return c.json({ success: false, error: 'Changes are disabled in this administrator troubleshooting session.' }, 403);
  }
  await next();
});

const teamSelects = {
  overview: 'id, public_id, team_name, registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_user_id, status, feedback_token, table_number, referral_code, show_in_top_referrers, created_at, finalProgress:submissions(id), documentationProgress:project_documentation_submissions(id), memberProgress:participants(is_captain,confirmation_status)',
  team: 'id, public_id, team_name, registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_user_id, status, table_number, referral_code, show_in_top_referrers, participants(id, name, email, phone, college, college_id, participant_status, organization, job_role, degree, graduation_year, is_captain, checked_in_at, confirmation_status, confirmed_at, same_device_as_captain), payments(status,amount,plan_change_retired_at)',
  payment: 'id, public_id, edition_slug, team_name, registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, checkout_started_at, spot_registration_surcharge, spot_team_pass_price, spot_team_pass_meals_price, status, table_number, captain_name, captain_email, captain_phone, captain_user_id, referral_code, payments(order_id, payment_id, invoice_number, provider, amount, amount_subunits, currency, status, receipt, verified_at, created_at, collection_method, plan_change_retired_at, upgrade_for_plan)',
  submission: 'id, public_id, team_name, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_user_id, status, table_number, referral_code, submissions(*), documentationSubmission:project_documentation_submissions(*)',
} as const;

function displayedPayment(payments: any[] | undefined) {
  const attempts = currentRegistrationPayments(payments);

  // A successful payment confirms the squad permanently. A later abandoned
  // checkout attempt must never make a confirmed squad look unpaid.
  const successfulPayment = attempts.find((payment) => payment.status === 'success');
  if (successfulPayment) return successfulPayment;

  return [...attempts].sort((left, right) =>
    String(right.created_at || '').localeCompare(String(left.created_at || ''))
  )[0];
}

function canIssueReceipt(payment: { status: string; amount: unknown }) {
  return payment.status === 'success' && Number(payment.amount) > 0;
}

async function verifiedPaymentMethod(service: PaymentService, payment: {
  provider: string;
  order_id: string;
  payment_id?: string | null;
  amount: number | string;
  currency?: string | null;
  collection_method?: string | null;
}) {
  if (payment.provider === 'cash_on_site') {
    if (payment.collection_method === 'upi') return 'On-site UPI';
    if (payment.collection_method === 'cash') return 'Cash';
    return;
  }
  if (payment.provider !== 'razorpay' && payment.provider !== 'cashfree') return;
  return service.getCapturedPaymentMethod(payment.provider, {
    orderId: payment.order_id,
    paymentId: payment.payment_id,
    amountSubunits: Math.round(Number(payment.amount) * 100),
    currency: payment.currency || 'INR',
  }).catch(() => undefined);
}

function hasSubmission(record: unknown) {
  return Array.isArray(record) ? record.length > 0 : Boolean(record);
}

function teamPayload(team: any, user: { id: string; email: string; impersonation?: { mode?: string; teamId?: string } }, config?: any, referralStats?: any) {
  const payment = displayedPayment(team.payments);
  const paid = Number(team.amount_paid || 0) > 0 || (team.payments || []).some((item: any) => Number(item.amount || 0) > 0 && ['success', 'refunded'].includes(item.status));
  const paidWithdrawalEnabled = config?.allow_paid_team_withdrawal === true;
  const squadAccess = user.impersonation?.mode !== 'account' && Boolean(user.impersonation);
  const isCaptain = squadAccess || team.captain_user_id === user.id || String(team.captain_email || '').toLowerCase() === user.email.toLowerCase();
  const topReferrerThreshold = Math.max(1, Number(config?.referrals_top_squad_threshold) || 3);
  const rewardEligible = referralStats ? Boolean(referralStats.rewardEligible) : ['confirmed', 'checked_in'].includes(team.status);
  return {
    id: team.id,
    publicId: team.public_id,
    teamName: team.team_name,
    teamEditsEnabled: areTeamEditsOpen(config),
    plan: team.registration_plan || team.registration_plan_id || null,
    problemStatementTitle: team.problem_statement_title,
    solutionMedium: team.solution_medium,
    tableNumber: team.table_number || null,
    captain: {
      name: team.captain_name,
      email: team.captain_email,
      phone: team.captain_phone,
      isMe: squadAccess || team.captain_email === user.email || team.captain_user_id === user.id,
    },
    status: team.status,
    withdrawal: {
      canWithdraw: isCaptain && ['pending_payment', 'confirmed', 'waitlisted'].includes(team.status) && (!paid || paidWithdrawalEnabled),
      paid,
      paidWithdrawalEnabled,
    },
    registrationPlan: team.registration_plan || team.registration_plan_id || null,
    originalPrice: team.original_price ?? null,
    couponDiscount: team.coupon_discount ?? 0,
    amountPaid: team.amount_paid ?? payment?.amount ?? 0,
    referralCode: referralStats?.referralCode || team.referral_code || null,
      referralLink: user.impersonation?.mode === 'account' ? referralStats?.referralLink || null : user.impersonation ? null : referralStats?.referralLink || null,
      paidReferralCount: user.impersonation?.mode === 'account' ? referralStats?.paidReferralCount ?? 0 : user.impersonation ? 0 : referralStats?.paidReferralCount ?? 0,
    rewardEligible,
    topReferrer: rewardEligible && (referralStats?.paidReferralCount ?? 0) >= topReferrerThreshold,
    topReferrerThreshold,
    publicTopReferrersEnabled: config?.public_top_referring_squads_enabled === true,
    showInTopReferrers: team.show_in_top_referrers === true,
    feedbackToken: team.feedback_token,
    participants: team.participants?.map((p: any) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      phone: p.phone,
      college: p.college,
      degree: p.degree,
      participantStatus: p.participant_status || 'student', organization: p.organization || '', jobRole: p.job_role || '', collegeId: p.college_id || undefined,
      graduationYear: p.graduation_year,
      isCaptain: p.is_captain,
      checkedInAt: p.checked_in_at,
      confirmationStatus: p.confirmation_status || 'pending',
      confirmedAt: p.confirmed_at,
    })),
    payment: payment ? {
      orderId: payment.order_id,
      provider: payment.provider,
      amount: payment.amount,
      status: payment.status,
      receipt: payment.receipt,
      verifiedAt: payment.verified_at,
      createdAt: payment.created_at,
    } : null,
    submission: (Array.isArray(team.submissions) ? team.submissions[0] : team.submissions) || undefined,
    ...(team.documentationSubmission !== undefined && {
      documentationSubmission: Array.isArray(team.documentationSubmission) ? team.documentationSubmission[0] || null : team.documentationSubmission || null,
    }),
    ...((team.finalProgress !== undefined || team.submissions !== undefined) && {
      submissionProgress: {
        documentation: hasSubmission(team.documentationProgress ?? team.documentationSubmission),
        finalLinks: hasSubmission(team.finalProgress ?? team.submissions),
      },
    }),
    ...(Array.isArray(team.memberProgress) && {
      pendingConfirmations: team.memberProgress.filter((member: any) => !member.is_captain && member.confirmation_status === 'pending').length,
    }),
  };
}

async function loadWorkspaceTeam(db: DatabaseService, user: { id: string; email: string; impersonation?: { mode?: string; teamId?: string } }, scope: keyof typeof teamSelects) {
  const select = teamSelects[scope];
  try {
    return { team: user.impersonation && user.impersonation.mode !== 'account' ? await db.getTeamForAdminSession(user.impersonation.teamId!, select) as any : await getUserSquad(db, user, select), documentationAvailable: true };
  } catch (error) {
    if (!(error instanceof Error)
      || !select.includes('project_documentation_submissions')
      || !/could not find a relationship.*project_documentation_submissions|relation.*project_documentation_submissions.*does not exist/i.test(error.message)) {
      throw error;
    }
    const withoutDocumentation = select.replace(/, (documentationProgress|documentationSubmission):project_documentation_submissions\([^)]*\)/, '');
    return { team: user.impersonation && user.impersonation.mode !== 'account' ? await db.getTeamForAdminSession(user.impersonation.teamId!, withoutDocumentation) as any : await getUserSquad(db, user, withoutDocumentation), documentationAvailable: false };
  }
}

async function getWorkspaceTeam(c: any, scope: keyof typeof teamSelects) {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';
  const [{ team, documentationAvailable }, config] = await Promise.all([
    loadWorkspaceTeam(db, user, scope),
    db.getEventConfig(editionSlug).catch(() => null),
  ]);
  // The overview is loaded for every signed-in builder, including people who
  // have not registered a squad yet. Treat that as an empty dashboard state;
  // detail workspaces still return 404 when a squad is required.
  if (!team) {
    if (scope === 'overview' || user.impersonation?.mode === 'account') return c.json({ success: true, team: null });
    return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
  }
  const referralStats = user.impersonation && user.impersonation.mode !== 'account' ? null : await db.getSquadReferralStats(team.id, config?.edition_slug || team.edition_slug).catch(() => null);
  const payload = teamPayload(team, user, config, referralStats);
  const checkoutClosed = scope === 'payment' && registrationCutoffReached(config?.registration_close_at);
  const planChangeOptions = scope === 'payment' && !checkoutClosed && isPlanChangeCaptain(team, user)
    ? pendingRegistrationPlanOptions(team, config) : [];
  if (scope === 'payment' && payload.payment?.status === 'success') {
    const payment = displayedPayment(team.payments);
    Object.assign(payload.payment, {
      method: await verifiedPaymentMethod(new PaymentService(c.env), payment),
      invoiceNumber: payment.invoice_number?.startsWith('GMI-VAYU-26-') ? payment.invoice_number : undefined,
    });
  }
  return c.json({
    success: true,
    ...(scope === 'submission' && { documentationAvailable }),
    team: scope === 'payment' ? {
      ...payload,
      payment: payload.payment ?? null,
      hasPaymentReceipt: (team.payments || []).some(canIssueReceipt),
      checkoutClosed,
      planChangeOptions,
      planChangeCancelsCheckout: planChangeOptions.length > 0 && cashfreeOrdersForPlanChange(team).length > 0,
    } : payload,
  });
}

async function getUserSquad(db: DatabaseService, user: any, select: string) {
  if (user.impersonation && user.impersonation.mode !== 'account') return db.getTeamForAdminSession(user.impersonation.teamId, select);
  return db.getTeamForUser(user.id, user.email, select);
}

async function getUserParticipant(db: DatabaseService, user: any) {
  if (!user.impersonation || user.impersonation.mode === 'account') return db.getParticipantForUser(user.id, user.email);
  return db.getCaptainForAdminSession(user.impersonation.teamId);
}

function squadActorId(user: any) {
  return user.impersonation?.mode === 'account' ? user.id : user.impersonation?.adminId || user.id;
}

function rejectScopedMutation(c: any, user: any) {
  const method = c.req.method;
  if (user.impersonation && user.impersonation.mode !== 'account' && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return c.json({ success: false, error: 'This change is unavailable in an administrator troubleshooting session.' }, 403);
  }
  return null;
}

squadRouter.get('/overview', (c) => getWorkspaceTeam(c, 'overview'));
squadRouter.get('/team', (c) => getWorkspaceTeam(c, 'team'));
squadRouter.get('/payment', (c) => getWorkspaceTeam(c, 'payment'));
squadRouter.get('/submission', (c) => getWorkspaceTeam(c, 'submission'));

squadRouter.patch('/payment/plan', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  if (!body || !getRegistrationPlan(body.plan) || !getRegistrationPlan(body.currentPlan)
    || typeof body.expectedPrice !== 'number' || !Number.isSafeInteger(body.expectedPrice) || body.expectedPrice <= 0) {
    return c.json({ success: false, error: 'Select a registration plan and review its price.' }, 400);
  }
  const db = new DatabaseService(c.env);
  try {
    const team = await getUserSquad(db, user, teamSelects.payment);
    if (!team) return c.json({ success: false, error: 'No squad registration was found for this account.' }, 404);
    if (!isPlanChangeCaptain(team, user)) return c.json({ success: false, error: 'Only the squad captain can change the registration plan.' }, 403);
    const config = await db.getEventConfig(team.edition_slug || c.env.EDITION_SLUG || '2026');
    if (registrationCutoffReached(config.registration_close_at)) {
      return c.json({ success: false, error: checkoutClosedMessage(config.registration_close_at) }, 410);
    }
    const options = pendingRegistrationPlanOptions(team, config);
    const currentPlan = team.registration_plan || team.registration_plan_id;
    const orders = cashfreeOrdersForPlanChange(team);
    if (team.status !== 'pending_payment' || Number(team.amount_paid ?? 0) !== 0
      || (currentRegistrationPayments(team.payments).length > 0 && !orders.length)
      || (Array.isArray(team.payments) && !team.payments.length && team.checkout_started_at)) {
      return c.json({ success: false, error: planChangeLocked }, 409);
    }
    if (currentPlan !== body.currentPlan || !options.some(plan => plan.id === body.plan && plan.price === body.expectedPrice)) {
      return c.json({ success: false, error: 'This plan or price is no longer available. Refresh and review your options.' }, 409);
    }
    if (orders.length) {
      if (body.cancelCheckout !== true) {
        return c.json({ success: false, error: 'Confirm that you want to cancel the existing Cashfree checkout.' }, 409);
      }
      if (await db.getDiscountReservationForTeam(team.id)) {
        return c.json({ success: false, error: 'This checkout has a coupon attached. Contact Helpdesk before changing the plan.' }, 409);
      }
      const gateway = new PaymentService(c.env);
      const checked = await Promise.all(orders.map((row: any) => gateway.getCashfreeOrder(row.order_id)));
      for (const [i, order] of checked.entries()) {
        const row = orders[i];
        if (!order || order.orderId !== row.order_id || order.currency !== String(row.currency).toUpperCase()
          || !Number.isSafeInteger(Number(row.amount_subunits)) || Number(row.amount_subunits) <= 0
          || Math.round(order.amount * 100) !== Number(row.amount_subunits)) {
          return c.json({ success: false, error: 'Could not verify the existing Cashfree order. The plan has not changed.' }, 502);
        }
        if (order.status === 'PAID') {
          return c.json({ success: false, error: 'Cashfree shows a completed payment. Check payment status; the plan has not changed.' }, 409);
        }
        if (!['ACTIVE', 'TERMINATED', 'TERMINATION_REQUESTED'].includes(order.status)) {
          return c.json({ success: false, error: 'The old Cashfree order could not be confirmed cancelled. Contact Helpdesk before changing the plan.' }, 409);
        }
      }
      const states = await Promise.all(checked.map(order => order!.status === 'ACTIVE'
        ? gateway.terminateCashfreeOrder(order!.orderId) : order!.status));
      if (states.some(status => status === 'PAID')) {
        return c.json({ success: false, error: 'Cashfree shows a completed payment. Check payment status; the plan has not changed.' }, 409);
      }
      if (!states.every(status => status === 'TERMINATED')) {
        return c.json({ success: false, cancellationPending: true }, 202);
      }
    }
    await db.changePendingRegistrationPlan({
      teamId: team.id, actorId: user.id, actorEmail: user.email, currentPlan, plan: body.plan, expectedPrice: body.expectedPrice,
      cancelledCashfreeOrderIds: orders.map((order: any) => order.order_id),
    });
    return c.json({ success: true });
  } catch (error: any) {
    if (error?.code === '42501') return c.json({ success: false, error: 'Only the squad captain can change the registration plan.' }, 403);
    if (error?.code === '23514') return c.json({ success: false, error: error.message }, 409);
    return c.json({ success: false, error: 'Could not confirm your plan change. Check payment details before trying again.' }, 503);
  }
});


squadRouter.post('/withdraw', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const team = await getUserSquad(db, user, 'id,captain_user_id,captain_email');
  if (!team) return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
  if ((!user.impersonation || user.impersonation.mode === 'account') && team.captain_user_id !== user.id && String(team.captain_email || '').toLowerCase() !== user.email.toLowerCase()) {
    return c.json({ success: false, error: 'Only the squad captain can withdraw this squad.' }, 403);
  }
  try {
    const result = await db.withdrawTeam(team.id, squadActorId(user));
    return c.json(result);
  } catch (err: any) {
    const message = String(err?.message || 'Unable to withdraw squad.');
    const status = /only the squad captain|builder account/i.test(message) ? 403 : 409;
    return c.json({ success: false, error: message }, status);
  }
});

squadRouter.patch('/referral-preference', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ success: false, error: 'Malformed JSON payload' }, 400); }
  if (typeof body.showInTopReferrers !== 'boolean') return c.json({ success: false, error: 'showInTopReferrers must be true or false' }, 400);
  const team = await getUserSquad(db, user, 'id,edition_slug,registration_plan');
  if (!team) return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
  try {
    const preference = await db.setSquadPublicReferralPreference(team.id, body.showInTopReferrers);
    return c.json({ success: true, showInTopReferrers: preference.show_in_top_referrers });
  } catch (err: any) {
    const status = /registration and payment/i.test(err?.message || '') ? 403 : 400;
    return c.json({ success: false, error: err.message }, status);
  }
});

// Loaded only when the captain opens the gateway picker. Keeping this separate
// avoids adding event-config reads to every Payment Status page load.
squadRouter.get('/payment/gateways', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const team = await getUserSquad(db, user,
    'id, edition_slug, status, payments(provider, status, created_at)'
  );
  if (!team) return c.json({ success: false, error: 'No squad registration was found for this account.' }, 404);
  if (['confirmed', 'checked_in'].includes(team.status) || (team.payments || []).some((payment: any) => payment.status === 'success')) {
    return c.json({ success: true, gateways: [], locked: true });
  }
  const config = await db.getEventConfig(team.edition_slug || c.env.EDITION_SLUG || '2026');
  if (registrationCutoffReached(config.registration_close_at)) {
    return c.json({ success: false, error: checkoutClosedMessage(config.registration_close_at) }, 410);
  }
  const gateways = config.public_checkout_enabled === true && Array.isArray(config.enabled_payment_gateways)
    ? config.enabled_payment_gateways.filter((gateway: unknown) => gateway === 'razorpay' || gateway === 'cashfree')
    : [];
  return c.json({ success: true, gateways, locked: false });
});

/** Check an existing online payment without opening or replacing checkout. */
squadRouter.post('/payment/reconcile', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  try {
    const team = await getUserSquad(db, user, 'id, status, payments(order_id, provider, amount, amount_subunits, currency, status, created_at, plan_change_retired_at)');
    if (!team) return c.json({ success: false, error: 'No squad registration was found for this account.' }, 404);

    const records = team.payments || [];
    if (['confirmed', 'checked_in'].includes(team.status) || records.some((row: any) => row.status === 'success')) {
      return c.json({ success: true, status: 'confirmed' });
    }

    const current = displayedPayment(records);
    if (!current?.order_id || !['razorpay', 'cashfree'].includes(current.provider)
      || !(['created', 'processing'].includes(current.status) || (current.provider === 'cashfree' && current.status === 'failed'))) {
      return c.json({ success: true, status: 'pending_payment' });
    }
    const expected = current.amount_subunits == null
      ? Math.round(Number(current.amount) * 100) : Number(current.amount_subunits);
    const currency = String(current.currency || '').toUpperCase();
    if (!Number.isSafeInteger(expected) || expected <= 0 || !/^[A-Z]{3}$/.test(currency)) {
      return c.json({ success: false, error: 'The stored payment details could not be verified.' }, 409);
    }

    // Always look up the existing order selected by the server. This path
    // never creates orders, redirects to checkout, or uses client payment data.
    const service = new PaymentService(c.env);
    if (current.provider === 'razorpay') {
      const order = await service.getRazorpayOrder(current.order_id);
      if (order.status !== 'paid') return c.json({ success: true, status: 'pending_payment' });
      if (order.orderId !== current.order_id || order.reportedCurrency?.toUpperCase() !== currency
        || order.amountSubunits !== expected || order.amountPaidSubunits !== expected) {
        return c.json({ success: false, error: 'The payment gateway details did not match this order.' }, 409);
      }
    } else {
      const order = await service.getCashfreeOrder(current.order_id);
      if (!order) return c.json({ success: false, error: 'Could not verify this payment with its gateway.' }, 502);
      if (order.status !== 'PAID') return c.json({ success: true, status: 'pending_payment' });
      if (order.orderId !== current.order_id || order.currency.toUpperCase() !== currency
        || Math.round(order.amount * 100) !== expected) {
        return c.json({ success: false, error: 'The payment gateway details did not match this order.' }, 409);
      }
    }

    const result = await db.markPaymentSuccess({
      orderId: current.order_id, capturedAmountSubunits: expected, capturedCurrency: currency,
    });
    if (!result.duplicate) await dispatchConfirmationEmailSafe(c.env, db, result.teamId, expected / 100);
    return c.json({ success: true, status: 'confirmed' });
  } catch {
    return c.json({ success: false, error: 'Could not verify this payment. Please try again.' }, 502);
  }
});

/** Reopen an unpaid online checkout for the signed-in squad. Reusable orders
 * stay attached to the same payment record to avoid multiple payable orders. */
squadRouter.post('/payment/retry', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const team = await getUserSquad(db, user,
    'id, edition_slug, team_name, captain_user_id, captain_name, captain_email, captain_phone, status, registration_plan, registration_plan_id, public_checkout_deferred, original_price, coupon_discount, amount_paid, payments(order_id, provider, amount, amount_subunits, currency, status, receipt, created_at, plan_change_retired_at)'
  );

  if (!team) return c.json({ success: false, error: 'No squad registration was found for this account.' }, 404);
  if (['confirmed', 'checked_in'].includes(team.status)) {
    return c.json({ success: false, error: 'This squad payment is already confirmed.' }, 409);
  }

  const payments = [...currentRegistrationPayments(team.payments)].sort((left: any, right: any) =>
    String(right.created_at || '').localeCompare(String(left.created_at || ''))
  );
  if (payments.some((payment: any) => payment.status === 'success')) {
    return c.json({ success: false, error: 'A successful squad payment already exists.' }, 409);
  }

  const current = payments[0];
  const editionSlug = team.edition_slug || c.env.EDITION_SLUG || '2026';
  const config = await db.getEventConfig(editionSlug);
  const closeAt = config.registration_close_at;
  const closed = () => c.json({ success: false, error: checkoutClosedMessage(closeAt) }, 410);
  if (registrationCutoffReached(closeAt)) return closed();
  // At capacity only the signed-in captain of the exact squad created by
  // the single-use grant may open or retry that squad's checkout.
  if ((await db.getRegistrationCapacity(editionSlug, config)).full) {
    let approved = false;
    if (!user.impersonation && team.captain_user_id === user.id) {
      try { approved = (await db.waitlistCaptainGrants(editionSlug, user.id, team.id)).length === 1; }
      catch { return c.json({ success: false, error: 'Could not verify waitlist checkout access.' }, 503); }
    }
    if (!approved) return c.json({ success: false, error: CAPACITY_FULL_MESSAGE, full: true }, 409);
    if (team.status !== 'pending_payment' || config.status !== 'REGISTRATION_OPEN'
      || (config.registration_open_at && Date.now() < Date.parse(config.registration_open_at))) return closed();
  }
  let requestedProvider: 'razorpay' | 'cashfree' | undefined;
  try {
    const body = await c.req.json<{ provider?: unknown }>();
    if (body.provider === 'razorpay' || body.provider === 'cashfree') requestedProvider = body.provider;
    else if (body.provider !== undefined) return c.json({ success: false, error: 'Unsupported payment gateway.' }, 400);
  } catch {
    // An empty body means continue with the current provider.
  }
  if (!current) {
    if (!requestedProvider) return c.json({ success: false, error: 'Choose a payment gateway to continue.' }, 400);
    const enabledGateways = Array.isArray(config.enabled_payment_gateways) ? config.enabled_payment_gateways : [];
    if (config.public_checkout_enabled !== true || !enabledGateways.includes(requestedProvider)) {
      return c.json({ success: false, error: `${requestedProvider === 'razorpay' ? 'Razorpay' : 'Cashfree'} checkout is not currently enabled by event administration.` }, 403);
    }
    const selectedPlan = getRegistrationPlan(team.registration_plan || team.registration_plan_id, config.registration_plans);
    if (team.public_checkout_deferred && !selectedPlan) {
      return c.json({ success: false, error: 'This plan is no longer available. Change plans before paying, or contact Helpdesk for a coupon.' }, 409);
    }
    const originalPrice = Number(team.original_price ?? selectedPlan?.price ?? 0);
    const amount = originalPrice - Number(team.coupon_discount || 0) - Number(team.amount_paid || 0);
    const amountSubunits = Math.round(amount * 100);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(amountSubunits) || amountSubunits <= 0) {
      return c.json({ success: false, error: 'The stored payment amount is invalid. Contact event administration.' }, 409);
    }
    try {
      if (registrationCutoffReached(closeAt)) return closed();
      const order = await new PaymentService(c.env).createOrder(requestedProvider, {
        teamId: team.id, teamName: team.team_name,
        editionSlug: team.edition_slug || c.env.EDITION_SLUG || '2026',
        amount, amountSubunits, currency: String(config.currency || 'INR').toUpperCase(),
        orderExpiresAt: closeAt ?? undefined,
        customer: { name: team.captain_name, email: team.captain_email, phone: team.captain_phone },
      });
      await db.createPaymentAttempt({
        teamId: team.id, editionSlug: team.edition_slug || c.env.EDITION_SLUG || '2026',
        provider: requestedProvider, orderId: order.orderId, amount,
        amountSubunits: order.amountSubunits, currency: order.currency || config.currency || 'INR',
        receipt: `RCPT-${String(team.id).slice(0, 8)}`,
        firstAttempt: { expectedPlan: team.registration_plan || team.registration_plan_id },
      });
      if (registrationCutoffReached(closeAt)) return closed();
      return c.json({ success: true, status: 'pending_payment', payment: {
        provider: requestedProvider, orderId: order.orderId, paymentSessionId: order.paymentSessionId,
        checkoutKeyId: order.checkoutKeyId, amountSubunits: order.amountSubunits, amount,
        currency: order.currency || config.currency || 'INR',
        customer: requestedProvider === 'razorpay' ? { name: team.captain_name, email: team.captain_email, phone: team.captain_phone } : undefined,
      } }, 201);
    } catch (error: any) {
      return c.json({ success: false, error: error.message || 'Unable to start payment checkout.' }, 502);
    }
  }
  if (current.provider === 'cash_on_site' && String(current.order_id).startsWith('cash_desk_')) {
    return c.json({ success: false, error: 'Your squad has switched to desk collection. Contact Helpdesk to complete payment.' }, 409);
  }
  const targetProvider = requestedProvider || current.provider;
  if (targetProvider !== 'cashfree' && targetProvider !== 'razorpay') {
    return c.json({ success: false, error: 'Online retry is available only for Razorpay or Cashfree payments.' }, 400);
  }

  const enabledGateways = Array.isArray(config.enabled_payment_gateways) ? config.enabled_payment_gateways : [];
  if (config.public_checkout_enabled !== true || !enabledGateways.includes(targetProvider)) {
    return c.json({ success: false, error: `${targetProvider === 'razorpay' ? 'Razorpay' : 'Cashfree'} checkout is not currently enabled by event administration.` }, 403);
  }

  const paymentService = new PaymentService(c.env);
  try {
    const targetPayment = payments.find((payment: any) => payment.provider === targetProvider);
    const amount = Number(current.amount);

    // SECURITY FIX #1 & #8: Validate number and prevent overflow
    if (!Number.isFinite(amount) || amount <= 0) {
      return c.json({ success: false, error: 'The stored payment amount is invalid. Contact event administration.' }, 409);
    }

    const amountSubunits = current.amount_subunits ? Number(current.amount_subunits) : (() => {
      const subunits = Math.round(amount * 100);
      if (!Number.isSafeInteger(subunits)) {
        throw new Error('Amount overflow when converting to subunits');
      }
      return subunits;
    })();

    if (!Number.isInteger(amountSubunits) || amountSubunits <= 0) {
      return c.json({ success: false, error: 'The stored payment amount is invalid. Contact event administration.' }, 409);
    }

    const currency = String(current.currency || 'INR').toUpperCase();

    if (targetProvider === 'razorpay' && targetPayment) {
      const existingOrder = await paymentService.getRazorpayOrder(targetPayment.order_id);

      // SECURITY FIX #1 & #8: Safe conversion
      const expectedAmount = targetPayment.amount_subunits ? Number(targetPayment.amount_subunits) : (() => {
        const amt = Number(targetPayment.amount);
        if (!Number.isFinite(amt)) {
          throw new Error('Invalid target payment amount');
        }
        const subunits = Math.round(amt * 100);
        if (!Number.isSafeInteger(subunits)) {
          throw new Error('Target amount overflow');
        }
        return subunits;
      })();

      const expectedCurrency = String(targetPayment.currency || 'INR').toUpperCase();
      if (existingOrder.amountSubunits && existingOrder.amountSubunits !== expectedAmount) {
        return c.json({ success: false, error: 'The Razorpay order amount does not match the stored payment.' }, 409);
      }
      if (existingOrder.currency.toUpperCase() !== expectedCurrency) {
        return c.json({ success: false, error: 'The Razorpay order currency does not match the stored payment.' }, 409);
      }
      if (existingOrder.status === 'paid') {
        const paymentResult = await db.markPaymentSuccess({
          orderId: targetPayment.order_id,
          capturedAmountSubunits: existingOrder.amountPaidSubunits || existingOrder.amountSubunits,
          capturedCurrency: existingOrder.currency,
        });
        if (!paymentResult.duplicate) await dispatchConfirmationEmailSafe(c.env, db, team.id, Number(targetPayment.amount));
        return c.json({ success: true, status: 'confirmed', alreadyPaid: true });
      }
      if (existingOrder.status !== 'created' && existingOrder.status !== 'attempted') {
        return c.json({ success: false, error: `Razorpay order cannot be resumed from status ${existingOrder.status}.` }, 409);
      }
      if (registrationCutoffReached(closeAt)) return closed();
      const checkoutKeyId = paymentService.getRazorpayCheckoutKeyId();
      if (!checkoutKeyId) throw new Error('Razorpay checkout key is not configured.');
      return c.json({
        success: true,
        status: 'pending_payment',
        payment: {
          provider: 'razorpay',
          orderId: targetPayment.order_id,
          checkoutKeyId,
          amountSubunits: expectedAmount,
          amount: Number(targetPayment.amount),
          currency: expectedCurrency,
          customer: { name: team.captain_name, email: team.captain_email, phone: team.captain_phone },
          reused: true,
        },
      });
    }

    if (targetProvider === 'cashfree' && targetPayment) {
      const existingOrder = await paymentService.getCashfreeOrder(targetPayment.order_id);
      if (existingOrder?.status === 'PAID') {
      const paymentResult = await db.markPaymentSuccess({
        orderId: targetPayment.order_id,
        capturedAmountSubunits: existingOrder.amount ? Math.round(existingOrder.amount * 100) : undefined,
        capturedCurrency: existingOrder.currency || undefined,
      });
      if (!paymentResult.duplicate) await dispatchConfirmationEmailSafe(c.env, db, team.id, Number(targetPayment.amount));
      return c.json({ success: true, status: 'confirmed', alreadyPaid: true });
      }

      if (existingOrder?.status === 'TERMINATION_REQUESTED') {
        return c.json({ success: false, error: 'Cashfree is finishing cancellation of this checkout. Wait for confirmation before trying again.' }, 409);
      }
      if (existingOrder?.status === 'ACTIVE' && existingOrder.paymentSessionId && existingOrder.paymentMethods === 'upi') {
        if (registrationCutoffReached(closeAt)) return closed();
        return c.json({
          success: true,
          status: 'pending_payment',
          payment: {
            provider: 'cashfree',
            orderId: targetPayment.order_id,
            paymentSessionId: existingOrder.paymentSessionId,
            amount: Number(targetPayment.amount),
            currency: targetPayment.currency || 'INR',
            reused: true,
          },
        });
      }
    }

    if (registrationCutoffReached(closeAt)) return closed();
    const order = await paymentService.createOrder(targetProvider, {
      orderExpiresAt: closeAt ?? undefined,
      teamId: team.id,
      teamName: team.team_name,
      editionSlug: team.edition_slug || c.env.EDITION_SLUG || '2026',
      amount,
      amountSubunits,
      currency,
      customer: {
        name: team.captain_name,
        email: team.captain_email,
        phone: team.captain_phone,
      },
    });

    await db.createPaymentAttempt({
      teamId: team.id,
      editionSlug: team.edition_slug || c.env.EDITION_SLUG || '2026',
      provider: targetProvider,
      orderId: order.orderId,
      amount,
      amountSubunits: order.amountSubunits,
      currency: order.currency || currency,
      receipt: current.receipt || `RCPT-${String(team.id).slice(0, 8)}`,
    });
    const reservedCoupon = await db.getDiscountReservationForTeam(team.id);
    if (reservedCoupon && targetPayment) {
      if (reservedCoupon.status === 'reserved') await db.attachDiscountReservationToPayment(targetPayment.order_id, order.orderId);
      else await db.cloneDiscountReservationForPayment(team.id, targetPayment.order_id, order.orderId);
    }

    if (registrationCutoffReached(closeAt)) return closed();
    return c.json({
      success: true,
      status: 'pending_payment',
      payment: {
          provider: targetProvider,
          orderId: order.orderId,
          paymentSessionId: order.paymentSessionId,
          checkoutKeyId: order.checkoutKeyId,
          amountSubunits: order.amountSubunits,
          amount,
          currency: order.currency || currency,
          customer: targetProvider === 'razorpay' ? { name: team.captain_name, email: team.captain_email, phone: team.captain_phone } : undefined,
        reused: false,
      },
    }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Unable to restart online checkout.' }, 502);
  }
});

/** Complete a desk-issued spot registration. Only the captain account created
 * by an onboarder can bypass the public registration window or select cash. */
squadRouter.post('/spot-register', async (c) => {
  const user = c.get('user');
  if (user.impersonation && user.impersonation.mode !== 'account') return c.json({ success: false, error: 'Squad registration is unavailable in admin troubleshooting.' }, 403);
  const parsed = RegisterTeamInputSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ success: false, error: 'Validation failed', details: parsed.error.flatten() }, 400);
  const input = parsed.data;
  const evidence = await consentEvidence(c.req.raw.headers, c.env.CONSENT_HASH_SALT);
  const db = new DatabaseService(c.env);
  const profile = await db.getProfile(user.id);
  if (!profile?.spot_registration_authorized) return c.json({ success: false, error: 'This account has not been authorized for on-site registration.' }, 403);
  const config = await db.getEventConfig(input.editionSlug);
  if ((await db.getRegistrationCapacity(input.editionSlug, config)).full) {
    return c.json({ success: false, error: CAPACITY_FULL_MESSAGE }, 409);
  }
  if (!config.spot_registration_enabled) return c.json({ success: false, error: 'On-site registration is not currently enabled.' }, 403);
  if (input.participants.some((participant) => participant.isCaptain && participant.email !== user.email)) {
    return c.json({ success: false, error: 'The signed-in desk-issued captain must remain the squad captain.' }, 403);
  }
  if (input.participants.length < config.min_team_size || input.participants.length > config.max_team_size) {
    return c.json({ success: false, error: `Squad size must be between ${config.min_team_size} and ${config.max_team_size} members.` }, 400);
  }
  const plans = getSpotRegistrationPlans(config);
  const teamPass = plans.find(plan => plan.id === 'team_pass');
  const meals = plans.find(plan => plan.id === 'team_pass_meals');
  const selectedPlan = plans.find(plan => plan.id === input.plan);
  if (!teamPass || !meals || !selectedPlan) return c.json({ success: false, error: 'Select an available spot registration plan.' }, 400);
  const fee = selectedPlan.price;
  if (input.expectedPrice !== fee) return c.json({ success: false, error: 'Spot prices changed. Refresh and review the prices before continuing.' }, 409);
  const mode = config.spot_registration_payment_mode || 'both';
  const requestedProvider = input.preferredProvider;
  if (requestedProvider === 'cash_on_site' && !['cash', 'both'].includes(mode)) return c.json({ success: false, error: 'Cash payment is not enabled for on-site registration.' }, 403);
  if (requestedProvider !== 'cash_on_site' && fee > 0 && !['portal', 'both'].includes(mode)) return c.json({ success: false, error: 'Portal payment is not enabled for on-site registration.' }, 403);
  if (requestedProvider !== 'cash_on_site' && (
    !['razorpay', 'cashfree'].includes(requestedProvider) || config.public_checkout_enabled !== true
    || !config.enabled_payment_gateways?.includes(requestedProvider)
  )) return c.json({ success: false, error: 'The selected online payment gateway is not enabled.' }, 403);
  const captain = input.participants.find((participant) => participant.isCaptain)!;
  let orderResult: any;
  let registered = false;
  try {
    orderResult = requestedProvider === 'cash_on_site'
      ? { orderId: `cash_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, amountSubunits: Math.round(fee * 100) }
      : await new PaymentService(c.env).createOrder(requestedProvider, { teamId: `spot_draft_${Date.now()}`, teamName: input.teamName, editionSlug: input.editionSlug, amount: fee, amountSubunits: Math.round(fee * 100), currency: config.currency || 'INR', customer: { name: captain.name, email: captain.email!, phone: captain.phone! } });
    const result = await db.createTeamAtomic({
      editionSlug: input.editionSlug, teamName: input.teamName, problemStatement: input.problemStatementTitle, solutionMedium: input.solutionMedium,
      captainName: captain.name, captainEmail: captain.email!, captainPhone: captain.phone!, captainConsent: input.captainConsent,
      participants: input.participants.map((participant) => ({ name: participant.name, email: participant.email, phone: participant.phone, participant_status: participant.participantStatus, organization: participant.organization, job_role: participant.jobRole, college_id: participant.collegeId || undefined, college: participant.college, degree: participant.degree, graduation_year: participant.graduationYear, is_captain: participant.isCaptain })),
      fee, orderId: orderResult?.orderId || null, provider: requestedProvider, isSpotRegistration: true,
      plan: selectedPlan.id, spotPrices: { teamPass: teamPass.price, meals: meals.price, surcharge: selectedPlan.surcharge },
    });
    registered = true;
    await db.recordConsentEvents(modalConsentEvents(captain.email!, input.editionSlug, input.consents, 'self_web', evidence, user.id));
    const memberLinks = await db.confirmations().initialize(result.team_id, captain.email!, evidence);
    c.header('Cache-Control', 'no-store');
    return c.json({ success: true, memberLinks, teamId: result.team_id, teamName: input.teamName, status: result.status, payment: { required: fee > 0, fee, plan: selectedPlan, feeUnit: 'per_team', currency: config.currency || 'INR', provider: requestedProvider, orderId: orderResult?.orderId, amountSubunits: orderResult?.amountSubunits, paymentSessionId: orderResult?.paymentSessionId, checkoutKeyId: orderResult?.checkoutKeyId, status: fee > 0 ? 'unpaid' : 'paid' } }, 201);
  } catch (err) {
    const failure = registrationFailure(err, 'spot', registered);
    return c.json(failure.body, failure.status);
  }
});

/** A personal, opaque check-in credential for the signed-in builder. */
squadRouter.get('/checkin-pass', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  try {
    const participant = user.impersonation?.mode === 'account'
      ? await db.getCheckinPassForUser(user.email, user.id)
      : user.impersonation ? await getUserParticipant(db, user) : await db.getCheckinPassForUser(user.email, user.id);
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
    const registrationPlan = (participant.teams as any)?.registration_plan || (participant.teams as any)?.registration_plan_id || null;
    const configuredItems = await db.getRedemptionItems(c.env.EDITION_SLUG || '2026');
    return c.json({
      success: true,
      pass: {
        token: participant.checkin_token,
        name: participant.name,
        checkedInAt: participant.checked_in_at,
        teamName: (participant.teams as any)?.team_name || null,
        plan: (participant.teams as any)?.registration_plan || (participant.teams as any)?.registration_plan_id || null,
        mealEntitlement: registrationPlan === 'team_pass_meals' ? configuredItems.filter((item: any) => item.category === 'meal').map((item: any) => item.key) : [],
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

  const team = await getUserSquad(db, user, '*, participants(*), payments(*), submissions(*)');
  if (!team) {
    return c.json(
      {
        success: false,
        error: 'No squad registration found for your account. You can register your team from the home page.',
      },
      404
    );
  }

  const config = await db.getEventConfig(team.edition_slug || c.env.EDITION_SLUG || '2026').catch(() => null);
  const payment = displayedPayment(team.payments);
  return c.json({
    success: true,
    team: {
      id: team.id,
      publicId: team.public_id,
      teamName: team.team_name,
      teamEditsEnabled: areTeamEditsOpen(config),
      problemStatementTitle: team.problem_statement_title,
      solutionMedium: team.solution_medium,
      captain: {
        name: team.captain_name,
        email: team.captain_email,
        phone: team.captain_phone,
      isMe: (user.impersonation?.mode !== 'account' && Boolean(user.impersonation)) || team.captain_email === user.email || team.captain_user_id === user.id,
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
        participantStatus: p.participant_status || 'student', organization: p.organization || '', jobRole: p.job_role || '', collegeId: p.college_id || undefined,
      graduationYear: p.graduation_year,
        isCaptain: p.is_captain,
        checkedInAt: p.checked_in_at,
      confirmationStatus: p.confirmation_status || 'pending',
      confirmedAt: p.confirmed_at,
      })),
      payment: payment
        ? {
          orderId: payment.order_id,
          provider: payment.provider,
          amount: payment.amount,
          status: payment.status,
          receipt: payment.receipt,
          verifiedAt: payment.verified_at,
        }
        : null,
      submission: (Array.isArray(team.submissions) ? team.submissions[0] : team.submissions) || null,
      createdAt: team.created_at,
    },
  });
});

/**
 * Submit or update project deliverables
 * POST /api/squad/submit-project
 */
squadRouter.post('/submit-project', requireAuth(['captain', 'admin', 'super_admin', 'participant']), async (c) => {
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
        details: parseResult.error.issues.map((e) => ({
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
  const team = await getUserSquad(db, user, 'id, solution_medium');
  if (!team || (team.id !== input.teamId && user.role !== 'admin' && user.role !== 'super_admin')) {
    return c.json(
      {
        success: false,
        error: 'Forbidden: You can only submit deliverables for your own squad.',
      },
      403
    );
  }

  const artifactErrors = validateSubmissionArtifacts(team.solution_medium, input);
  if (artifactErrors.length) {
    return c.json({ success: false, error: artifactErrors.join(' ') }, 400);
  }

  try {
    const submission = await db.submitProject(team.id, editionSlug, input);
    return c.json({
      success: true,
      message: 'Project deliverables submitted successfully!',
      submission,
    });
  } catch (err: any) {
    const message = err.message || 'Unable to submit project deliverables.';
    if (/Deliverable submissions? (?:are closed|has not opened yet)|submission (?:window has not opened yet|deadline has passed)/i.test(message)) {
      return c.json({ success: false, error: message }, 409);
    }
    console.error('[SquadRoute] Submission error:', message);
    return c.json({ success: false, error: message }, 500);
  }
});

/** First-phase project documentation link submission. */
squadRouter.post('/submit-documentation', requireAuth(['captain', 'admin', 'super_admin', 'participant']), async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null) as any;
  if (!body || typeof body.teamId !== 'string' || typeof body.documentationUrl !== 'string') {
    return c.json({ success: false, error: 'Squad and documentation URL are required.' }, 400);
  }
  const documentationUrl = body.documentationUrl.trim();
  if (documentationUrl.length > 2000) return c.json({ success: false, error: 'Documentation URL must be 2,000 characters or fewer.' }, 400);
  try {
    const parsedUrl = new URL(documentationUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Use a public http or https documentation URL.');
  } catch (error: any) {
    return c.json({ success: false, error: error.message || 'Enter a valid documentation URL.' }, 400);
  }
  const db = new DatabaseService(c.env);
  const team = await getUserSquad(db, user, 'id');
  if (!team || (team.id !== body.teamId && user.role !== 'admin' && user.role !== 'super_admin')) {
    return c.json({ success: false, error: 'You can only submit documentation for your own squad.' }, 403);
  }
  try {
    const documentationSubmission = await db.submitProjectDocumentation(team.id, c.env.EDITION_SLUG || '2026', documentationUrl);
    return c.json({ success: true, message: 'Project documentation link submitted.', documentationSubmission });
  } catch (error: any) {
    const status = /window has not (?:been scheduled|opened)|deadline has passed|window is closed/i.test(error.message || '') ? 409 : 500;
    return c.json({ success: false, error: error.message || 'Unable to submit documentation link.' }, status);
  }
});

/**
 * GET /api/squad/presentation/active
 * Returns current presenting team details (only active one) and participant's ranking status.
 */
squadRouter.get('/presentation/active', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const data = await db.getActivePresentation(user.id, user.email, editionSlug, user.impersonation?.mode === 'account' ? undefined : user.impersonation?.teamId);
    return c.json({ success: true, ...data });
  } catch (err: any) {
    console.error('[SquadRoute] Error fetching active presentation:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/squad/presentation/rank
 * Participant casts confidential ballot for the active presentation
 */
squadRouter.post('/presentation/rank', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parseResult = SubmitPresentationRankingSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json(
      {
        success: false,
        error: 'Validation failed',
        details: parseResult.error.issues.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
      400
    );
  }

  try {
    const result = await db.submitParticipantPresentationRanking({
      userId: squadActorId(user),
      userEmail: user.email,
      editionSlug,
      stageId: parseResult.data.stageId,
      presentingTeamId: parseResult.data.presentingTeamId,
      scores: parseResult.data.scores,
      feedback: parseResult.data.feedback,
    });
    return c.json({
      message: 'Your confidential ballot has been recorded.',
      ...result,
    });
  } catch (err: any) {
    console.error('[SquadRoute] Ranking error:', err.message);
    const msg = err.message || 'Unable to record ballot';
    if (msg.startsWith('The presentation changed.')) return c.json({ success: false, code: 'PRESENTATION_CHANGED', error: msg }, 409);
    const isForbidden = msg.includes('cannot rank') || msg.includes('Only participants') || msg.includes('No presentation');
    return c.json({ success: false, error: msg }, isForbidden ? 403 : 500);
  }
});

/**
 * GET /api/squad/presentation/results
 * Returns final aggregated scores only when published by admin.
 * Zero voter identities or individual ballots revealed.
 */
squadRouter.get('/presentation/results', async (c) => {
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const data = await db.getPublishedPresentationResults(editionSlug);
    return c.json({ success: true, ...data });
  } catch (err: any) {
    console.error('[SquadRoute] Error fetching presentation results:', err.message);
    return c.json({ success: false, error: err.message }, 500);
  }
});

squadRouter.get('/project-report', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || '2026';
  try {
    const team = await getUserSquad(db, user, 'id, edition_slug');
    if (!team || team.edition_slug !== edition) return c.json({ report: null });
    const report = await db.projectReportOperation({
      p_edition: edition,
      p_action: 'read',
      p_actor: squadActorId(user),
      p_email: user.email.trim().toLowerCase(),
      p_team: team.id,
    });
    return c.json({ report });
  } catch (error) {
    console.error('[ProjectReports] Squad read failed:', error);
    return c.json({ error: 'Could not load the project report.' }, 500);
  }
});

/**
 * GET /api/squad/feedback
 * Returns constructive judge feedback immediately after official results are published.
 * Restricted strictly to squad's own authenticated members.
 */
squadRouter.get('/feedback', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const team = await getUserSquad(db, user, 'id');
    if (!team) {
      return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
    }

    const result = await db.getSquadFeedback(team.id, user.id, editionSlug);
    if (!result.gateOpen) {
      return c.json(
        {
          success: false,
          gateClosed: true,
          message: result.message,
        },
        403
      );
    }

    return c.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    console.error('[SquadRoute] Error retrieving feedback:', err.message);
    const isDenied = err.message.includes('Access denied');
    return c.json({ success: false, error: err.message }, isDenied ? 403 : 500);
  }
});

/**
 * POST /api/squad/tickets
 * Creates an urgent mentor dispatch / help ticket
 */
squadRouter.post('/tickets', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const team = await getUserSquad(db, user, 'id');
    if (!team) {
      return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
    }

    const body = await c.req.json();
    const parsed = CreateMentorTicketSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Validation failed', details: parsed.error.issues }, 400);
    }

    const ticket = await db.createMentorTicket(team.id, editionSlug, parsed.data, user.id);
    return c.json({ success: true, ticket }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/squad/tickets
 * Gets help tickets submitted by this squad
 */
squadRouter.get('/tickets', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const team = await getUserSquad(db, user, 'id');
    if (!team) {
      return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
    }

    const tickets = await db.getMentorTickets(editionSlug, team.id);
    return c.json({ success: true, tickets });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/squad/redemptions
 * Returns redeemed meal/swag items for this participant
 */
squadRouter.get('/redemptions', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);

  try {
    if (user.impersonation && user.impersonation.mode !== 'account') {
      return c.json({ success: false, error: 'Personal perk status is unavailable in this workspace.' }, 403);
    }
    const participant = await db.getCheckinPassForUser(user.email, user.id);
    if (!participant?.id) return c.json({ success: false, error: 'No participant record is linked to this account.' }, 404);
    const redemptions = await db.getParticipantRedemptions(participant.id);
    return c.json({ success: true, redemptions });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * GET /api/squad/credentials
 * Returns issued verifiable credentials for this participant
 */
squadRouter.get('/credentials', async (c) => {
  c.header('Cache-Control', 'private, no-store');
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const credentials = await db.getParticipantCredentials(user.email, editionSlug);
    return c.json({ success: true, credentials });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * PATCH /api/squad/participants/:id
 * Allows team captain to edit participant profile details for all squad members,
 * and allows squad teammates to edit their own profile details (self only).
 */
squadRouter.patch('/participants/:id', async (c) => {
  const user = c.get('user');
  const participantId = c.req.param('id');
  const db = new DatabaseService(c.env);

  try {
    const team = await getUserSquad(db, user, 'id, edition_slug, registration_plan, captain_name, captain_email, captain_user_id, status, participants(*)');
    if (!team) {
      return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
    }

    const userEmail = (user.email || '').toLowerCase().trim();
    const captainEmail = (team.captain_email || '').toLowerCase().trim();
    const isCaptain = (user.impersonation?.mode !== 'account' && Boolean(user.impersonation)) || captainEmail === userEmail || team.captain_user_id === user.id;

    const targetParticipant = (team.participants || []).find((p: any) => p.id === participantId);
    if (!targetParticipant) {
      return c.json({ success: false, error: 'Participant does not belong to your squad.' }, 404);
    }

    const targetEmail = (targetParticipant.email || '').toLowerCase().trim();
    const isSelf = targetEmail === userEmail;

    if (!isCaptain && !isSelf) {
      return c.json({
        success: false,
        error: 'Teammates can only edit their own participant details. Squad captain authorization required to modify other members.'
      }, 403);
    }

    const body = await c.req.json();
    const config = await db.getEventConfig(team.edition_slug || c.env.EDITION_SLUG || '2026');
    if (!areTeamEditsOpen(config)) {
      return c.json({ success: false, error: 'Team edits are closed.' }, 403);
    }

    const parsed = UpdateParticipantInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Invalid input', details: parsed.error.flatten() }, 400);
    }

    const merged = AddParticipantInputSchema.safeParse({
      name: targetParticipant.name, email: targetParticipant.email, phone: targetParticipant.phone,
      participantStatus: targetParticipant.participant_status || 'student', college: targetParticipant.college,
      collegeId: targetParticipant.college_id || undefined, degree: targetParticipant.degree,
      graduationYear: targetParticipant.graduation_year, organization: targetParticipant.organization || '',
      jobRole: targetParticipant.job_role || '', ...parsed.data,
    });
    if (!merged.success) return c.json({ success: false, error: 'Invalid participant affiliation', details: merged.error.flatten() }, 400);
    const updated = await db.updateParticipant(participantId, merged.data);
    return c.json({ success: true, participant: updated });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

/**
 * POST /api/squad/participants
 * Allows team captain to add a new teammate up to the configured team cap (e.g., 5 members)
 */
squadRouter.post('/participants', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const team = await getUserSquad(db, user, 'id, edition_slug, captain_name, captain_email, captain_user_id, status, participants(id)');
    if (!team) {
      return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
    }

    const isCaptain = (user.impersonation?.mode !== 'account' && Boolean(user.impersonation)) || team.captain_email === user.email || team.captain_user_id === user.id;
    if (!isCaptain) {
      return c.json({ success: false, error: 'Only the designated team captain can add teammates.' }, 403);
    }

    const body = await c.req.json();
    const config = await db.getEventConfig(team.edition_slug || editionSlug);
    if (!areTeamEditsOpen(config)) {
      return c.json({ success: false, error: 'Team edits are closed.' }, 403);
    }

    const parsed = AddParticipantInputSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ success: false, error: 'Invalid participant data', details: parsed.error.flatten() }, 400);
    }

    const participant = await db.addParticipantToSquad(team.id, team.edition_slug || editionSlug, parsed.data);
    const memberLink = await db.confirmations().createLink(participant.id);
    c.header('Cache-Control', 'no-store');
    return c.json({ success: true, participant, memberLink }, 201);
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 400);
  }
});

/**
 * GET /api/squad/receipt
 * Returns structured institutional payment receipt data for college reimbursement
 */
squadRouter.get('/receipt', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const editionSlug = c.env.EDITION_SLUG || '2026';

  try {
    const [team, config] = await Promise.all([
      getUserSquad(db, user, 'id, public_id, team_name, registration_plan, registration_plan_id, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, status, table_number, created_at, participants(name, email, college, degree, graduation_year, is_captain), payments(order_id, invoice_number, payment_id, provider, amount, currency, status, verified_at, created_at, registration_plan, original_amount, discount_amount, spot_registration_surcharge, upgrade_for_plan, collection_method, collection_reference)'),
      db.getEventConfig(editionSlug).catch(() => null),
    ]);

    if (!team) {
      return c.json({ success: false, error: 'No squad registration found for this account.' }, 404);
    }

    const payments = (team.payments || [])
      .filter(canIssueReceipt)
      .sort((left: any, right: any) => String(left.created_at).localeCompare(String(right.created_at)));
    if (!payments.length) {
      return c.json({ success: false, error: 'No verified payment is available for a receipt.' }, 404);
    }

    const primaryCollege = team.participants?.[0]?.college || 'Student Developer Team';
    const paymentService = new PaymentService(c.env);
    const paymentMethods = await Promise.all(payments.map((payment: any) => verifiedPaymentMethod(paymentService, payment)));
    const receipts = payments.map((payment: any, index: number) => ({
      receiptNumber: `REC-${payment.order_id}`,
      invoiceNumber: payment.invoice_number || `INV-${payment.order_id}`,
      issuedAt: payment.verified_at || payment.created_at,
      teamId: team.id,
      publicId: team.public_id,
      teamName: team.team_name,
      problemStatement: team.problem_statement_title,
      solutionMedium: team.solution_medium,
      tableNumber: team.table_number || 'TBA',
      captainName: team.captain_name,
      captainEmail: team.captain_email,
      captainPhone: team.captain_phone,
      college: primaryCollege,
      membersCount: team.participants?.length || 1,
      participants: team.participants || [],
      payment: {
        status: payment.status,
        provider: payment.provider,
        method: paymentMethods[index],
        collectionMethod: payment.collection_method,
        orderId: payment.order_id,
        transactionRef: (payment.provider === 'cash_on_site' ? payment.collection_reference : payment.payment_id) || payment.order_id,
        amount: Number(payment.amount),
        plan: payment.registration_plan || team.registration_plan || team.registration_plan_id || null,
        upgrade: Boolean(payment.upgrade_for_plan),
        spotRegistrationSurcharge: Number(payment.spot_registration_surcharge ?? 0),
        originalPrice: payment.original_amount ?? null,
        couponDiscount: payment.discount_amount ?? 0,
        currency: payment.currency || config?.currency || 'INR',
        paidAt: payment.verified_at || null,
      },
      issuer: {
        organization: 'GENMITRA INNOVATIONS LLP',
        llpin: 'ACY-2909',
        event: 'VAYUTHON 2026 — Open Innovation Hackathon',
        venue: config?.venue_name || 'Chalapathi University, Guntur, AP',
        address: config?.venue_address || 'Chalapathi University Campus, AR Nagar, Mothadaka, Guntur - 522016, Andhra Pradesh',
        gstinNote: 'Educational & Technical Hackathon Program Fee Receipt',
        supportEmail: config?.contact_email || 'partnerships@genmitra.com',
        supportPhone: config?.contact_phone || '+91 7399994699',
      },
    }));
    c.header('Cache-Control', 'private, no-store');
    return c.json({ success: true, receipt: receipts[0], receipts });
  } catch (err: any) {
    return c.json({ success: false, error: err.message }, 500);
  }
});

// --- Squad Complaints & Concerns ---
squadRouter.post('/complaints', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const team = await getUserSquad(db, user, 'id, team_name, table_number');
  if (!team) return c.json({ success: false, error: 'You must be part of a registered squad to submit a concern.' }, 403);

  let body: any;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, error: 'Malformed JSON payload' }, 400);
  }

  const parsed = CreateSquadComplaintSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid complaint details.' }, 400);
  }

  const complaint = await db.createSquadComplaint({
    editionSlug: c.env.EDITION_SLUG || '2026',
    teamId: team.id,
      submittedBy: squadActorId(user),
    category: parsed.data.category,
    severity: parsed.data.severity,
    title: parsed.data.title,
    description: parsed.data.description,
    zoneOrTable: parsed.data.zoneOrTable || team.table_number || '',
  });

  return c.json({ success: true, complaint }, 201);
});

squadRouter.get('/complaints', async (c) => {
  const user = c.get('user');
  const db = new DatabaseService(c.env);
  const team = await getUserSquad(db, user, 'id');
  if (!team) return c.json({ success: false, error: 'Squad not found' }, 404);

  const complaints = await db.getSquadComplaints(team.id);
  return c.json({ success: true, complaints });
});


squadRouter.on(['GET', 'POST'], '/accommodation', async (c) => {
  const user = c.get('user');
  if (!['captain', 'participant'].includes(user.role)) {
    return c.json({ success: false, error: 'This option is available to squad members.' }, 403);
  }

  const db = new DatabaseService(c.env);
  const edition = c.env.EDITION_SLUG || '2026';
  try {
    const squad = await getUserSquad(db, user, 'id, team_name, edition_slug, captain_user_id, captain_email, status, amount_paid, participants(id, name, is_captain, phone)');
    if (!squad || squad.edition_slug !== edition) {
      return c.json({ success: false, error: 'No squad registration found for this edition.' }, 404);
    }
    const config = await db.getEventConfig(edition);
    const requestsOpen = isEditWindowOpen(config.accommodation_requests_enabled, config.accommodation_requests_close_at);
    const legacyCaptainEmail = squad.captain_user_id == null && typeof squad.captain_email === 'string'
      && user.email && squad.captain_email.trim().toLowerCase() === user.email.trim().toLowerCase()
      ? squad.captain_email : undefined;
    const applicantCaptain = !user.impersonation && (squad.captain_user_id === user.id || legacyCaptainEmail)
      ? { id: user.id, legacyCaptainEmail } : undefined;
    if (c.req.method === 'GET') {
      c.header('Cache-Control', 'private, no-store');
      const request = await db.accommodation.get(edition, squad.id, applicantCaptain);
      const eligible = isAccommodationEligible(squad);
      const roster = eligible ? squad.participants.map(({ id, name, is_captain }: { id: string; name: string; is_captain: boolean }) =>
        ({ id, name, isCaptain: Boolean(is_captain) })) : [];
      return c.json({ success: true, eligible, requestsOpen, teamName: squad.team_name, roster, request });
    }
    if (!requestsOpen) {
      return c.json({ success: false, error: 'Accommodation requests are closed.' }, 403);
    }
    if (!isAccommodationEligible(squad)) {
      return c.json({ success: false, error: 'Accommodation requests require a paid squad registration.' }, 403);
    }
    const body = await c.req.json().catch(() => null);
    const origin = typeof body?.origin === 'string' ? body.origin.trim() : '';
    if (body?.outstation !== true) {
      return c.json({ success: false, error: outstationOnlyMessage }, 400);
    }
    const { memberIds, contactId, boys, girls, hasMinors, guardianPermission } = body;
    const college = typeof body.college === 'string' ? body.college.trim() : '';
    const consentKeys = Object.keys(accommodationAcknowledgments);
    if (body.consentVersion !== accommodationConsentVersion
      || !consentKeys.every((key) => body.acknowledgments?.[key] === true)
      || typeof hasMinors !== 'boolean' || (hasMinors && guardianPermission !== true)) {
      return c.json({ success: false, error: 'Complete all accommodation acknowledgments before submitting.' }, 400);
    }
    const acknowledgments = Object.fromEntries(consentKeys.map((key) => [key, true]));
    const arrivalWindow = body?.arrivalWindow ?? null;
    const needs = typeof body?.needs === 'string' ? body.needs.trim() || null : null;
    const rosterIds = new Set(squad.participants.map(({ id }: { id: string }) => id));
    const invalid = (error: string) => c.json({ success: false, error }, 400);
    if (!college || college.length > 160) return invalid('Enter a college name of 1 to 160 characters.');
    if (!origin || origin.length > 120) return invalid('Enter a travel city of 1 to 120 characters.');
    if (!Array.isArray(memberIds) || !memberIds.length || memberIds.length > rosterIds.size
      || new Set(memberIds).size !== memberIds.length || memberIds.some((id) => !rosterIds.has(id))) {
      return invalid('Select at least one registered squad member without duplicates.');
    }
    if (!rosterIds.has(contactId)) return invalid('Select an on-site contact from your squad.');
    if (!Number.isSafeInteger(boys) || boys < 0) return invalid('Enter a whole number of boys, including 0 if none.');
    if (!Number.isSafeInteger(girls) || girls < 0) return invalid('Enter a whole number of girls, including 0 if none.');
    if (boys + girls !== memberIds.length) return invalid(`Room counts must add up to the number of selected members (${memberIds.length}).`);
    if (body.checkInDate !== accommodationCheckInDate) return invalid(`Select ${accommodationCheckInDate} as the check-in date.`);
    if (arrivalWindow !== null && !isAccommodationArrivalWindow(arrivalWindow)) return invalid('Select an available arrival time window.');
    if ((body.needs != null && typeof body.needs !== 'string') || (needs && needs.length > 500)) {
      return invalid('Accessibility or rooming needs must be text of up to 500 characters.');
    }
    const selection = {
      memberIds, contactId, arrivalWindow, needs,
      consent: {
        version: accommodationConsentVersion, outstation: true as const, college, boys, girls, hasMinors,
        guardianPermission: hasMinors && guardianPermission === true, acknowledgments,
        participantId: user.id, participantName: user.fullName,
      },
    };
    if (body.guestChange === true) {
      if (!applicantCaptain) return c.json({ success: false, error: 'Only the captain who submitted the request can request guest changes.' }, 403);
      const original = await db.accommodation.get(edition, squad.id, applicantCaptain);
      const revision = body.expectedRevision;
      if (!original || original.request_revision === undefined) {
        return c.json({ success: false, error: 'Only the captain who submitted the request can request guest changes.' }, 403);
      }
      if (!Number.isSafeInteger(revision) || revision !== original.request_revision || original.guest_change_pending
        || ['rejected', 'cancelled'].includes(original.status)) {
        return c.json({ success: false, error: 'The request changed or is unavailable. Reload it before trying again.' }, 409);
      }
      const currentIds = new Set(original.details?.members.map((member: { id: string }) => member.id));
      if (currentIds.size === memberIds.length && memberIds.every((id) => currentIds.has(id))) {
        return invalid('Add or remove at least one guest before requesting a change.');
      }
      const result = await db.accommodation.updateRequest(edition, squad.id, revision, {
        pending_guest_change: { ...selection, origin, proposedAt: new Date().toISOString(), legacyCaptainEmail,
          memberNames: memberIds.map((id) => squad.participants.find((row: { id: string }) => row.id === id)?.name ?? 'Registered guest') },
      });
      if (!result) return c.json({ success: false, error: 'The request changed. Reload it before trying again.' }, 409);
      return c.json({ success: true, request: await db.accommodation.get(edition, squad.id, applicantCaptain) });
    }
    const request = await db.accommodation.submit(edition, squad, origin, selection);
    return c.json({ success: true, request });
  } catch (error: any) {
    if (error.code === 'P0001' && error.message === 'Accommodation requests are closed.') {
      return c.json({ success: false, error: error.message }, 403);
    }
    if (error.code === '42501') {
      return c.json({ success: false, error: 'Accommodation requests require a paid squad registration.' }, 403);
    }
    if (error.code === '22023') {
      return c.json({ success: false, error: 'Choose registered squad members and valid stay details.' }, 400);
    }
    console.error('[Accommodation] Squad request failed', error);
    return c.json({ success: false, error: 'Unable to load or save the accommodation request.' }, 500);
  }
});
