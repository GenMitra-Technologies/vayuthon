// Shared presentation-only contract. Do not import this into operational flows.
import type { RegistrationPlanId } from './registration-plans.ts';
import type { ParticipantStatus } from './participant-affiliation.ts';

export const SHOWCASE_MODES = ['live', 'combined', 'showcase'] as const;
export const SHOWCASE_AUDIENCES = ['super_admin', 'admin_staff'] as const;
export const SHOWCASE_STATUSES = ['draft', 'pending_payment', 'confirmed', 'waitlisted', 'cancelled', 'checked_in'] as const;
export const SHOWCASE_TRACKS = ['software', 'hardware', 'hybrid', 'deeptech_other'] as const;
export const SHOWCASE_PAYMENT_STATUSES = ['not_started', 'pending', 'paid', 'failed', 'refunded'] as const;
export const SHOWCASE_ACCOMMODATION_STATUSES = ['not_applied', 'pending', 'approved', 'rejected', 'cancelled'] as const;
export const SHOWCASE_ID_PATTERN = /^SHOWCASE-[A-Z0-9-]{2,36}$/;
export const SHOWCASE_PAGE_SIZE = 30;
export const SHOWCASE_TEAM_SIZE_LIMIT = 20;
export const SHOWCASE_IMPORT_LIMIT = 30;
export const SHOWCASE_DISCLOSURE = 'Presentation session includes synthetic squad registrations and simulated payments. This is not an official event count, payment record, or report.';

export type ShowcaseMode = typeof SHOWCASE_MODES[number];
export type ShowcaseAudience = typeof SHOWCASE_AUDIENCES[number];
export type ShowcaseSquadStatus = typeof SHOWCASE_STATUSES[number];
export type ShowcaseTrack = typeof SHOWCASE_TRACKS[number];
export type ShowcasePaymentStatus = typeof SHOWCASE_PAYMENT_STATUSES[number];
export type ShowcaseAccommodationStatus = typeof SHOWCASE_ACCOMMODATION_STATUSES[number];

export type ShowcaseSettings = { enabled: boolean; mode: ShowcaseMode; audience: ShowcaseAudience; revision: number };
export type ShowcasePlan = { id: RegistrationPlanId; name: string; price: number; mealsIncluded: boolean; spotSurcharge: number };
export type ShowcaseMemberInput = {
  name: string;
  email?: string;
  mobile?: string;
  college?: string;
  department?: string;
  academicYear?: string;
  degree?: string;
  graduationYear?: number;
  participantStatus?: ParticipantStatus;
  organization?: string;
  jobRole?: string;
  role: 'captain' | 'member';
  completed: boolean;
};
export type ShowcaseAccommodationInput = {
  status: ShowcaseAccommodationStatus;
  places?: number;
  origin?: string;
  arrival?: string;
  remarks?: string;
};
export type ShowcaseRecordInput = {
  squadId: string;
  teamName: string;
  registeredAt: string;
  status: ShowcaseSquadStatus;
  institution: string;
  track: ShowcaseTrack;
  category?: string;
  problemStatement: string;
  projectTitle?: string;
  projectDescription?: string;
  hardwareDetails?: string;
  members: ShowcaseMemberInput[];
  planId: RegistrationPlanId;
  registrationKind: 'regular' | 'spot';
  paymentStatus: ShowcasePaymentStatus;
  paymentDate?: string;
  accommodation?: ShowcaseAccommodationInput;
};
export type ShowcaseRecord = Omit<ShowcaseRecordInput, 'members' | 'accommodation'> & {
  members: (ShowcaseMemberInput & { email: string; mobile: string })[];
  accommodation: ShowcaseAccommodationInput;
  payment: {
    planName: string;
    baseFee: number;
    surcharge: number;
    total: number;
    currency: 'INR';
    status: ShowcasePaymentStatus;
    reference: string | null;
    date: string | null;
    mealsEligible: boolean;
  };
  sampleInvoice: { label: 'Sample invoice — simulation only'; reference: string; date: string; lines: { label: string; amount: number }[]; total: number; currency: 'INR' } | null;
  timeline: { label: string; at: string }[];
};
export type ShowcaseEntry = { id: string; revision: number; record: ShowcaseRecord };
export type ShowcaseAuditEntry = { id: string; actor: string; action: string; squadId: string | null; createdAt: string };
export type ShowcaseAdminResponse = {
  settings: ShowcaseSettings;
  records: ShowcaseEntry[];
  audit: ShowcaseAuditEntry[];
  plans: ShowcasePlan[];
  teamLimits: { min: number; max: number };
  counts: { live: number; showcase: number; liveConfirmed: number; showcaseConfirmed: number };
};
export type ShowcaseCommand =
  | { action: 'settings'; payload: Omit<ShowcaseSettings, 'revision'> & { expectedRevision: number } }
  | { action: 'disable'; payload: Record<string, never> }
  | { action: 'save'; payload: { id?: string; expectedRevision?: number; record: ShowcaseRecordInput } }
  | { action: 'import'; payload: { records: ShowcaseRecordInput[] } }
  | { action: 'delete'; payload: { id: string; expectedRevision: number } };
export type DirectorySquad = {
  id: string;
  squadId: string;
  teamName: string;
  registeredAt: string;
  status: ShowcaseSquadStatus;
  institution: string;
  track: ShowcaseTrack;
  category?: string;
  problemStatement: string;
  teamSize: number;
  projectTitle?: string;
  projectDescription?: string;
};
export type ShowcasePresentationResponse = {
  mode: ShowcaseMode;
  disclosure: string | null;
  records: DirectorySquad[];
  matched: number;
  total: number;
  page: number;
  pageSize: number;
  revision: number;
};
export type ShowcasePresentationDetail = {
  mode: ShowcaseMode;
  disclosure: string | null;
  revision: number;
  record: DirectorySquad;
  // Only synthetic profiles can include complete simulated details. Never project live PII or finance.
  details?: ShowcaseRecord;
};

/** Read-only projections used only inside an authorized presentation session. */
export type PresentationSession = { mode: ShowcaseMode; disclosure: string | null; revision: number };
export type ShowcaseDashboardRow = DirectorySquad & {
  plan: RegistrationPlanId;
  paymentStatus: ShowcasePaymentStatus;
  simulatedAmountPaid: number;
  members: { name: string; role: 'captain' | 'member'; college?: string; degree?: string }[];
};
export type ShowcaseDashboardSnapshot = PresentationSession & { records: ShowcaseDashboardRow[] };
export const PRESENTATION_ACCOUNT_ROLES = ['captain', 'participant'] as const;
export const PRESENTATION_PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
export type PresentationAccount = {
  id: string;
  displayName: string;
  role: typeof PRESENTATION_ACCOUNT_ROLES[number];
  createdAt: string;
};
export type PresentationPayment = {
  id: string;
  squadId: string;
  teamName: string;
  status: typeof PRESENTATION_PAYMENT_STATUSES[number];
  amount: number;
  currency: 'INR';
  paymentDate: string | null;
};
export type PresentationPage<T> = PresentationSession & {
  records: T[];
  matched: number;
  total: number;
  page: number;
  pageSize: number;
};
export type PresentationOverview = PresentationSession & {
  counts: {
    squads: number;
    confirmed: number;
    accounts: number;
    payments: number;
    paidPayments: number;
    paidAmount: number;
    currency: 'INR';
  };
};
