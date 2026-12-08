import { getRegistrationPlan, REGISTRATION_PLANS } from '../../../shared/registration-plans.ts';

export const planChangeLocked = 'The plan can only be changed before checkout starts and while payment is pending.';

export function isPlanChangeCaptain(team: any, user: any) {
  return !user.impersonation && (team.captain_user_id
    ? team.captain_user_id === user.id
    : Boolean(team.captain_email) && team.captain_email.toLowerCase() === user.email?.toLowerCase());
}

export function pendingRegistrationPlanOptions(team: any, config: any) {
  if (!config || team.status !== 'pending_payment' || Number(team.amount_paid ?? 0) !== 0
    || Number(team.coupon_discount ?? 0) !== 0 || Number(team.original_price ?? 0) <= 0
    || team.checkout_started_at || !Array.isArray(team.payments) || team.payments.length !== 0) return [];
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
