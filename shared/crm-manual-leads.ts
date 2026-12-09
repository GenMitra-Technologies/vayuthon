export const crmManualStatusLabels = {
  not_registered: 'No registration match yet',
  needs_review: 'Registration match needs review',
  confirmed: 'Registration confirmed',
  payment_review: 'Paid · confirmation pending',
} as const;

export function crmMobile(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 32 || !/^[+\d().\s-]+$/.test(value)) return null;
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}
