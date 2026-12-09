import type { CrmPaymentGuidance } from '../../../shared/crm-payment-guidance.ts';
import { cashfreeOrdersForPlanChange, currentRegistrationPayments, pendingRegistrationPlanOptions } from './pending-registration-plan.ts';

// Give staff the same plan availability as the captain's payment screen without
// checking the gateway, exposing order details, or changing payment state.
export function describeCrmPayment(team: any, config: any): CrmPaymentGuidance {
  const status = team.status;
  const attempts = currentRegistrationPayments(team.payments).filter(payment => !payment.upgrade_for_plan);
  const hasSuccess = attempts.some(payment => payment.status === 'success');
  const base = (paymentState: CrmPaymentGuidance['paymentState']): CrmPaymentGuidance => ({ paymentState, planAction: 'locked' });
  if (status === 'confirmed' || status === 'checked_in') return base('confirmed');
  if (hasSuccess) return base('paid_recorded');
  if (status === 'waitlisted') return base('waitlisted');
  if (status === 'draft') return base('incomplete');
  if (status !== 'pending_payment') return base('closed');

  const amount = Number(team.amount_paid ?? 0);
  const unexplainedStart = team.checkout_started_at && Array.isArray(team.payments) && team.payments.length === 0;
  const needsVerification = !Number.isFinite(amount) || amount !== 0 || unexplainedStart
    || !Array.isArray(team.payments) || attempts.some(payment => !['created', 'failed'].includes(payment.status));
  const paymentState = needsVerification ? 'verify_first' : attempts.length > 0 ? 'checkout_started' : 'not_started';
  const hasCaptain = Boolean(team.captain_user_id || team.captain_email);
  if (hasCaptain && pendingRegistrationPlanOptions(team, config).length > 0) {
    // Processing Cashfree can remain eligible. Only the captain's screen
    // rechecks the gateway and completes a requested cancellation.
    return { paymentState, planAction: attempts.length > 0 ? 'cancel_cashfree' : 'change' };
  }
  const planBlocker = needsVerification ? 'verify'
    : !hasCaptain ? 'captain_missing'
    : Number(team.coupon_discount ?? 0) > 0 ? 'coupon'
    : currentRegistrationPayments(team.payments).length > 0 && !cashfreeOrdersForPlanChange(team).length ? 'checkout'
    : 'no_alternative';
  return { paymentState, planAction: 'locked', planBlocker };
}
