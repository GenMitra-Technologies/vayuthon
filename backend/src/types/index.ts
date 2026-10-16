import { z } from 'zod';

// ============================================================================
// Registration Schemas (Captain-Only Model)
// ============================================================================

export const ParticipantInputSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  phone: z.string().min(10, 'Phone must be at least 10 digits').max(15),
  college: z.string().min(2, 'College name required').max(200),
  degree: z.string().min(2, 'Degree required').max(100),
  graduationYear: z.number().int().min(2024).max(2032),
  isCaptain: z.boolean().default(false),
});

export const RegisterTeamInputSchema = z.object({
  editionSlug: z.string().default('2026'),
  teamName: z.string().min(3, 'Team name must be at least 3 characters').max(60).trim(),
  problemStatementTitle: z.string().min(5, 'Problem statement must be at least 5 characters').max(250).trim(),
  solutionMedium: z.enum(['software', 'hardware', 'hybrid', 'deeptech_other']).default('hybrid'),
  captainConsent: z.literal(true, {
    errorMap: () => ({ message: 'Captain must confirm accuracy and participant consent.' }),
  }),
  hardwareDetails: z.string().max(1000).optional(),
  preferredProvider: z.enum(['razorpay', 'cashfree', 'free_exemption']).default('razorpay'),
  participants: z.array(ParticipantInputSchema).min(1, 'At least 1 member required').max(5, 'Maximum 5 members allowed'),
}).refine((data) => {
  // Ensure at least one participant is marked as captain
  return data.participants.some((p) => p.isCaptain);
}, {
  message: 'At least one participant must be designated as Team Captain.',
  path: ['participants'],
}).refine((data) => {
  // Check for duplicate emails within the submitted squad
  const emails = data.participants.map((p) => p.email.toLowerCase());
  return new Set(emails).size === emails.length;
}, {
  message: 'All squad participants must have unique email addresses.',
  path: ['participants'],
});

export type ParticipantInput = z.infer<typeof ParticipantInputSchema>;
export type RegisterTeamInput = z.infer<typeof RegisterTeamInputSchema>;

// ============================================================================
// Payment Types
// ============================================================================

export type PaymentProviderName = 'razorpay' | 'cashfree' | 'free_exemption';

export interface CreateOrderParams {
  teamId: string;
  teamName: string;
  editionSlug: string;
  amount: number;
  amountSubunits: number;
  currency: string;
  customer: {
    name: string;
    email: string;
    phone: string;
  };
}

export interface ProviderOrderResult {
  provider: PaymentProviderName;
  orderId: string;
  amountSubunits: number;
  currency: string;
  paymentSessionId?: string; // For Cashfree
  rawResponse?: Record<string, unknown>;
}

export interface VerifyPaymentInput {
  provider: PaymentProviderName;
  orderId: string;
  paymentId?: string;
  signature?: string;
}

// ============================================================================
// Operational Configuration Types
// ============================================================================

export interface EventConfigResponse {
  editionSlug: string;
  year: number;
  title: string;
  tagline: string;
  status: string;
  currentPhase: string;
  timezone: string;
  eventDate: string;
  eventDateDisplay: string;
  durationHours: number;
  timeStatus: 'tba' | 'confirmed';
  startAt: string | null;
  endAt: string | null;
  startEndTimeDisplay: string;
  registrationOpenAt: string | null;
  registrationOpenAtDisplay?: string | null;
  registrationCloseAt: string | null;
  registrationCloseAtDisplay?: string | null;
  submissionDeadline: string | null;
  submissionDeadlineDisplay?: string | null;
  minTeamSize: number;
  maxTeamSize: number;
  allowSolo: boolean;
  eligibilitySummary: string;
  registrationFee: number;
  feeUnit: 'per_team' | 'per_participant';
  currency: string;
  eventFormat: string;
  venue: {
    name: string;
    address: string;
  };
  totalPrizePool: string;
  prizeStatus: 'tba' | 'published' | 'awarded';
  contact: {
    email: string;
    phone: string;
    websiteUrl: string;
  };
  enabledPaymentGateways: string[];
}
