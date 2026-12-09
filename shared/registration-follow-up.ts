export const registrationFollowUpLabels = {
  squad_pending: 'Squad Pending',
  squad_created: 'Squad Created',
  payment_pending: 'Payment Pending',
  squad_incomplete: 'Squad Incomplete',
  waitlisted: 'Waitlisted',
} as const;

export type RegistrationFollowUpStage = keyof typeof registrationFollowUpLabels;

export function isRegistrationFollowUpStage(value: string): value is RegistrationFollowUpStage {
  return Object.hasOwn(registrationFollowUpLabels, value);
}
