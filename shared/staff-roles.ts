// Any app role can be attached as an additional workspace. This list is kept
// separate from AppRole to avoid coupling shared frontend code to backend types.
export const ADDITIONAL_ROLES = ['super_admin', 'admin', 'judge', 'reviewer', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'] as const;
export type AdditionalRole = typeof ADDITIONAL_ROLES[number];

// Backward-compatible names while callers migrate from the staff-only model.
export const ADDITIONAL_STAFF_ROLES = ADDITIONAL_ROLES;
export type AdditionalStaffRole = AdditionalRole;

export function isAdditionalRole(value: unknown): value is AdditionalRole {
  return typeof value === 'string' && (ADDITIONAL_ROLES as readonly string[]).includes(value);
}

export const isAdditionalStaffRole = isAdditionalRole;
