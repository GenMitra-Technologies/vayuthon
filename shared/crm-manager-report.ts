import type { RegistrationFollowUpStage } from './registration-follow-up.ts';

export const crmReportReferralTypes = {
  squad: 'Squad referral',
  student_ambassador: 'Student ambassador',
  influencer: 'Influencer',
  other: 'Other recorded referral',
  none: 'No recorded referral',
} as const;

export type CrmManagerReport = {
  generatedAt: string;
  squads: { total: number; onlineCheckout: number; confirmed: number; checkoutConfirmed: number; paymentReview: number };
  stages: Array<{ stage: RegistrationFollowUpStage; count: number; medianAgeHours: number | null; timedCount: number }>;
  overdue: { total: number; byOwner: Array<{ key: string; label: string; count: number }> };
  referrals: Array<{ type: keyof typeof crmReportReferralTypes; squads: number; confirmed: number }>;
};
