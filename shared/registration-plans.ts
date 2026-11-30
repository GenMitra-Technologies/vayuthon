export const REGISTRATION_PLANS = {
  team_pass: { id: 'team_pass', name: 'Team Pass', price: 499, mealsIncluded: false },
  team_pass_meals: { id: 'team_pass_meals', name: 'Team Pass + Meals', price: 1199, mealsIncluded: true },
} as const;

export type RegistrationPlanId = keyof typeof REGISTRATION_PLANS;

export function getRegistrationPlan(id: string | undefined, configuredPlans?: unknown) {
  if (!id || !Object.hasOwn(REGISTRATION_PLANS, id)) return null;
  const canonical = REGISTRATION_PLANS[id as RegistrationPlanId];
  const configured = Array.isArray(configuredPlans)
    ? configuredPlans.find((plan: any) => plan?.id === id)
    : canonical;
  if (!configured || configured.active === false || configured.name !== canonical.name
    || Number(configured.price) !== canonical.price
    || Boolean(configured.mealsIncluded ?? configured.includes_food ?? configured.includesFood) !== canonical.mealsIncluded) return null;
  return canonical;
}

export type RegistrationPlan = {
  id: RegistrationPlanId;
  name: string;
  price: number;
  mealsIncluded: boolean;
};

export const DEFAULT_SPOT_REGISTRATION_SURCHARGE = 299;
export const MAX_SPOT_REGISTRATION_SURCHARGE = 998_801;
export const SPOT_SURCHARGE_AMOUNT_KEYS = [
  'spot_registration_surcharge', 'spot_team_pass_surcharge', 'spot_team_pass_meals_surcharge',
] as const;
export const SPOT_REGISTRATION_SURCHARGE_LABEL = 'Spot Registration Surcharge';

export function getSpotRegistrationPlans(config: Record<string, unknown>) {
  return Object.values(REGISTRATION_PLANS).flatMap((plan) => {
    const surchargeKey = config.spot_registration_surcharge_mode === 'per_plan'
      ? plan.mealsIncluded ? 'spot_team_pass_meals_surcharge' : 'spot_team_pass_surcharge'
      : 'spot_registration_surcharge';
    const surcharge = Number(config[surchargeKey] ?? DEFAULT_SPOT_REGISTRATION_SURCHARGE);
    const available = getRegistrationPlan(plan.id, config.registration_plans);
    return available ? [{ ...available, price: plan.price + surcharge, surcharge }] : [];
  });
}
