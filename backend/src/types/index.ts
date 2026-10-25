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
  preferredProvider: z.enum(['razorpay', 'cashfree', 'cash_on_site', 'free_exemption']).default('razorpay'),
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

export type PaymentProviderName = 'razorpay' | 'cashfree' | 'cash_on_site' | 'free_exemption';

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
  checkoutKeyId?: string; // Publishable Razorpay key ID (never the key secret)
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

// ============================================================================
// Multi-Role & Auth Schemas
// ============================================================================

export const APP_ROLES = ['admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'coordinator'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const RegisterUserInputSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(100).trim(),
  phone: z.string().min(10, 'Phone must be at least 10 digits').max(15).optional(),
  role: z.enum(['admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'coordinator']).default('participant'),
  organization: z.string().max(150).optional(),
});

export const LoginUserInputSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z.string().min(6, 'Password required'),
});

export const SubmitProjectInputSchema = z.object({
  teamId: z.string().uuid('Invalid team ID'),
  title: z.string().min(3, 'Project title required').max(150).trim(),
  summary: z.string().min(10, 'Project summary required').max(1000).trim(),
  githubUrl: z.string().url('Invalid GitHub URL').refine(u => u.includes('github.com') || u.includes('gitlab.com'), 'Must be a valid GitHub or GitLab URL'),
  demoVideoUrl: z.string().url('Invalid video URL').optional().or(z.literal('')),
  liveDemoUrl: z.string().url('Invalid live demo URL').optional().or(z.literal('')),
  pitchDeckUrl: z.string().url('Invalid pitch deck URL').optional().or(z.literal('')),
  techStack: z.array(z.string()).default([]),
  hardwareBom: z.array(z.record(z.any())).default([]),
});

export const SubmitEvaluationInputSchema = z
  .object({
    teamId: z.string().min(1).optional(),
    squadId: z.string().min(1).optional(),
    stageId: z.string().optional(),
    scoreInnovation: z.number().min(0, 'Score must be at least 0').max(25, 'Score cannot exceed 25').optional(),
    scoreFeasibility: z.number().min(0, 'Score must be at least 0').max(25, 'Score cannot exceed 25').optional(),
    scoreTechnicalDepth: z.number().min(0, 'Score must be at least 0').max(25, 'Score cannot exceed 25').optional(),
    scoreImpact: z.number().min(0, 'Score must be at least 0').max(25, 'Score cannot exceed 25').optional(),
    scorePresentation: z.number().min(0, 'Score must be at least 0').max(25, 'Score cannot exceed 25').optional(),
    scoreLiveDemo: z.number().min(0, 'Score must be at least 0').max(25, 'Score cannot exceed 25').optional(),
    privateFeedback: z.string().max(2000).optional(),
    notesPrivate: z.string().max(2000).optional(),
    publicFeedback: z.string().max(2000).optional(),
    feedbackStrengths: z.string().max(2000).optional(),
    feedbackImprovements: z.string().max(2000).optional(),
    feedbackNextSteps: z.string().max(2000).optional(),
    status: z.enum(['draft', 'submitted']).default('draft'),
    requireFeedbackValidation: z.boolean().optional(),
    correctionReason: z.string().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.teamId && !data.squadId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Either teamId or squadId must be provided',
        path: ['teamId'],
      });
    }

    // Strict requirements for submitted evaluations
    if (data.status === 'submitted') {
      if (typeof data.scoreInnovation !== 'number' || isNaN(data.scoreInnovation)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Domain Innovation score (0-25) is required for submission.',
          path: ['scoreInnovation'],
        });
      }
      const feasScore = data.scoreFeasibility ?? data.scoreTechnicalDepth;
      if (typeof feasScore !== 'number' || isNaN(feasScore)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Technical Depth and Execution score (0-25) is required for submission.',
          path: ['scoreFeasibility'],
        });
      }
      if (typeof data.scoreImpact !== 'number' || isNaN(data.scoreImpact)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Real-World Impact and Utility score (0-25) is required for submission.',
          path: ['scoreImpact'],
        });
      }
      const presScore = data.scorePresentation ?? data.scoreLiveDemo;
      if (typeof presScore !== 'number' || isNaN(presScore)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Working Live Demonstration score (0-25) is required for submission.',
          path: ['scorePresentation'],
        });
      }

      if (!data.feedbackStrengths || data.feedbackStrengths.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Strengths feedback (minimum 5 characters) is required for submission.',
          path: ['feedbackStrengths'],
        });
      }
      if (!data.feedbackImprovements || data.feedbackImprovements.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Areas for Improvement feedback (minimum 5 characters) is required for submission.',
          path: ['feedbackImprovements'],
        });
      }
      if (!data.feedbackNextSteps || data.feedbackNextSteps.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Recommended Next Steps feedback (minimum 5 characters) is required for submission.',
          path: ['feedbackNextSteps'],
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    teamId: (data.teamId || data.squadId) as string,
    scoreFeasibility: data.scoreFeasibility ?? data.scoreTechnicalDepth,
    scorePresentation: data.scorePresentation ?? data.scoreLiveDemo,
    privateFeedback: data.privateFeedback ?? data.notesPrivate,
  }));

export type RegisterUserInput = z.infer<typeof RegisterUserInputSchema>;
export type LoginUserInput = z.infer<typeof LoginUserInputSchema>;
export type SubmitProjectInput = z.infer<typeof SubmitProjectInputSchema>;
export type SubmitEvaluationInput = z.infer<typeof SubmitEvaluationInputSchema>;

export const UpdateJudgeExpertiseSchema = z
  .object({
    domains: z.array(z.string().min(1)).optional(),
    expertiseDomains: z.array(z.string().min(1)).optional(),
  })
  .transform((data) => ({
    domains: data.domains || data.expertiseDomains || [],
  }))
  .refine((data) => data.domains.length > 0, {
    message: 'At least one domain required',
    path: ['domains'],
  });
export type UpdateJudgeExpertiseInput = z.infer<typeof UpdateJudgeExpertiseSchema>;

export const UpdateSquadDomainsSchema = z.object({
  tableNumber: z.string().max(50).optional(),
  domainTags: z.array(z.string().min(1)).min(1, 'At least one domain tag required'),
});
export type UpdateSquadDomainsInput = z.infer<typeof UpdateSquadDomainsSchema>;

export const AutoAssignJudgesSchema = z.object({
  minJudgesPerSquad: z.number().int().min(1).default(2),
  allowGeneralistFallback: z.boolean().default(true),
  maxWorkloadPerJudge: z.number().int().min(1).optional(),
});
export type AutoAssignJudgesInput = z.infer<typeof AutoAssignJudgesSchema>;

export const LockPodiumSchema = z.object({
  rubricVersion: z.string().default('v1-standard-100'),
  scoringMethod: z.string().default('calibrated_jury_mean_with_standard_tiebreaks'),
  confirmedWinners: z.array(
    z.object({
      teamId: z.string().min(1),
      rank: z.number().int().min(1).max(3),
      prizeId: z.string().min(1),
    })
  ).length(3, 'Podium lock requires exactly 3 winners'),
});
export type LockPodiumInput = z.infer<typeof LockPodiumSchema>;


export const SubmitPresentationRankingSchema = z.object({
  stageId: z.string().uuid().optional(),
  scores: z.record(z.string(), z.number()),
  feedback: z.string().max(1000).optional(),
});
export type SubmitPresentationRankingInput = z.infer<typeof SubmitPresentationRankingSchema>;

export const UpdatePresentationConfigSchema = z.object({
  enabled: z.boolean().optional(),
  published: z.boolean().optional(),
  presentingTeamId: z.string().uuid().nullable().optional(),
  config: z.object({
    mode: z.enum(['single', 'multiple']).default('single'),
    scaleMin: z.number().int().min(1).default(1),
    scaleMax: z.number().int().min(2).max(100).default(10),
    allowFeedback: z.boolean().default(true),
    criteria: z.array(z.object({
      key: z.string().min(1),
      label: z.string().min(1),
      max: z.number().int().min(1),
    })).min(1),
  }).optional(),
});
export type UpdatePresentationConfigInput = z.infer<typeof UpdatePresentationConfigSchema>;

export const CreateStageSchema = z.object({
  name: z.string().min(2).max(100),
  venueName: z.string().min(2).max(100),
  trackTheme: z.string().max(100).optional(),
  displayOrder: z.number().int().min(0).default(1),
});
export type CreateStageInput = z.infer<typeof CreateStageSchema>;

export const UpdateStageSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  venueName: z.string().min(2).max(100).optional(),
  trackTheme: z.string().max(100).nullable().optional(),
  currentTeamId: z.string().min(1).nullable().optional(),
  status: z.enum(['IDLE', 'LIVE', 'PAUSED', 'CONCLUDED']).optional(),
  displayOrder: z.number().int().min(0).optional(),
  judgeIds: z.array(z.string().min(1)).optional(),
});
export type UpdateStageInput = z.infer<typeof UpdateStageSchema>;

