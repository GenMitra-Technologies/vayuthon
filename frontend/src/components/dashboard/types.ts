import type { ParticipantAffiliation } from '../../../../shared/participant-affiliation';
export interface AuthUser {
  canChangeLoginEmail?: boolean;
  id: string;
  email: string;
  fullName: string;
  profileComplete?: boolean;
  role: 'super_admin' | 'admin' | 'judge' | 'reviewer' | 'mentor' | 'captain' | 'participant' | 'volunteer' | 'onboarder' | 'helpdesk' | 'coordinator' | 'ambassador';
  roles?: AuthUser['role'][];
  phone?: string;
  organization?: string;
  bio?: string;
  expertiseDomains?: string[];
  isSystemToken?: boolean;
  isAdminImpersonation?: boolean;
  impersonation?: { mode?: 'squad' | 'account'; teamId?: string; teamName?: string; targetUserId?: string; targetFullName?: string; targetRole?: AuthUser['role']; reason: string; sessionId: string; expiresAt: string; adminEmail?: string };
  troubleshootingMode?: boolean;
  ambassadorProfile?: {
    referralCode?: string | null;
    category?: string;
    status?: string;
    college?: string;
  } | null;
  spotRegistrationAuthorized?: boolean;
  publicId?: string;
  shareWithSponsors?: boolean;
  linkedinUrl?: string;
  githubUrl?: string;
  futurePlan?: string;
  abroadTargetCountries?: string[];
  abroadTargetIntake?: string;
  abroadTargetDegree?: string;
  resumeUrl?: string;
  participantStatus?: 'student' | 'alumni' | 'professional' | 'independent' | null;
  college?: string | null;
  collegeId?: string | null;
  degree?: string | null;
  graduationYear?: number | string | null;
  jobRole?: string | null;
}

export interface TeamParticipant extends ParticipantAffiliation {
  confirmationStatus?: 'pending' | 'confirmed';
  confirmedAt?: string | null;
  id: string;
  name: string;
  email: string;
  phone: string;
  college: string;
  degree: string;
  graduationYear: number | null;
  isCaptain: boolean;
  checkedInAt?: string | null;
}

export interface TeamPayment {
  orderId: string;
  provider: string;
  method?: string;
  invoiceNumber?: string;
  amount: number;
  status: string;
  receipt: string;
  verifiedAt?: string;
}

export interface TeamSubmission {
  id: string;
  title: string;
  summary: string;
  github_url: string;
  demo_video_url?: string;
  source_archive_url?: string | null;
  evidence_url?: string | null;
  results_summary?: string | null;
  live_demo_url?: string;
  pitch_deck_url?: string;
  tech_stack: string[];
  status: string;
  submitted_at: string;
}

export interface TeamDocumentationSubmission {
  id: string;
  documentation_url: string;
  status: string;
  submitted_at: string;
  updated_at: string;
}

export interface TeamData {
  teamEditsEnabled?: boolean;
  hasPaymentReceipt?: boolean;
  planChangeCancelsCheckout?: boolean;
  checkoutClosed?: boolean;
  planChangeOptions?: Array<{ id: string; name: string; price: number }>;
  id: string;
  publicId?: string;
  teamName: string;
  problemStatementTitle: string;
  solutionMedium: string;
  captain: {
    name: string;
    email: string;
    phone: string;
    isMe: boolean;
  };
  status: string;
  registrationPlan?: string | null;
  originalPrice?: number | null;
  couponDiscount?: number;
  amountPaid?: number;
  withdrawal?: { canWithdraw: boolean; paid: boolean; paidWithdrawalEnabled: boolean };
  feedbackToken?: string;
  hardwareDetails?: string;
  tableNumber?: string | null;
  wifi?: {
    ssid: string;
    password: string;
    zone?: string;
  };
  safetyClearanceRequired?: boolean;
  safetyCleared?: boolean;
  participants?: TeamParticipant[];
  payment?: TeamPayment | null;
  submission?: TeamSubmission | null;
  documentationSubmission?: TeamDocumentationSubmission | null;
  pendingConfirmations?: number;
  submissionProgress?: { documentation: boolean; finalLinks: boolean };
  referralCode?: string;
  referralLink?: string;
  paidReferralCount?: number;
  rewardEligible?: boolean;
  topReferrer?: boolean;
  topReferrerThreshold?: number;
  publicTopReferrersEnabled?: boolean;
  showInTopReferrers?: boolean;
}

export interface MentorTeam {
  id: string;
  teamName: string;
  problemStatement: string;
  medium: string;
  status: string;
  hardwareDetails?: string;
  captainName: string;
  captainEmail: string;
  participantCount: number;
  participants: Array<{
    name: string;
    email: string;
    college: string;
    isCaptain: boolean;
  }>;
  submission?: TeamSubmission | null;
  referralCode?: string;
  referralLink?: string;
  paidReferralCount?: number;
}

export interface VolunteerParticipant {
  id: string;
  name: string;
  email: string;
  phone: string;
  college: string;
  degree: string;
  graduationYear: number | null;
  isCaptain: boolean;
  checkedInAt?: string | null;
  teamId: string;
  teamName: string;
  solutionMedium: string;
  teamStatus: string;
}

export type DashboardSection =
  | 'squad'
  | 'team'
  | 'accommodation'
  | 'profile'
  | 'privacy'
  | 'eventFeedback'
  | 'payment'
  | 'referrals'
  | 'checkinPass'
  | 'complaints'
  | 'network'
  | 'register'
  | 'deliverables'
  | 'project-report'
  | 'presentation'
  | 'mentorTickets'
  | 'credentials'
  | 'deliberation'
  | 'judge'
  | 'reviewer'
  | 'judgeQueue'
  | 'mentor'
  | 'mentorTeams'
  | 'volunteer'
  | 'eventBadges'
  | 'volunteerScan'
  | 'volunteerRedeem'
  | 'volunteerVisitors'
  | 'volunteerRoster'
  | 'onboarder'
  | 'helpdeskRegistration'
  | 'helpdeskLeads'
  | 'onboarderOverview'
  | 'onboarderPayments'
  | 'onboarderVisitors'
  | 'onboarderVisitorList'
  | 'onboarderCollections'
  | 'helpdesk'
  | 'coordinator'
  | 'coordinatorTasks'
  | 'coordinatorIncidents'
  | 'coordinatorContent'
  | 'ambassador'
  | 'ambassadorMilestones'
  | 'admin';
export type DashboardTab = DashboardSection; // Backwards-compatible alias

export type { AdminSubView } from './admin-navigation';

export interface SquadComplaint {
  id: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  description: string;
  zone_or_table: string;
  status: 'open' | 'assigned' | 'in_progress' | 'resolved' | 'escalated';
  action_taken_type?: string | null;
  resolution_note?: string | null;
  internal_admin_notes?: string | null;
  coordinator_instructions?: string | null;
  assigned_coordinator_id?: string | null;
  created_at: string;
  updated_at: string;
  resolved_at?: string | null;
  assigned_coordinator?: {
    id: string;
    full_name: string;
    email?: string;
  } | null;
  team?: {
    id: string;
    team_name: string;
    table_number?: string;
  };
  complainant?: {
    id: string;
    full_name: string;
    email: string;
    phone?: string;
  };
}

export interface CoordinatorActionRecord {
  id: string;
  coordinator_id: string;
  admin_id: string;
  action_type: 'warning' | 'reassign_zone' | 'revoke_operations' | 'role_downgrade' | 'deactivate';
  reason: string;
  complaint_id?: string | null;
  new_zone?: string | null;
  created_at: string;
  coordinator?: {
    id: string;
    full_name: string;
    email: string;
  };
  admin?: {
    id: string;
    full_name: string;
    email: string;
  };
  complaint?: {
    id: string;
    title: string;
    category: string;
    severity: string;
  } | null;
}

export interface StatusNotification {
  type: 'success' | 'error';
  text: string;
}

export interface AdminRegistrationSummary {
  totalSquads: number;
  totalBuilders: number;
  hardwareHybridCount: number;
  softwareCount: number;
  confirmedCount: number;
}

export interface AdminOverviewRequestCounts {
  accommodationPending: number | null;
  ambassadorPending: number | null;
  waitlistActive?: number | null;
}
