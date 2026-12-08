import { getRegistrationPlan, REGISTRATION_PLANS } from '../../../shared/registration-plans.ts';

export const planChangeLocked = 'The plan can only be changed before checkout starts and while payment is pending.';

export function isPlanChangeCaptain(team: any, user: any) {
  return !user.impersonation && (team.captain_user_id
    ? team.captain_user_id === user.id
    : Boolean(team.captain_email) && team.captain_email.toLowerCase() === user.email?.toLowerCase());
}

export function currentRegistrationPayments(payments: any[] | undefined): any[] {
  // A recorded success/refund remains a lock even if inconsistent historical data
  // gives it a retirement marker.
  return (payments || []).filter(row => !row.plan_change_retired_at || ['success', 'refunded'].includes(row.status));
}

export function cashfreeOrdersForPlanChange(team: any): any[] {
  const orders = currentRegistrationPayments(team.payments);
  return orders.length > 0 && orders.length <= 5 && orders.every(row => row.provider === 'cashfree'
    && ['created', 'processing', 'failed'].includes(row.status) && /^[A-Za-z0-9_-]{8,64}$/.test(row.order_id)
    && !row.order_id.startsWith('cf_sim_') && !row.upgrade_for_plan)
    ? orders : [];
}

export function pendingRegistrationPlanOptions(team: any, config: any) {
  if (!config || team.status !== 'pending_payment' || Number(team.amount_paid ?? 0) !== 0
    || Number(team.coupon_discount ?? 0) !== 0 || Number(team.original_price ?? 0) <= 0
    || !Array.isArray(team.payments)) return [];
  const currentPayments = currentRegistrationPayments(team.payments);
  if (currentPayments.length > 0 && !cashfreeOrdersForPlanChange(team).length) return [];
  if (team.checkout_started_at && team.payments.length === 0) return [];
  const current = team.registration_plan || team.registration_plan_id;
  if (!Object.hasOwn(REGISTRATION_PLANS, current ?? '')) return [];
  return Object.values(REGISTRATION_PLANS).flatMap((candidate) => {
    if (candidate.id === current) return [];
    const plan = getRegistrationPlan(candidate.id, config.registration_plans);
    if (!plan) return [];
    const spot = team.spot_registration_surcharge != null || team.spot_team_pass_price != null
      || team.spot_team_pass_meals_price != null;
    const price = spot ? Number(plan.mealsIncluded ? team.spot_team_pass_meals_price : team.spot_team_pass_price) : plan.price;
    if (!Number.isSafeInteger(price) || price < plan.price) return [];
    return [{ id: plan.id, name: plan.name, price }];
  });
}
