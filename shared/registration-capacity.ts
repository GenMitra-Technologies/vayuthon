export interface RegistrationCapacity {
  limit: number | null;
  confirmed: number;
  remaining: number | null;
  full: boolean;
}
export function registrationLimitError(value: unknown): string | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647)
    ? null : 'Squad registration limit must be a positive whole number, or blank for no limit.';
}
export function capacityFromCount(limit: number | null, confirmed: number): RegistrationCapacity {
  return {
    limit,
    confirmed,
    remaining: limit === null ? null : Math.max(0, limit - confirmed),
    full: limit !== null && confirmed >= limit,
  };
}
export function capacityPercentFilled(capacity: RegistrationCapacity): number | null {
  if (capacity.limit === null || capacity.limit <= 0) return null;
  return Math.min(100, Math.round((capacity.confirmed / capacity.limit) * 100));
}
export function capacityMessage(capacity: RegistrationCapacity): string {
  if (capacity.limit === null) return '';
  return capacity.full ? `Registration full · ${capacity.limit} confirmed squads reached`
    : `Registration closes at ${capacity.limit} confirmed squads · ${capacity.remaining} places remaining`;
}
export const CAPACITY_FULL_MESSAGE = 'Squad registration is full. The confirmed-squad limit has been reached.';
export const CAPACITY_FULL_WAITLIST_MESSAGE = 'Registration full. Join the waitlist';
export const CONFIRMATION_PAYMENT_NOTICE = 'Your place is confirmed only after payment.';

