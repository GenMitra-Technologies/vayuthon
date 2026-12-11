import { PARTICIPANT_STATUSES, affiliationError, normalizeAffiliation } from '../../../shared/participant-affiliation.ts';
import { z } from 'zod/v4';

export const ConsentChoicesSchema = z.object({
  event_processing: z.boolean().optional(), college_sharing: z.boolean().optional(),
  career_opportunities: z.boolean().optional(), study_abroad_partners: z.boolean().optional(),
  event_media: z.boolean().optional(), age_18_declaration: z.boolean().optional(),
  guardian_consent_participation: z.boolean().optional(),
}).strict();
export const RequiredConsentSchema = ConsentChoicesSchema.extend({ event_processing: z.literal(true), age_18_declaration: z.literal(true) });
// The member-link modal does not ask a member to make the captain's adult declaration.
// Optional opportunities are omitted when the switch is off, so no synthetic opt-out
// event can be written by this endpoint.
export const MemberConfirmationSchema = z.object({
  verification: z.string().regex(/^\d{4}$/).optional(), // accepted for legacy clients; ignored by the route
  consents: z.object({
    event_processing: z.literal(true),
    college_sharing: z.literal(true),
    event_media: z.literal(true),
    career_opportunities: z.literal(true).optional(),
    study_abroad_partners: z.literal(true).optional(),
  }).strict(),
}).strict();
export const PrivacyConsentInputSchema = z.object({ purposes: ConsentChoicesSchema.refine(c => Object.keys(c).length > 0, 'Choose at least one purpose') }).strict();


// ============================================================================
// Registration Schemas (Captain-Only Model)
// ============================================================================

export const HACKATHON_THEMES = [
  'Agriculture & Rural Development',
  'Disaster Management',
  'MedTech / BioTech / HealthTech',
  'Robotics & Drones',
  'Autonomous Systems & Automation',
  'Blockchain & Cybersecurity',
  'Renewable & Sustainable Energy',
  'Circular Economy & Waste-to-Wealth',
  'Assistive Technology & Independent Living',
  'Self Innovation',
  'Open Innovation',
] as const;

export type HackathonTheme = (typeof HACKATHON_THEMES)[number];

const ParticipantBaseSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  participantStatus: z.enum(PARTICIPANT_STATUSES).default('student'),
  organization: z.string().trim().max(200).optional(),
  jobRole: z.string().trim().max(100).optional(),
  college: z.string().trim().max(200).default(''),
  collegeId: z.string().min(1).optional().or(z.literal('')),
  degree: z.string().trim().max(100).default(''),
  graduationYear: z.number().int().min(1950).max(2032).nullable().optional(),
  isCaptain: z.boolean().default(false),
  theme: z.string().optional(),
  referralCode: z.string().max(50).optional(),
});
export function validateParticipantAffiliation(value: any, ctx: z.RefinementCtx) {
  const message = affiliationError(value);
  if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ['participantStatus'] });
}
export const ParticipantInputSchema = ParticipantBaseSchema.extend({ email: z.string().email('Invalid email address').toLowerCase().trim(), phone: z.string().min(10).max(15) }).superRefine(validateParticipantAffiliation).transform(normalizeAffiliation);

// Browser attribution storage uses null for unavailable UTM values. Treat null
// as absent so optional analytics metadata cannot reject an otherwise valid
// squad registration.
const OptionalAttributionString = (max: number) => z.preprocess(
  (value) => value === null ? undefined : value,
  z.string().trim().max(max).optional(),
);

export const AttributionInputSchema = z.object({
  utmSource: OptionalAttributionString(100),
  utmMedium: OptionalAttributionString(100),
  utmCampaign: OptionalAttributionString(100),
  utmTerm: OptionalAttributionString(100),
  utmContent: OptionalAttributionString(100),
  referrer: OptionalAttributionString(500),
  landingPath: OptionalAttributionString(250),
  device: z.enum(['mobile', 'desktop', 'tablet', 'bot', 'unknown']).optional().default('unknown'),
}).passthrough().optional();

export type AttributionInput = z.infer<typeof AttributionInputSchema>;

export const PageViewInputSchema = z.object({
  path: z.string().min(1).max(250),
  referrer: z.string().max(500).optional(),
  utmSource: z.string().max(100).optional(),
  utmMedium: z.string().max(100).optional(),
  utmCampaign: z.string().max(100).optional(),
  utmContent: z.string().max(100).optional(),
  utmTerm: z.string().max(100).optional(),
  device: z.enum(['mobile', 'desktop', 'tablet', 'bot', 'unknown']).optional().default('unknown'),
  visitorId: z.string().max(100).optional(),
  isLiveStream: z.boolean().optional().default(false),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

export type PageViewInput = z.infer<typeof PageViewInputSchema>;

export const RegisterTeamInputSchema = z.object({
  plan: z.enum(['team_pass', 'team_pass_meals']).optional(),
  expectedPrice: z.number().int().nonnegative().optional(),
  editionSlug: z.string().default('2026'),
  teamName: z.string().min(3, 'Team name must be at least 3 characters').max(60).trim(),
  problemStatementTitle: z.string().min(5, 'Problem statement must be at least 5 characters').max(250).trim(),
  solutionMedium: z.enum(['software', 'hardware', 'hybrid', 'deeptech_other']).default('hybrid'),
  theme: z.string().optional().default('Open Innovation'),
  referralCode: z.string().max(50).optional(),
  attribution: AttributionInputSchema,
  consents: RequiredConsentSchema,
  captainConsent: z.literal(true, {
    error: 'Captain must confirm accuracy and participant consent.',
  }),
  hardwareDetails: z.string().max(1000).optional(),
  preferredProvider: z.enum(['razorpay', 'cashfree', 'cash_on_site', 'free_exemption']).default('razorpay'),
  couponCode: z.string().trim().max(40).optional(),
  participants: z.array(ParticipantInputSchema).min(1, 'At least 1 member required').max(5, 'Maximum 5 members allowed'),
}).refine((data) => {
  // Ensure at least one participant is marked as captain
  return data.participants.filter((p) => p.isCaptain).length === 1;
}, {
  message: 'Exactly one participant must be designated as Team Captain.',
  path: ['participants'],
}).refine((data) => {
  // Check for duplicate emails within the submitted squad
  const emails = data.participants.map((p) => p.email?.toLowerCase()).filter(Boolean);
  return new Set(emails).size === emails.length;
}, {
  message: 'All squad participants must have unique email addresses.',
  path: ['participants'],
});

export type ParticipantInput = z.infer<typeof ParticipantInputSchema>;
export type RegisterTeamInput = z.infer<typeof RegisterTeamInputSchema>;

export const UpdateParticipantInputSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().min(10).max(15).optional(),
  participantStatus: z.enum(PARTICIPANT_STATUSES).optional(),
  organization: z.string().trim().max(200).optional(),
  jobRole: z.string().trim().max(100).optional(),
  college: z.string().trim().max(200).optional(),
  collegeId: z.string().min(1).nullable().optional().or(z.literal('')),
  degree: z.string().trim().max(100).optional(),
  graduationYear: z.number().int().min(1950).max(2032).nullable().optional(),
});
export const AddParticipantFieldsSchema = ParticipantBaseSchema.omit({ isCaptain: true, theme: true, referralCode: true }).extend({ email: z.string().email().toLowerCase().trim(), phone: z.string().min(10).max(15), isCaptain: z.literal(false).optional() });
export const AddParticipantInputSchema = AddParticipantFieldsSchema.superRefine(validateParticipantAffiliation).transform(normalizeAffiliation);

export type UpdateParticipantInput = z.infer<typeof UpdateParticipantInputSchema>;
export type AddParticipantInput = z.infer<typeof AddParticipantInputSchema>;

// ============================================================================
// Payment Types
// ============================================================================

export type PaymentProviderName = 'razorpay' | 'cashfree' | 'cash_on_site' | 'free_exemption';

export interface CreateOrderParams {
  orderExpiresAt?: string;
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
  submissionStartAt?: string | null;
  submissionStartAtDisplay?: string | null;
  submissionDeadline: string | null;
  submissionDeadlineDisplay?: string | null;
  documentationSubmissionStartAt?: string | null;
  documentationSubmissionDeadline?: string | null;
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
    zone?: string;
  };
  wifi?: {
    ssid: string;
    password: string;
    zone?: string;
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

export const APP_ROLES = ['super_admin', 'admin', 'judge', 'reviewer', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const RegisterUserInputSchema = z.object({
  consents: RequiredConsentSchema,
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  fullName: z.string().min(2, 'Full name must be at least 2 characters').max(100).trim(),
  phone: z.string({ error: 'Mobile number is required.' }).trim()
    .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number.'),
  role: z.enum(APP_ROLES).exclude(['reviewer']).default('captain'),
  organization: z.string().max(150).optional(),
  linkedinUrl: z.string().url('Invalid LinkedIn URL').max(300).optional().or(z.literal('')),
  githubUrl: z.string().url('Invalid GitHub URL').max(300).optional().or(z.literal('')),
});

export const LoginUserInputSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z.string().min(6, 'Password required'),
});

export const ForgotPasswordInputSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
});

export const RecoverPasswordInputSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  tokenHash: z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/),
});

const optionalArtifactUrl = z.string().trim().max(2000).url()
  .refine(value => /^https?:\/\//i.test(value), 'Use an HTTP or HTTPS link.')
  .optional().or(z.literal(''));

export const SubmitProjectInputSchema = z.object({
  teamId: z.string().uuid('Invalid team ID'),
  title: z.string().trim().min(3, 'Project title required').max(150),
  summary: z.string().trim().min(10, 'Project summary required').max(1000),
  githubUrl: optionalArtifactUrl.refine(value => {
    if (!value) return true;
    try { return ['github.com', 'www.github.com', 'gitlab.com', 'www.gitlab.com'].includes(new URL(value).hostname); }
    catch { return false; }
  }, 'Use a GitHub or GitLab repository URL.'),
  demoVideoUrl: optionalArtifactUrl,
  liveDemoUrl: optionalArtifactUrl,
  sourceArchiveUrl: optionalArtifactUrl,
  evidenceUrl: optionalArtifactUrl,
  resultsSummary: z.string().trim().max(1000).optional(),
  pitchDeckUrl: optionalArtifactUrl,
  techStack: z.array(z.string()).default([]),
  hardwareBom: z.array(z.record(z.string(), z.any())).default([]),
});

export const SubmitEvaluationInputSchema = z
  .object({
    roundId: z.string().uuid(),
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
  }));
export type UpdateJudgeExpertiseInput = z.infer<typeof UpdateJudgeExpertiseSchema>;

export const UpdateSquadTableSchema = z.object({
  tableNumber: z.string().trim().max(50),
  allowDuplicate: z.boolean().optional(),
}).strict();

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
  decisionReason: z.string().trim().min(5).max(2000),
  deliberationId: z.string().uuid().optional(),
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
  presentingTeamId: z.string().uuid().optional(),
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

// --- Live Mentor Dispatch & Help-Ticket Queue ---
export const CreateMentorTicketSchema = z.object({
  title: z.string().min(3).max(150),
  description: z.string().min(10).max(1000),
  domain: z.enum(['hardware', 'software', 'ai', 'robotics', 'cloud', 'design', 'other']).default('software'),
  urgency: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  tableNumber: z.string().max(50).optional(),
});
export type CreateMentorTicketInput = z.infer<typeof CreateMentorTicketSchema>;

export const UpdateMentorTicketSchema = z.object({
  status: z.enum(['open', 'claimed', 'in_progress', 'resolved', 'cancelled']).optional(),
  resolutionNotes: z.string().max(1000).optional(),
});
export type UpdateMentorTicketInput = z.infer<typeof UpdateMentorTicketSchema>;

// --- Multi-Meal Token & Swag Redemption (Configurable Plan Perks) ---
export const RedemptionItemConfigSchema = z.object({
  key: z.string().min(2).max(50).regex(/^[a-z0-9_-]+$/i, 'Key must be alphanumeric with underscores or hyphens'),
  label: z.string().min(2).max(100),
  category: z.enum(['meal', 'swag', 'snack', 'access', 'other']).default('meal'),
  maxCount: z.number().int().min(1).max(20).optional(),
  maxAllowed: z.number().int().min(1).max(20).optional(),
  stationName: z.string().max(100).optional(),
  eligiblePlans: z.array(z.string()).optional(),
  isActive: z.boolean().default(true),
  description: z.string().max(200).optional(),
});
export type RedemptionItemConfig = z.infer<typeof RedemptionItemConfigSchema>;

export const UpdateRedemptionConfigSchema = z.object({
  items: z.array(RedemptionItemConfigSchema).min(1),
});
export type UpdateRedemptionConfigInput = z.infer<typeof UpdateRedemptionConfigSchema>;

export const RedeemItemSchema = z.object({
  participantToken: z.string().min(1),
  itemType: z.string().min(1).max(50),
  notes: z.string().max(200).optional(),
});
export type RedeemItemInput = z.infer<typeof RedeemItemSchema>;

// --- Public Expo Gallery & Community Choice Voting ---
export const CommunityVoteSchema = z.object({
  voterToken: z.string().min(1),
  squadId: z.string().min(1),
});
export type CommunityVoteInput = z.infer<typeof CommunityVoteSchema>;

// --- Automated Verifiable Digital Credentials ---
export const GenerateCredentialsSchema = z.object({
  editionSlug: z.string().default('2026'),
  overwrite: z.boolean().default(false),
});
export type GenerateCredentialsInput = z.infer<typeof GenerateCredentialsSchema>;

// --- Final Stage Deliberation Matrix & Head-to-Head Comparison ---
export const InitDeliberationSchema = z.object({
  reason: z.string().trim().min(5).max(2000).default('Organizer started final jury deliberation.'),
  topSquadIds: z.array(z.string().min(1)).min(2).max(10),
  title: z.string().min(2).max(100).default('Grand Finale Jury Deliberation'),
});
export type InitDeliberationInput = z.infer<typeof InitDeliberationSchema>;

export const DeliberationVoteSchema = z.object({
  deliberationId: z.string().min(1),
  selectedSquadId: z.string().min(1),
  rationale: z.string().max(500).optional(),
});
export type DeliberationVoteInput = z.infer<typeof DeliberationVoteSchema>;

export const CertifyDeliberationSchema = z.object({
  decisionReason: z.string().trim().min(5).max(2000),
  deliberationId: z.string().min(1),
  podium: z.array(z.object({
    prizeId: z.string().uuid(),
    squadId: z.string().min(1),
    rank: z.number().int().min(1).max(3),
    title: z.string().min(1),
  })).length(3),
});
export type CertifyDeliberationInput = z.infer<typeof CertifyDeliberationSchema>;

// ============================================================================
// Squad Complaints & Coordinator Actions Schemas
// ============================================================================
export const COMPLAINT_CATEGORIES = [
  'facility_power',
  'wifi_connectivity',
  'mentorship',
  'food_refreshments',
  'coordinator_conduct',
  'judging_schedule',
  'safety_conduct',
  'other',
] as const;
export type ComplaintCategory = typeof COMPLAINT_CATEGORIES[number];

export const COMPLAINT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export type ComplaintSeverity = typeof COMPLAINT_SEVERITIES[number];

export const COMPLAINT_STATUSES = ['open', 'assigned', 'in_progress', 'resolved', 'escalated'] as const;
export type ComplaintStatus = typeof COMPLAINT_STATUSES[number];

export const COMPLAINT_ACTION_TYPES = [
  'none',
  'issue_resolved',
  'coordinator_warned',
  'coordinator_reassigned',
  'coordinator_privileges_revoked',
  'false_alarm',
] as const;
export type ComplaintActionType = typeof COMPLAINT_ACTION_TYPES[number];

export const CreateSquadComplaintSchema = z.object({
  category: z.enum(COMPLAINT_CATEGORIES),
  severity: z.enum(COMPLAINT_SEVERITIES).default('medium'),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(2000),
  zoneOrTable: z.string().trim().max(100).optional().default(''),
});
export type CreateSquadComplaintInput = z.infer<typeof CreateSquadComplaintSchema>;

export const UpdateSquadComplaintSchema = z.object({
  status: z.enum(COMPLAINT_STATUSES).optional(),
  assignedCoordinatorId: z.string().nullable().optional(),
  coordinatorInstructions: z.string().trim().max(1500).nullable().optional(),
  actionTakenType: z.enum(COMPLAINT_ACTION_TYPES).optional(),
  resolutionNote: z.string().trim().max(1500).nullable().optional(),
  internalAdminNotes: z.string().trim().max(2000).nullable().optional(),
});
export type UpdateSquadComplaintInput = z.infer<typeof UpdateSquadComplaintSchema>;

export const COORDINATOR_ACTION_TYPES = [
  'warning',
  'reassign_zone',
  'revoke_operations',
  'role_downgrade',
  'deactivate',
] as const;
export type CoordinatorActionType = typeof COORDINATOR_ACTION_TYPES[number];

export const RecordCoordinatorActionSchema = z.object({
  actionType: z.enum(COORDINATOR_ACTION_TYPES),
  reason: z.string().trim().min(5).max(1500),
  complaintId: z.string().optional(),
  newZone: z.string().trim().max(100).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type RecordCoordinatorActionInput = z.infer<typeof RecordCoordinatorActionSchema>;

// ============================================================================
// College vs College Leaderboard Schemas
// ============================================================================

export const CollegeStatusEnum = z.enum(['approved', 'pending']);
export type CollegeStatus = z.infer<typeof CollegeStatusEnum>;

export const PartnerStatusEnum = z.enum(['invited', 'interested', 'onboarding', 'confirmed', 'partner', 'declined']);
export type PartnerStatus = z.infer<typeof PartnerStatusEnum>;

export const PublicDisplayModeEnum = z.enum(['recognition', 'full_ranking']);
export type PublicDisplayMode = z.infer<typeof PublicDisplayModeEnum>;

export const CollegeSizeCategoryEnum = z.enum(['large', 'small']);
export type CollegeSizeCategory = z.infer<typeof CollegeSizeCategoryEnum>;

export const CollegeInputSchema = z.object({
  name: z.string().min(2, 'College name must be at least 2 characters').max(200).trim(),
  city: z.string().max(100).optional().or(z.literal('')),
  state: z.string().max(100).optional().or(z.literal('')),
  logoUrl: z.string().url('Invalid logo URL').max(500).optional().or(z.literal('')),
  aliases: z.array(z.string().trim()).default([]),
  studentStrength: z.number().int().min(0).optional().nullable(),
  status: CollegeStatusEnum.default('approved'),
  partnerStatus: PartnerStatusEnum.default('interested'),
  principalName: z.string().max(100).optional(),
  principalDesignation: z.string().max(100).optional(),
  coordinatorName: z.string().max(100).optional(),
  coordinatorEmail: z.string().email().max(150).optional().or(z.literal('')),
  coordinatorPhone: z.string().max(20).optional().or(z.literal('')),
  logoConsent: z.boolean().default(false),
  milestoneTarget: z.number().int().min(1).default(50),
});
export type CollegeInput = z.input<typeof CollegeInputSchema>;

export const UpdateCollegeSchema = z.object({
  name: z.string().min(2).max(200).trim().optional(),
  city: z.string().max(100).optional().or(z.literal('')),
  state: z.string().max(100).optional().or(z.literal('')),
  logoUrl: z.string().url().max(500).optional().or(z.literal('')),
  aliases: z.array(z.string().trim()).optional(),
  studentStrength: z.number().int().min(0).optional().nullable(),
  status: CollegeStatusEnum.optional(),
  partnerStatus: PartnerStatusEnum.optional(),
  principalName: z.string().max(100).optional(),
  principalDesignation: z.string().max(100).optional(),
  coordinatorName: z.string().max(100).optional(),
  coordinatorEmail: z.string().email().max(150).optional().or(z.literal('')),
  coordinatorPhone: z.string().max(20).optional().or(z.literal('')),
  logoConsent: z.boolean().optional(),
  milestoneTarget: z.number().int().min(1).optional(),
  circularIssued: z.boolean().optional(),
  kitSent: z.boolean().optional(),
});
export type UpdateCollegeInput = z.infer<typeof UpdateCollegeSchema>;

export const PartnerOnboardInputSchema = z.object({
  collegeId: z.string().min(1).optional(),
  collegeName: z.string().min(2).max(200).trim(),
  city: z.string().max(100).optional().or(z.literal('')),
  state: z.string().max(100).optional().or(z.literal('')),
  principalName: z.string().min(2, 'Principal / Director / HOD name required').max(100).trim(),
  principalDesignation: z.string().min(2, 'Designation required').max(100).trim(),
  coordinatorName: z.string().min(2, 'Institution SPOC name required').max(100).trim(),
  coordinatorEmail: z.string().email('Valid SPOC email required').max(150).trim(),
  coordinatorPhone: z.string().min(10, 'Valid 10-digit phone number required').max(15).trim(),
  logoUrl: z.string().url().max(500).optional().or(z.literal('')),
  logoConsent: z.boolean().default(false),
});
export type PartnerOnboardInput = z.infer<typeof PartnerOnboardInputSchema>;

export const AwardCategoryInputSchema = z.object({
  id: z.string().min(2).max(100),
  name: z.string().min(2).max(150),
  description: z.string().min(5).max(500),
  ruleType: z.enum(['auto', 'manual']),
  ruleConfig: z.record(z.string(), z.any()).default({}),
  eligibilityNotes: z.string().max(500).optional(),
  active: z.boolean().default(true),
  displayOrder: z.number().int().default(0),
});
export type AwardCategoryInput = z.infer<typeof AwardCategoryInputSchema>;

export const AssignAwardInputSchema = z.object({
  categoryId: z.string().min(1),
  collegeId: z.string().min(1),
  note: z.string().max(500).optional(),
  published: z.boolean().default(false),
});
export type AssignAwardInput = z.infer<typeof AssignAwardInputSchema>;

export const MergeCollegesSchema = z.object({
  sourceCollegeId: z.string().min(1, 'Source college ID required'),
  targetCollegeId: z.string().min(1, 'Target college ID required'),
  reason: z.string().min(3).max(300).default('Admin duplicate consolidation'),
});
export type MergeCollegesInput = z.infer<typeof MergeCollegesSchema>;

export const LeaderboardConfigSchema = z.object({
  editionSlug: z.string().default('2026'),
  sizeThreshold: z.number().int().min(1).default(2000),
  pointsPerVerifiedParticipant: z.number().min(0).default(1),
  pointsPerIdeaSubmission: z.number().min(0).default(5),
  pointsPerAttendanceConfirmation: z.number().min(0).default(3),
  minVerifiedToAppear: z.number().int().min(1).default(1),
  targetRegistrations: z.number().int().min(1).default(500),
  frozen: z.boolean().default(false),
  publicDisplayMode: PublicDisplayModeEnum.default('recognition'),
  publicDisplayLabel: z.string().default('Campus Spotlight'),
  showRankNumbersInTop10: z.boolean().default(true),
  spotlightCollegeId: z.string().nullable().optional(),
  spotlightHeadline: z.string().nullable().optional(),
  spotlightText: z.string().nullable().optional(),
  spotlightImageUrl: z.string().nullable().optional(),
});
export type LeaderboardConfigInput = z.infer<typeof LeaderboardConfigSchema>;

export const RevokeRegistrationSchema = z.object({
  reason: z.string().min(3, 'Revocation reason must be at least 3 characters').max(500),
});
export type RevokeRegistrationInput = z.infer<typeof RevokeRegistrationSchema>;

export interface CollegeRecord {
  id: string;
  name: string;
  normalized_name: string;
  aliases: string[];
  city?: string | null;
  state?: string | null;
  logo_url?: string | null;
  student_strength?: number | null;
  size_category: CollegeSizeCategory;
  status: CollegeStatus;
  partner_status: PartnerStatus;
  principal_name?: string | null;
  principal_designation?: string | null;
  coordinator_name?: string | null;
  coordinator_email?: string | null;
  coordinator_phone?: string | null;
  logo_consent: boolean;
  logo_consent_at?: string | null;
  milestone_target: number;
  circular_issued: boolean;
  kit_sent: boolean;
  coordinator_access_token?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AwardCategoryRecord {
  id: string;
  name: string;
  description: string;
  rule_type: 'auto' | 'manual';
  rule_config: Record<string, any>;
  eligibility_notes?: string | null;
  active: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface AwardRecord {
  id: string;
  category_id: string;
  college_id: string;
  college_name?: string;
  category_name?: string;
  awarded_at: string;
  note?: string | null;
  published: boolean;
  certificate_generated: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LeaderboardRow {
  rank: number;
  college_id: string;
  college_name: string;
  city?: string | null;
  state?: string | null;
  logo_url?: string | null;
  student_strength?: number | null;
  size_category: CollegeSizeCategory;
  verified_participants: number;
  idea_submissions: number;
  confirmed_attendances: number;
  score: number;
  per_capita: number | null;
  rank_change_24h?: number | 'new';
  rank_change_7d?: number | 'new';
  last_point_at?: string | null;
  tier_badge?: string;
}

export interface CollegeDetailResponse {
  college: CollegeRecord;
  rank_overall: number | null;
  rank_size: number | null;
  rank_per_capita: number | null;
  rank_rising: number | null;
  total_score: number;
  verified_participants: number;
  idea_submissions: number;
  confirmed_attendances: number;
  per_capita: number | null;
  points_to_next_rank: number;
  next_rank_college_name: string | null;
  theme_breakdown: Record<string, number>;
  recognition_status?: string;
}

export interface CollegeCoordinatorPortalResponse {
  college: {
    id: string;
    name: string;
    city?: string | null;
    state?: string | null;
    logoUrl?: string | null;
    partnerStatus: PartnerStatus;
    principalName?: string | null;
    principalDesignation?: string | null;
    coordinatorName?: string | null;
    coordinatorEmail?: string | null;
    coordinatorPhone?: string | null;
    milestoneTarget: number;
    circularIssued: boolean;
    kitSent: boolean;
  };
  metrics: {
    verifiedParticipants: number;
    registeredTeams: number;
    ideaSubmissions: number;
    confirmedAttendances: number;
    milestoneTarget: number;
    milestoneProgressPercent: number;
    nextMilestoneRemaining: number;
  };
  themeBreakdown: Record<string, number>;
  leadingAwards: Array<{
    categoryId: string;
    categoryName: string;
    description: string;
    status: 'leading' | 'eligible';
  }>;
  publishedAwards: Array<{
    categoryId: string;
    categoryName: string;
    note?: string | null;
    awardedAt: string;
  }>;
}



