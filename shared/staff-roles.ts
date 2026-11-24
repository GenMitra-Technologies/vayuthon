export const ADDITIONAL_STAFF_ROLES = ['volunteer', 'helpdesk'] as const;
export type AdditionalStaffRole = typeof ADDITIONAL_STAFF_ROLES[number];

export function isAdditionalStaffRole(value: unknown): value is AdditionalStaffRole {
  return value === 'volunteer' || value === 'helpdesk';
}
