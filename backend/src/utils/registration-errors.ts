import { CAPACITY_FULL_MESSAGE } from '../../../shared/registration-capacity.ts';

export class SquadNameTakenError extends Error {
  constructor() {
    super('This squad name is already taken. Choose a different name.');
    this.name = 'SquadNameTakenError';
  }
}

export function isSquadNameConflict(error: { code?: string; message?: string }): boolean {
  return error.code === '23505' && /unique constraint "teams_edition_slug_team_name_key"$/.test(error.message ?? '');
}

const memberConflict = 'This email is already attached to an active squad in this event. Each account can belong to one squad. If this looks wrong, contact event staff so they can check the existing squad record.';
const safeRejections = new Set([
  memberConflict,
  'This account already has a squad for this event. One account can register one squad.',
  'This captain already belongs to an active squad.',
  'This captain does not have an unused waitlist registration grant.',
  'Coupon code is invalid or unavailable.',
  'This coupon is not active yet.',
  'This coupon has expired.',
  'This coupon is not eligible for this captain email.',
  'This coupon is not eligible for this squad.',
  'This coupon has reached its redemption limit.',
  'This coupon has already been applied to this squad.',
  'This coupon does not give a valid registration discount.',
  'Spot prices changed. Refresh and review the prices before continuing.',
  'Captain must provide explicit consent for all squad members.',
  'Captain consent is required.',
  'At least one participant must be designated as team captain.',
  'Exactly one participant must be designated as squad captain.',
  'On-site registration is not enabled.',
]);

// Only documented messages can cross the registration API boundary. Never
// copy a database/provider error, constraint name, or row detail to the client.
export function registrationFailure(error: unknown, stage: 'coupon' | 'save' | 'spot', saved = false) {
  const message = error instanceof Error ? error.message : '';
  const label = stage === 'spot' ? 'Spot registration failed' : 'Registration failed';
  if (!saved && error instanceof SquadNameTakenError) {
    return { status: 409, body: { success: false, error: label, code: 'SQUAD_NAME_TAKEN', message: error.message } } as const;
  }
  if (!saved && message === CAPACITY_FULL_MESSAGE) {
    return { status: 409, body: { success: false, error: CAPACITY_FULL_MESSAGE, full: true } } as const;
  }
  if (!saved && safeRejections.has(message)) {
    return { status: message.startsWith('Spot prices changed.') ? 409 : 400, body: { success: false, error: label, message } } as const;
  }
  if (!saved && /^(?:Email .+ already belongs to a squad in this event\. Each account can belong to one squad\.|Participant with email '.+' is already registered in edition [\w-]+\.)$/.test(message)) {
    return { status: 400, body: { success: false, error: label, message: memberConflict } } as const;
  }
  if (!saved && /^(?:Registration is currently closed for edition [\w-]+ \(status: [A-Z_]+\)|Registration has not yet opened for edition [\w-]+|Registration deadline has passed for edition [\w-]+)$/.test(message)) {
    return { status: 403, body: { success: false, error: label, message: 'Registration is not open right now.' } } as const;
  }
  if (!saved && /^(?:Invalid registration plan|Registration plan is unavailable|Original registration fee does not match the selected plan|Final registration fee does not match the plan price and discount)\.$/.test(message)) {
    return { status: 409, body: { success: false, error: label, message: 'The registration price or plan changed. Refresh and review your selection.' } } as const;
  }
  if (!saved && /^Squad must have between \d+ and \d+ members\. Received: \d+$/.test(message)) {
    return { status: 400, body: { success: false, error: label, message } } as const;
  }
  // On an uncertain save, tell the captain to look for an existing squad first.
  const fallback = saved
    ? 'Your squad was saved, but we couldn’t finish registration setup. Open your dashboard before trying again.'
    : stage === 'coupon'
      ? 'We couldn’t apply the coupon right now. Please try again.'
      : 'We couldn’t verify that your squad was saved. Check your dashboard before trying again.';
  return { status: 503, body: { success: false, error: label, message: fallback } } as const;
}
