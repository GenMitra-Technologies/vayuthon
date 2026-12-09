export const crmPaymentStates = {
  confirmed: 'Registration confirmed',
  paid_recorded: 'Payment recorded · confirm registration status',
  waitlisted: 'Squad is waitlisted',
  incomplete: 'Squad details are incomplete',
  not_started: 'No active checkout',
  checkout_started: 'Checkout started · payment not confirmed',
  verify_first: 'Verify payment before retrying',
  closed: 'Registration is closed',
} as const;

export const crmPlanActions = {
  change: 'Change plan',
  cancel_cashfree: 'Cancel checkout & change plan',
  locked: 'Self-service plan change unavailable',
} as const;

export const crmPlanBlockers = {
  verify: 'Verify payment or checkout status before advising a plan change.',
  coupon: 'This registration has a discount. Self-service plan change is unavailable.',
  checkout: 'An existing checkout does not support self-service cancellation and plan change.',
  no_alternative: 'There is no other eligible plan for this registration.',
  captain_missing: 'The registration has no captain account or email on file.',
} as const;

export type CrmPaymentGuidance = {
  paymentState: keyof typeof crmPaymentStates;
  planAction: keyof typeof crmPlanActions;
  planBlocker?: keyof typeof crmPlanBlockers;
};

export function isCrmPaymentGuidance(value: any): value is CrmPaymentGuidance {
  return !!value && typeof value.paymentState === 'string' && Object.hasOwn(crmPaymentStates, value.paymentState)
    && typeof value.planAction === 'string' && Object.hasOwn(crmPlanActions, value.planAction)
    && (value.planBlocker === undefined || (typeof value.planBlocker === 'string' && Object.hasOwn(crmPlanBlockers, value.planBlocker)));
}
