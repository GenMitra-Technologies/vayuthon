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
  if (!configured || configured.name !== canonical.name || Number(configured.price) !== canonical.price || Boolean(configured.mealsIncluded) !== canonical.mealsIncluded) return null;
  return canonical;
}
