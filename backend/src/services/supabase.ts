import { cashfreeOrdersForPlanChange, isPlanChangeCaptain, pendingRegistrationPlanOptions, planChangeLocked } from './pending-registration-plan.ts';
import { WorkflowEmailService } from './database/workflow-emails.ts';
import { AccommodationService } from './database/accommodation.ts';
import type { AdditionalRole, AdditionalStaffRole } from '../../../shared/staff-roles.ts';
import type { PaymentCapture } from './payment-capture.ts';
import type { AdminRegistrationView } from './admin-roster.ts';
import type { ConsentEvent } from './consent.ts';
import type { RoundKind } from './jury-rounds.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { EventFeedbackRecord, FeedbackFilters } from '../types/event-feedback.ts';
import type {
  CollegeRecord,
  CollegeInput,
  UpdateCollegeInput,
  LeaderboardConfigInput,
  LeaderboardRow,
  CollegeDetailResponse,
} from '../types/index.ts';
import type { DatabaseConnection } from './database/connection.ts';
import { mockStorage } from './database/mock-storage.ts';
import { SquadsService } from './database/squads.ts';
import { ParticipantConsentService } from './database/consent.ts';
import { ConductDataService } from './database/conduct.ts';
import { JudgingService } from './database/judging.ts';
import { EventConfigService } from './database/event-config.ts';
import { RegistrationService } from './database/registration.ts';
import { RegistrationRemindersService } from './database/registration-reminders.ts';
import { PaymentsService, type GatewayRefund } from './database/payments.ts';
import { VisitorsService } from './database/visitors.ts';
import { FeedbackService } from './database/feedback.ts';
import { AccountsService } from './database/accounts.ts';
import { ReviewerProjectsService } from './database/reviewer-projects.ts';
import { SubmissionsService } from './database/submissions.ts';
import { StaffAssignmentsService } from './database/staff-assignments.ts';
import { CheckInService } from './database/check-in.ts';
import { CoordinatorOperationsService } from './database/coordinator-operations.ts';
import { EventContentService } from './database/event-content.ts';
import { PresentationsService } from './database/presentations.ts';
import { MentorTicketsService } from './database/mentor-tickets.ts';
import { RedemptionsService } from './database/redemptions.ts';
import { ShowcaseService } from './database/showcase.ts';
import { CredentialsService } from './database/credentials.ts';
import { CollegesService } from './database/colleges.ts';
import { CollegeLeaderboardService } from './database/college-leaderboard.ts';
import { AwardsService } from './database/awards.ts';
import { AmbassadorsService } from './database/ambassadors.ts';
import { ReferralsService } from './database/referrals.ts';
import { AnalyticsService } from './database/analytics.ts';

export interface SupabaseEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  CONDUCT_SCORING_ENABLED?: string;
}

export { mockStorage };

export class DatabaseService {
  private environment = 'development';
  private client: SupabaseClient | null = null;
  private isLive = false;
  private conductScoringEnabled = false;
  private allowMock = false;
  private supabaseUrl: string = '';
  private supabaseAnonKey: string = '';
  private serviceRoleKey: string = '';
  private publicSiteUrl: string = 'https://vayuthon.genmitra.com';

  private readonly squadsService: SquadsService;
  private readonly participantConsentService: ParticipantConsentService;
  private readonly conductDataService: ConductDataService;
  private readonly judgingService: JudgingService;
  private readonly eventConfigService: EventConfigService;
  private readonly registrationService: RegistrationService;
  private readonly registrationRemindersService: RegistrationRemindersService;
  private readonly paymentsService: PaymentsService;
  private readonly visitorsService: VisitorsService;
  private readonly feedbackService: FeedbackService;
  readonly accommodation: AccommodationService;
  readonly workflowEmails: WorkflowEmailService;
  private readonly accountsService: AccountsService;
  readonly reviewerProjects: ReviewerProjectsService;
  private readonly submissionsService: SubmissionsService;
  private readonly staffAssignmentsService: StaffAssignmentsService;
  private readonly checkInService: CheckInService;
  private readonly coordinatorOperationsService: CoordinatorOperationsService;
  private readonly eventContentService: EventContentService;
  private readonly presentationsService: PresentationsService;
  private readonly mentorTicketsService: MentorTicketsService;
  private readonly redemptionsService: RedemptionsService;
  private readonly showcaseService: ShowcaseService;
  private readonly credentialsService: CredentialsService;
  private readonly collegesService: CollegesService;
  private readonly collegeLeaderboardService: CollegeLeaderboardService;
  private readonly awardsService: AwardsService;
  private readonly ambassadorsService: AmbassadorsService;
  private readonly referralsService: ReferralsService;
  private readonly analyticsService: AnalyticsService;

  constructor(env: SupabaseEnv & { USE_MOCK_STORAGE?: string; ENVIRONMENT?: string; ALLOW_MOCK_FOR_TESTS?: string; PUBLIC_SITE_URL?: string }) {
    if (env.PUBLIC_SITE_URL) {
      this.publicSiteUrl = env.PUBLIC_SITE_URL;
      if (mockStorage.config) {
        mockStorage.config.website_url = env.PUBLIC_SITE_URL;
      }
    }
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      this.supabaseUrl = env.SUPABASE_URL;
      this.supabaseAnonKey = env.SUPABASE_ANON_KEY || '';
      this.serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
      this.client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      });
      this.isLive = true;
    }
    const envName = (env.ENVIRONMENT || 'development').toLowerCase();
    this.environment = envName;
    // Production and staging stay fail-closed. Tests may opt in implicitly, but
    // an explicit false is honoured so the release gate is covered by tests.
    this.conductScoringEnabled = env.CONDUCT_SCORING_ENABLED === 'true' ||
      (env.CONDUCT_SCORING_ENABLED === undefined && !this.isLive && envName === 'test');
    const isStagingOrProd = envName === 'production' || envName === 'staging';
    if (isStagingOrProd && env.ALLOW_MOCK_FOR_TESTS !== 'true') {
      this.allowMock = false;
    } else {
      this.allowMock = env.USE_MOCK_STORAGE === 'true' || env.ENVIRONMENT === 'test';
    }

    const service = this;
    // Read current state so every domain uses the same connection and execution policy.
    const connection: DatabaseConnection = {
      get environment() { return service.environment; },
      get client() { return service.client; },
      get isLive() { return service.isLive; },
      get allowMock() { return service.allowMock; },
      get publicSiteUrl() { return service.publicSiteUrl; },
      get supabaseUrl() { return service.supabaseUrl; },
      get supabaseAnonKey() { return service.supabaseAnonKey; },
      get serviceRoleKey() { return service.serviceRoleKey; },
      get conductScoringEnabled() { return service.conductScoringEnabled; },
      assertCanExecute: () => this.assertCanExecute(),
    };
    this.accommodation = new AccommodationService(connection);
    this.workflowEmails = new WorkflowEmailService(connection);
    this.squadsService = new SquadsService(connection, this);
    this.participantConsentService = new ParticipantConsentService(connection, this);
    this.conductDataService = new ConductDataService(connection);
    this.judgingService = new JudgingService(connection, this);
    this.eventConfigService = new EventConfigService(connection, this);
    this.registrationService = new RegistrationService(connection, this);
    this.registrationRemindersService = new RegistrationRemindersService(connection, this);
    this.paymentsService = new PaymentsService(connection, this);
    this.visitorsService = new VisitorsService(connection);
    this.feedbackService = new FeedbackService(connection);
    this.accountsService = new AccountsService(connection, this);
    this.reviewerProjects = new ReviewerProjectsService(connection);
    this.submissionsService = new SubmissionsService(connection, this);
    this.staffAssignmentsService = new StaffAssignmentsService(connection, this);
    this.checkInService = new CheckInService(connection, this);
    this.coordinatorOperationsService = new CoordinatorOperationsService(connection, this);
    this.eventContentService = new EventContentService(connection, this);
    this.presentationsService = new PresentationsService(connection, this);
    this.mentorTicketsService = new MentorTicketsService(connection, this);
    this.redemptionsService = new RedemptionsService(connection, this);
    this.showcaseService = new ShowcaseService(connection, this);
    this.credentialsService = new CredentialsService(connection, this);
    this.collegesService = new CollegesService(connection, this);
    this.collegeLeaderboardService = new CollegeLeaderboardService(connection, this);
    this.awardsService = new AwardsService(connection, this);
    this.ambassadorsService = new AmbassadorsService(connection, this);
    this.referralsService = new ReferralsService(connection, this);
    this.analyticsService = new AnalyticsService(connection);
  }

  private assertCanExecute() {
    if (!this.isLive && !this.allowMock) {
      throw new Error('Database unconfigured: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be provided.');
    }
  }

  async projectReportOperation(args: {
    p_edition: string;
    p_action: string;
    p_actor: string;
    p_team?: string;
    p_revision?: number;
    p_notes?: Record<string, string>;
    p_reason?: string;
    p_email?: string;
    p_batch?: { teamId: string; revision: number }[];
  }) {
    this.assertCanExecute();
    if (!this.client) {
      if (args.p_action === 'read') return null;
      throw new Error('Project reports require a connected database.');
    }
    const { data, error } = await this.client.rpc('project_report_operation', args);
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  }

  async teamJoinCommand(actor: string, edition: string, action: string, payload: Record<string, unknown>, management = false) {
    return this.squadsService.teamJoinCommand(actor, edition, action, payload, management);
  }

  confirmations() {
    return this.participantConsentService.confirmations();
  }

  async collegeEligibleParticipants(participants: any[], edition = '2026') {
    return this.participantConsentService.collegeEligibleParticipants(participants, edition);
  }

  async recordConsentEvents(events: ConsentEvent[]) {
    return this.participantConsentService.recordConsentEvents(events);
  }

  async getCurrentConsent(email: string, edition: string) {
    return this.participantConsentService.getCurrentConsent(email, edition);
  }

  conduct() {
    return this.conductDataService.conduct();
  }

  async getConductSubjects(edition: string) {
    return this.conductDataService.getConductSubjects(edition);
  }

  juryWorkflow() {
    return this.judgingService.juryWorkflow();
  }

  async getJuryWorkflow(edition: string) {
    return this.judgingService.getJuryWorkflow(edition);
  }

  async juryAction(edition: string, actor: string, action: string, payload: any) {
    return this.judgingService.juryAction(edition, actor, action, payload);
  }

  async getPublicBroadcast(editionSlug: string) {
    return this.eventConfigService.getPublicBroadcast(editionSlug);
  }

  async getEventConfig(editionSlug: string) {
    return this.eventConfigService.getEventConfig(editionSlug);
  }

  async getInspirationAreas(editionSlug: string) {
    return this.eventConfigService.getInspirationAreas(editionSlug);
  }

  async getRegistrationCapacity(editionSlug: string, config?: Record<string, any>) {
    return this.registrationService.getRegistrationCapacity(editionSlug, config);
  }

  async getUnpaidRegistrations(editionSlug: string) {
    return this.registrationRemindersService.getUnpaidRegistrations(editionSlug);
  }

  async getPendingSquadAccounts(editionSlug: string) {
    return this.registrationRemindersService.getPendingSquadAccounts(editionSlug);
  }

  async getRegistrationFollowUpAccounts(editionSlug: string) {
    return this.registrationRemindersService.getRegistrationFollowUpAccounts(editionSlug);
  }

  async updateTeamReminder(teamId: string, updates: {
    reminders_sent_count?: number;
    last_reminder_sent_at?: string;
    unsubscribed_from_reminders?: boolean;
    checkout_started_at?: string;
  }) {
    return this.registrationRemindersService.updateTeamReminder(teamId, updates);
  }

  async unsubscribeFromReminders(teamId: string) {
    return this.registrationRemindersService.unsubscribeFromReminders(teamId);
  }

  async getDailySentReminderCount(editionSlug: string): Promise<number> {
    return this.registrationRemindersService.getDailySentReminderCount(editionSlug);
  }

  async getCompletingPaymentCount(editionSlug: string, windowMinutes = 15): Promise<number> {
    return this.registrationRemindersService.getCompletingPaymentCount(editionSlug, windowMinutes);
  }

  async joinWaitlist(entry: {
    editionSlug: string;
    name: string;
    email: string;
    phone: string;
    squadDetails?: Record<string, unknown>;
  }) {
    return this.registrationService.joinWaitlist(entry);
  }

  async getWaitlist(editionSlug: string, allPages = false) {
    return this.registrationService.getWaitlist(editionSlug, allPages);
  }

  async getWaitlistCount(editionSlug: string): Promise<number> {
    return this.registrationService.getWaitlistCount(editionSlug);
  }

  async markWaitlistNotified(id: string) {
    return this.registrationService.markWaitlistNotified(id);
  }

  async recordAbandonmentFeedback(params: {
    editionSlug: string;
    teamId: string;
    reason: string;
    notes?: string;
  }) {
    return this.registrationRemindersService.recordAbandonmentFeedback(params);
  }

  async getAbandonmentFeedbackSummary(editionSlug: string) {
    return this.registrationRemindersService.getAbandonmentFeedbackSummary(editionSlug);
  }

  async logSentEmail(entry: {
    editionSlug: string;
    recipientEmail: string;
    templateType: string;
    teamId?: string;
    subject: string;
    metadata?: Record<string, unknown>;
  }) {
    return this.registrationRemindersService.logSentEmail(entry);
  }

  async waitlistCaptainGrants(edition: string, captain?: string, team?: string) {
    this.assertCanExecute();
    if (!this.client) return [];
    let query = this.client.from('waitlist_captain_grants').select('waitlist_id, consumed_team_id').eq('edition_slug', edition);
    if (captain) query = query.eq('captain_id', captain);
    if (team) query = query.eq('consumed_team_id', team);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data || [];
  }

  async grantWaitlistCaptain(edition: string, waitlist: string, admin: string) {
    this.assertCanExecute();
    if (!this.client) throw new Error('Waitlist grants are unavailable.');
    const { error } = await this.client.rpc('grant_waitlist_captain', {
      p_edition: edition, p_waitlist: waitlist, p_admin: admin,
    });
    if (error) throw new Error(error.code === '23505' ? 'This captain already has a grant for this event.' : error.message);
  }

  async createTeamAtomic(params: {
    editionSlug: string;
    teamName: string;
    problemStatement: string;
    solutionMedium: string;
    theme?: string;
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    captainConsent: boolean;
    participants: Array<Record<string, unknown>>;
    fee: number;
    orderId: string | null;
    provider: string;
    plan?: string;
    originalPrice?: number;
    couponDiscount?: number;
    couponReservationId?: string | null;
    isSpotRegistration?: boolean;
    spotPrices?: { teamPass: number; meals: number; surcharge: number };
    isAdminRegistration?: boolean;
    deferredPublicCheckout?: boolean;
    waitlistActor?: string;
    attribution?: Record<string, unknown>;
  }) {
    return this.registrationService.createTeamAtomic(params);
  }

  async markPaymentSuccess(params: PaymentCapture) {
    return this.paymentsService.markPaymentSuccess(params);
  }

  async reserveDiscountCoupon(params: { editionSlug: string; code: string; email: string; teamName: string; orderId: string; originalAmount: number; teamId?: string }) {
    return this.paymentsService.reserveDiscountCoupon(params);
  }

  async attachDiscountReservationToPayment(reservationId: string, orderId: string) {
    return this.paymentsService.attachDiscountReservationToPayment(reservationId, orderId);
  }

  async attachDiscountReservationToTeam(reservationId: string, teamId: string, email: string) {
    return this.paymentsService.attachDiscountReservationToTeam(reservationId, teamId, email);
  }

  async finalizeFreeDiscountReservation(reservationId: string, teamId: string, email: string) {
    return this.paymentsService.finalizeFreeDiscountReservation(reservationId, teamId, email);
  }

  async releaseDiscountReservation(orderId: string) {
    return this.paymentsService.releaseDiscountReservation(orderId);
  }

  async getDiscountReservationForTeam(teamId: string) {
    return this.paymentsService.getDiscountReservationForTeam(teamId);
  }

  async cloneDiscountReservationForPayment(teamId: string, previousOrderId: string, orderId: string) {
    return this.paymentsService.cloneDiscountReservationForPayment(teamId, previousOrderId, orderId);
  }

  async listDiscountCoupons(editionSlug: string) {
    return this.paymentsService.listDiscountCoupons(editionSlug);
  }

  async saveDiscountCoupon(input: Record<string, any>, actorId?: string) {
    return this.paymentsService.saveDiscountCoupon(input, actorId);
  }

  async toggleDiscountCoupon(id: string, active: boolean) {
    return this.paymentsService.toggleDiscountCoupon(id, active);
  }

  async getPayment(orderId: string) {
    return this.paymentsService.getPayment(orderId);
  }

  async changePendingRegistrationPlan(params: {
    teamId: string; actorId: string; actorEmail: string; currentPlan: string; plan: string; expectedPrice: number;
    cancelledCashfreeOrderIds?: string[];
  }) {
    this.assertCanExecute();
    if (this.isLive && this.client) {
      const closed = params.cancelledCashfreeOrderIds || [];
      const { error } = await this.client.rpc(closed.length ? 'change_registration_plan_after_cashfree' : 'change_pending_registration_plan', {
        ...(closed.length ? { p_cancelled_cashfree_orders: closed } : {}),
        p_team_id: params.teamId, p_actor_id: params.actorId, p_actor_email: params.actorEmail,
        p_current_plan: params.currentPlan, p_new_plan: params.plan, p_expected_price: params.expectedPrice,
      });
      if (error) throw error;
      return;
    }
    const team: any = mockStorage.teams.find(row => row.id === params.teamId);
    if (!team || !isPlanChangeCaptain(team, { id: params.actorId, email: params.actorEmail })) throw new Error('Only the squad captain can change the registration plan.');
    const reserved = mockStorage.couponRedemptions.some(row => row.team_id === team.id && ['reserved', 'redeemed'].includes(String(row.status)));
    const payments = mockStorage.payments.filter(row => row.team_id === team.id);
    const selected = pendingRegistrationPlanOptions({ ...team, payments }, mockStorage.config)
      .find(plan => plan.id === params.plan && plan.price === params.expectedPrice);
    const existing = cashfreeOrdersForPlanChange({ ...team, payments });
    const closed = params.cancelledCashfreeOrderIds || [];
    if (existing.length !== closed.length || !existing.every(row => closed.includes(row.order_id))) {
      throw new Error(planChangeLocked);
    }
    const current = team.registration_plan || team.registration_plan_id;
    if (reserved || !selected || current !== params.currentPlan) throw new Error(planChangeLocked);
    for (const order of existing) {
      order.plan_change_retired_at = new Date().toISOString();
      order.status = 'failed';
    }
    if (closed.length) team.checkout_started_at = null;
    const previousPrice = team.original_price;
    team.registration_plan = team.registration_plan_id = selected.id;
    team.original_price = selected.price;
    if (team.spot_registration_surcharge != null || team.spot_team_pass_price != null || team.spot_team_pass_meals_price != null) {
      team.spot_registration_surcharge = selected.price - (selected.id === 'team_pass' ? 499 : 1199);
    }
    mockStorage.teamChangeAudit.push({ team_id: team.id, actor_id: params.actorId, action: 'registration_plan_changed',
      details: { from: current, to: selected.id, previousPrice, price: selected.price } });
  }

  async createPaymentAttempt(params: {
    teamId: string;
    editionSlug: string;
    provider: 'razorpay' | 'cashfree';
    orderId: string;
    amount: number;
    amountSubunits: number;
    currency: string;
    receipt: string;
    firstAttempt?: { expectedPlan: string };
  }) {
    return this.paymentsService.createPaymentAttempt(params);
  }

  async createHelpdeskPaymentLink(params: { tokenHash: string; teamId: string; orderId: string; createdBy: string; expiresAt: string }) {
    return this.paymentsService.createHelpdeskPaymentLink(params);
  }

  async getHelpdeskPaymentLink(tokenHash: string) {
    return this.paymentsService.getHelpdeskPaymentLink(tokenHash);
  }

  async prepareExistingSquadCollection(input: Parameters<PaymentsService['prepareExistingSquadCollection']>[0]) {
    return this.paymentsService.prepareExistingSquadCollection(input);
  }

  async searchHelpdeskSquads(query: string, editionSlug: string, limit = 25) {
    return this.paymentsService.searchHelpdeskSquads(query, editionSlug, limit);
  }

  async listHelpdeskLeads(...args: Parameters<PaymentsService['listHelpdeskLeads']>) {
    return this.paymentsService.listHelpdeskLeads(...args);
  }

  createManualCrmLead(...args: Parameters<PaymentsService['createManualCrmLead']>) { return this.paymentsService.createManualCrmLead(...args); }
  listManualCrmLeads(...args: Parameters<PaymentsService['listManualCrmLeads']>) { return this.paymentsService.listManualCrmLeads(...args); }
  updateManualCrmLead(...args: Parameters<PaymentsService['updateManualCrmLead']>) { return this.paymentsService.updateManualCrmLead(...args); }

  getCrmManagerReport(editionSlug: string) {
    return this.paymentsService.getCrmManagerReport(editionSlug);
  }

  getCrmPaymentSnapshot(...args: Parameters<PaymentsService['getCrmPaymentSnapshot']>) {
    return this.paymentsService.getCrmPaymentSnapshot(...args);
  }

  listCrmOwners() { return this.paymentsService.listCrmOwners(); }

  updateHelpdeskLead(...args: Parameters<PaymentsService['updateHelpdeskLead']>) {
    return this.paymentsService.updateHelpdeskLead(...args);
  }

  updateHelpdeskUserLead(...args: Parameters<PaymentsService['updateHelpdeskUserLead']>) {
    return this.paymentsService.updateHelpdeskUserLead(...args);
  }

  async confirmCashPayment(orderId: string, confirmedBy: string, method: 'cash' | 'upi' = 'cash', reference?: string) {
    return this.paymentsService.confirmCashPayment(orderId, confirmedBy, method, reference);
  }

  async findPaymentCollection(query: string) {
    return this.paymentsService.findPaymentCollection(query);
  }

  async recordVisitor(params: { editionSlug: string; fullName: string; phone?: string; email?: string; organization?: string; purpose?: string; recordedBy: string; fee: number; paymentStatus: 'not_required' | 'paid'; paymentMethod?: 'cash' | 'upi'; paymentReference?: string }) {
    return this.visitorsService.recordVisitor(params);
  }

  async listVisitors(editionSlug: string) {
    return this.visitorsService.listVisitors(editionSlug);
  }

  async verifyVisitor(publicId: string, editionSlug: string, verifiedBy: string) {
    return this.visitorsService.verifyVisitor(publicId, editionSlug, verifiedBy);
  }

  async getOnboarderOverview(editionSlug: string) {
    return this.visitorsService.getOnboarderOverview(editionSlug);
  }

  async recordEventFeedback(input: Pick<EventFeedbackRecord, 'edition_slug' | 'submission_id' | 'payload_hash' | 'category' | 'rating' | 'category_ratings' | 'message' | 'name' | 'email' | 'user_id'>) {
    return this.feedbackService.recordEventFeedback(input);
  }

  async listEventFeedback(edition: string, filters: FeedbackFilters) {
    return this.feedbackService.listEventFeedback(edition, filters);
  }

  async getEventFeedbackStats(edition: string) {
    return this.feedbackService.getEventFeedbackStats(edition);
  }

  async reviewEventFeedback(edition: string, id: string, input: { status: EventFeedbackRecord['status']; internalNotes: string }) {
    return this.feedbackService.reviewEventFeedback(edition, id, input);
  }

  async getFeedbackTeam(token: string) {
    return this.feedbackService.getFeedbackTeam(token);
  }

  async recordProjectFeedback(params: { teamId: string; editionSlug: string; name?: string; email?: string; rating: number; feedback: string }) {
    return this.feedbackService.recordProjectFeedback(params);
  }

  async recordGatewayRefund(refund: GatewayRefund) {
    return this.paymentsService.recordGatewayRefund(refund);
  }

  async markPaymentFailed(orderId: string): Promise<{
    processed: boolean;
    ignored: boolean;
    attemptStatus: string;
    paymentStatus: string;
    currentStatus: string;
    reason?: string;
  }> {
    return this.paymentsService.markPaymentFailed(orderId);
  }

  async markPaymentCancelled(orderId: string) {
    return this.paymentsService.markPaymentCancelled(orderId);
  }

  async listRegistrations(editionSlug = '2026', view: AdminRegistrationView = 'full') {
    return this.registrationService.listRegistrations(editionSlug, view);
  }

  async upgradeRegistrationPlan(teamId: string, actorId: string) {
    return this.registrationService.upgradeRegistrationPlan(teamId, actorId);
  }

  async cancelRegistrationPlanUpgrade(teamId: string, orderId: string, actorId: string) {
    return this.registrationService.cancelRegistrationPlanUpgrade(teamId, orderId, actorId);
  }

  async exportSponsorTalentDirectory(editionSlug = '2026'): Promise<string> {
    return this.registrationService.exportSponsorTalentDirectory(editionSlug);
  }

  async updateConfig(editionSlug: string, updates: Record<string, unknown>) {
    return this.eventConfigService.updateConfig(editionSlug, updates);
  }

  async signUpUser(params: {
    email: string;
    password: string;
    fullName: string;
    role?: string;
    phone?: string;
    organization?: string;
    spotRegistrationAuthorized?: boolean;
    autoConfirm?: boolean;
    shareWithSponsors?: boolean;
    linkedinUrl?: string;
    githubUrl?: string;
  }) {
    return this.accountsService.signUpUser(params);
  }

  async signInUser(params: { email: string; password: string }) {
    return this.accountsService.signInUser(params);
  }

  async requestLoginEmailChange(params: { userId: string; currentEmail: string; newEmail: string; password: string }) {
    return this.accountsService.requestLoginEmailChange(params);
  }

  async resendConfirmationEmail(email: string, redirectTo?: string) {
    return this.accountsService.resendConfirmationEmail(email, redirectTo);
  }

  async requestPasswordReset(email: string) {
    return this.accountsService.requestPasswordReset(email);
  }

  async recoverPassword(tokenHash: string, password: string) {
    return this.accountsService.recoverPassword(tokenHash, password);
  }

  refreshBrowserSession(refreshToken: string) {
    return this.accountsService.refreshBrowserSession(refreshToken);
  }

  revokeBrowserSession(accessToken: string) {
    return this.accountsService.revokeBrowserSession(accessToken);
  }

  async getUserByToken(token: string, options?: { restoreProfile?: boolean }) {
    return this.accountsService.getUserByToken(token, options);
  }

  async getSquadImpersonationByToken(token: string) {
    return this.accountsService.getSquadImpersonationByToken(token);
  }

  async createSquadImpersonation(teamId: string, admin: { id: string; email: string }, reason: string) {
    return this.accountsService.createSquadImpersonation(teamId, admin, reason);
  }

  async createAccountImpersonation(target: { id: string; email: string }, admin: { id: string; email: string }, reason: string) {
    return this.accountsService.createAccountImpersonation(target, admin, reason);
  }

  async endSquadImpersonation(sessionId: string, adminId: string) {
    return this.accountsService.endSquadImpersonation(sessionId, adminId);
  }

  async getStaffRoleGrants(profileId: string) {
    return this.accountsService.getStaffRoleGrants(profileId);
  }

  async getRoleGrants(profileId: string): Promise<AdditionalRole[]> {
    const grants = await this.accountsService.getStaffRoleGrants(profileId);
    // An approved, linked application is itself a revocable Ambassador grant.
    // Do not duplicate it in staff_role_grants or overwrite the primary role:
    // suspension/rejection must remove application-derived access immediately.
    if (grants.includes('ambassador')) return grants;
    const profile = await this.accountsService.getProfile(profileId);
    if (!profile || ['admin', 'super_admin', 'ambassador'].includes(profile.role)) return grants;
    if (this.isLive && this.client) {
      const { data, error } = await this.client.from('ambassadors')
        .select('id').eq('auth_user_id', profileId).eq('status', 'approved').limit(1);
      if (error) throw error;
      if (data?.length) return [...grants, 'ambassador'];
    } else if (mockStorage.ambassadors.some((row: any) =>
      row.auth_user_id === profileId && row.status === 'approved')) {
      return [...grants, 'ambassador'];
    }
    return grants;
  }

  async findStaffRoleAccount(email: string) {
    return this.accountsService.findStaffRoleAccount(email);
  }

  async setStaffRoleGrant(profileId: string, role: AdditionalStaffRole, granted: boolean, actorId: string) {
    return this.accountsService.setStaffRoleGrant(profileId, role, granted, actorId);
  }

  async setRoleGrant(profileId: string, role: AdditionalRole, granted: boolean, actorId: string) {
    return this.accountsService.setStaffRoleGrant(profileId, role, granted, actorId);
  }

  async getProfile(userId: string) {
    return this.accountsService.getProfile(userId);
  }

  async getParticipantForUser(userId: string, email?: string) {
    return this.squadsService.getParticipantForUser(userId, email);
  }

  async getProfileByEmail(email: string) {
    return this.accountsService.getProfileByEmail(email);
  }

  async updateProfile(userId: string, updates: Record<string, unknown>, userEmail?: string) {
    return this.accountsService.updateProfile(userId, updates, userEmail);
  }

  async syncProfileToParticipant(email: string, updates: Record<string, unknown>) {
    return this.accountsService.syncProfileToParticipant(email, updates);
  }

  async syncParticipantToProfile(participant: {
    user_id?: string | null;
    email?: string | null;
    participant_status?: string | null;
    college?: string | null;
    college_id?: string | null;
    degree?: string | null;
    graduation_year?: number | null;
    organization?: string | null;
    job_role?: string | null;
  }) {
    return this.accountsService.syncParticipantToProfile(participant);
  }

  async getTeamForUser(
    userId: string,
    email: string,
    select = '*, participants(*), payments(*), submissions(*), documentationSubmission:project_documentation_submissions(*)'
  ) {
    return this.squadsService.getTeamForUser(userId, email, select);
  }

  async withdrawTeam(teamId: string, actorId: string) {
    return this.squadsService.withdrawTeam(teamId, actorId);
  }

  async updateParticipant(participantId: string, updates: Record<string, unknown>) {
    return this.squadsService.updateParticipant(participantId, updates);
  }

  async addParticipantToSquad(teamId: string, editionSlug: string, participantData: Record<string, unknown>) {
    return this.squadsService.addParticipantToSquad(teamId, editionSlug, participantData);
  }

  async submitProject(teamId: string, editionSlug: string, input: any) {
    return this.submissionsService.submitProject(teamId, editionSlug, input);
  }

  async submitProjectDocumentation(teamId: string, editionSlug: string, documentationUrl: string) {
    return this.submissionsService.submitProjectDocumentation(teamId, editionSlug, documentationUrl);
  }

  async getSubmission(teamId: string) {
    return this.submissionsService.getSubmission(teamId);
  }

  async listAdminSubmissions(editionSlug: string) {
    return this.submissionsService.listAdminSubmissions(editionSlug);
  }

  async isJudgeConflictedWithSquad(judgeId: string, teamId: string): Promise<boolean> {
    return this.judgingService.isJudgeConflictedWithSquad(judgeId, teamId);
  }

  async listTeamsForJudge(judgeId: string, editionSlug = '2026') {
    return this.judgingService.listTeamsForJudge(judgeId, editionSlug);
  }

  async submitEvaluation(judgeId: string, editionSlug: string, input: any) {
    return this.judgingService.submitEvaluation(judgeId, editionSlug, input);
  }

  async listAllUsers() {
    return this.accountsService.listAllUsers();
  }

  async getAdminUserOverview() {
    return this.accountsService.getAdminUserOverview();
  }

  async updateUserRole(userId: string, newRole: string) {
    return this.accountsService.updateUserRole(userId, newRole);
  }

  async listTeamsForMentor(mentorId: string) {
    return this.staffAssignmentsService.listTeamsForMentor(mentorId);
  }

  async listMentorAdvisoryNotes(staffId: string) {
    return this.staffAssignmentsService.listMentorAdvisoryNotes(staffId);
  }

  async saveMentorAdvisoryNote(teamId: string, staffId: string, note: string) {
    return this.staffAssignmentsService.saveMentorAdvisoryNote(teamId, staffId, note);
  }

  async listAssignedTeamIds(staffId: string, assignmentType: 'mentor' | 'jury') {
    return this.staffAssignmentsService.listAssignedTeamIds(staffId, assignmentType);
  }

  async isAssignedToTeam(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury') {
    return this.staffAssignmentsService.isAssignedToTeam(teamId, staffId, assignmentType);
  }

  async assignStaffToTeam(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury', createdBy: string) {
    return this.staffAssignmentsService.assignStaffToTeam(teamId, staffId, assignmentType, createdBy);
  }

  async removeStaffAssignment(teamId: string, staffId: string, assignmentType: 'mentor' | 'jury') {
    return this.staffAssignmentsService.removeStaffAssignment(teamId, staffId, assignmentType);
  }

  async listParticipantsForVolunteer() {
    return this.checkInService.listParticipantsForVolunteer();
  }

  async listNoQrRoster(edition: string) {
    return this.checkInService.listNoQrRoster(edition);
  }

  async getVolunteerCheckInSummary() {
    return this.checkInService.getVolunteerCheckInSummary();
  }

  async getCheckinPassForUser(email: string, userId?: string) {
    return this.checkInService.getCheckinPassForUser(email, userId);
  }

  async checkInWithToken(token: string) {
    return this.checkInService.checkInWithToken(token);
  }

  async checkInAtDesk(participantId: string, edition: string, verifiedAge: 'adult' | 'minor') {
    return this.checkInService.checkInAtDesk(participantId, edition, verifiedAge);
  }

  async checkInGuardianApproved(token: string) {
    return this.checkInService.checkInGuardianApproved(token);
  }

  async recordMinorGuardianCall(
    participantId: string,
    editionSlug: string,
    input: any,
    actorId: string,
    ipHash: string = '',
    agentHash: string = ''
  ) {
    return this.checkInService.recordMinorGuardianCall(participantId, editionSlug, input, actorId, ipHash, agentHash);
  }

  async setMinorNoPhoto(
    participantId: string,
    editionSlug: string,
    actorId: string,
    ipHash: string = '',
    agentHash: string = ''
  ) {
    return this.checkInService.setMinorNoPhoto(participantId, editionSlug, actorId, ipHash, agentHash);
  }

  async revealGuardianPhone(callId: string, participantId: string, editionSlug: string, actorId: string) {
    return this.checkInService.revealGuardianPhone(callId, participantId, editionSlug, actorId);
  }

  async classifyEntranceAge(token: string, classification: 'adult' | 'minor' | 'under13', staffId: string) {
    return this.checkInService.classifyEntranceAge(token, classification, staffId);
  }

  async getCoordinatorOverview(coordinatorId: string, editionSlug: string) {
    return this.coordinatorOperationsService.getCoordinatorOverview(coordinatorId, editionSlug);
  }

  async getCoordinatorSummary(editionSlug: string) {
    return this.coordinatorOperationsService.getCoordinatorSummary(editionSlug);
  }

  async listCoordinatorAssignments(coordinatorId: string, editionSlug: string) {
    return this.coordinatorOperationsService.listCoordinatorAssignments(coordinatorId, editionSlug);
  }

  async listCoordinatorIncidents(coordinatorId: string, editionSlug: string) {
    return this.coordinatorOperationsService.listCoordinatorIncidents(coordinatorId, editionSlug);
  }

  async updateCoordinatorAssignment(id: string, coordinatorId: string, status: string, completionNote?: string) {
    return this.coordinatorOperationsService.updateCoordinatorAssignment(id, coordinatorId, status, completionNote);
  }

  async createCoordinatorAssignment(params: { editionSlug: string; coordinatorId?: string | null; assignmentType: string; zone: string; shiftStart?: string | null; shiftEnd?: string | null; instructions: string; createdBy: string }) {
    return this.coordinatorOperationsService.createCoordinatorAssignment(params);
  }

  async reassignCoordinatorAssignment(id: string, coordinatorId?: string | null) {
    return this.coordinatorOperationsService.reassignCoordinatorAssignment(id, coordinatorId);
  }

  async removeCoordinatorAssignment(id: string) {
    return this.coordinatorOperationsService.removeCoordinatorAssignment(id);
  }

  async getCoordinatorCapabilities(coordinatorId: string) {
    return this.coordinatorOperationsService.getCoordinatorCapabilities(coordinatorId);
  }

  async listCoordinatorCapabilities(coordinatorIds: string[]) {
    return this.coordinatorOperationsService.listCoordinatorCapabilities(coordinatorIds);
  }

  async setCoordinatorCapabilities(coordinatorId: string, capabilities: { canManageOperations: boolean; canManageContent: boolean }) {
    return this.coordinatorOperationsService.setCoordinatorCapabilities(coordinatorId, capabilities);
  }

  async listCoordinatorOperations(editionSlug: string) {
    return this.coordinatorOperationsService.listCoordinatorOperations(editionSlug);
  }

  async createOperationalIncident(params: { editionSlug: string; title: string; description: string; zone: string; severity: string; reportedBy: string }) {
    return this.coordinatorOperationsService.createOperationalIncident(params);
  }

  async updateOperationalIncident(id: string, updates: Record<string, unknown>) {
    return this.coordinatorOperationsService.updateOperationalIncident(id, updates);
  }

  async createSquadComplaint(params: {
    editionSlug: string;
    teamId: string;
    submittedBy: string;
    category: string;
    severity?: string;
    title: string;
    description: string;
    zoneOrTable?: string;
  }) {
    return this.coordinatorOperationsService.createSquadComplaint(params);
  }

  async getSquadComplaints(teamId: string) {
    return this.coordinatorOperationsService.getSquadComplaints(teamId);
  }

  async listAdminComplaints(editionSlug: string, filters?: { status?: string; category?: string; severity?: string }) {
    return this.coordinatorOperationsService.listAdminComplaints(editionSlug, filters);
  }

  async updateSquadComplaint(id: string, updates: {
    status?: string;
    assignedCoordinatorId?: string | null;
    coordinatorInstructions?: string | null;
    actionTakenType?: string;
    resolutionNote?: string | null;
    internalAdminNotes?: string | null;
  }) {
    return this.coordinatorOperationsService.updateSquadComplaint(id, updates);
  }

  async recordCoordinatorAction(params: {
    editionSlug: string;
    coordinatorId: string;
    adminId: string;
    actionType: string;
    reason: string;
    complaintId?: string;
    newZone?: string;
    metadata?: Record<string, unknown>;
  }) {
    return this.coordinatorOperationsService.recordCoordinatorAction(params);
  }

  async listCoordinatorActions(editionSlug: string, coordinatorId?: string) {
    return this.coordinatorOperationsService.listCoordinatorActions(editionSlug, coordinatorId);
  }

  async getSchedule(editionSlug: string, all = false, options?: { strict?: boolean }) {
    return this.eventContentService.getSchedule(editionSlug, all, options);
  }

  async createScheduleItem(editionSlug: string, itemData: Record<string, any>) {
    return this.eventContentService.createScheduleItem(editionSlug, itemData);
  }

  async updateScheduleItem(id: string, updates: Record<string, any>) {
    return this.eventContentService.updateScheduleItem(id, updates);
  }

  async deleteScheduleItem(id: string) {
    return this.eventContentService.deleteScheduleItem(id);
  }

  async getPrizes(editionSlug: string, all = false) {
    return this.eventContentService.getPrizes(editionSlug, all);
  }

  async createPrize(editionSlug: string, prizeData: Record<string, any>) {
    return this.eventContentService.createPrize(editionSlug, prizeData);
  }

  async updatePrize(id: string, updates: Record<string, any>) {
    return this.eventContentService.updatePrize(id, updates);
  }

  async deletePrize(id: string) {
    return this.eventContentService.deletePrize(id);
  }

  async getSponsors(editionSlug: string, all = false) {
    return this.eventContentService.getSponsors(editionSlug, all);
  }

  async createSponsor(editionSlug: string, sponsorData: Record<string, any>) {
    return this.eventContentService.createSponsor(editionSlug, sponsorData);
  }

  async updateSponsor(id: string, updates: Record<string, any>) {
    return this.eventContentService.updateSponsor(id, updates);
  }

  async deleteSponsor(id: string) {
    return this.eventContentService.deleteSponsor(id);
  }

  async createPublicInquiry(params: {
    editionSlug: string;
    inquiryType: 'contact' | 'sponsorship';
    name: string;
    organization?: string | null;
    email: string;
    phone?: string | null;
    subject?: string | null;
    message: string;
    sponsorshipTier?: string | null;
  }) {
    return this.eventContentService.createPublicInquiry(params);
  }

  async getPublicInquiries(editionSlug: string, inquiryType?: 'contact' | 'sponsorship') {
    return this.eventContentService.getPublicInquiries(editionSlug, inquiryType);
  }

  async getRules(editionSlug: string, all = false) {
    return this.eventContentService.getRules(editionSlug, all);
  }

  async createRule(editionSlug: string, ruleData: Record<string, any>) {
    return this.eventContentService.createRule(editionSlug, ruleData);
  }

  async updateRule(id: string, updates: Record<string, any>) {
    return this.eventContentService.updateRule(id, updates);
  }

  async deleteRule(id: string) {
    return this.eventContentService.deleteRule(id);
  }

  async getAnnouncements(editionSlug: string, all = false, audiences?: string[]) {
    return this.eventContentService.getAnnouncements(editionSlug, all, audiences);
  }

  async createAnnouncement(editionSlug: string, annData: Record<string, any>) {
    return this.eventContentService.createAnnouncement(editionSlug, annData);
  }

  async updateAnnouncement(id: string, updates: Record<string, any>) {
    return this.eventContentService.updateAnnouncement(id, updates);
  }

  async deleteAnnouncement(id: string) {
    return this.eventContentService.deleteAnnouncement(id);
  }

  async getActivePresentation(userId: string, userEmail: string, editionSlug: string, scopedTeamId?: string) {
    return this.presentationsService.getActivePresentation(userId, userEmail, editionSlug, scopedTeamId);
  }

  async submitParticipantPresentationRanking(params: {
    userId: string;
    userEmail: string;
    editionSlug: string;
    stageId?: string;
    presentingTeamId?: string;
    scores: Record<string, number>;
    feedback?: string;
  }) {
    return this.presentationsService.submitParticipantPresentationRanking(params);
  }

  async getPublishedPresentationResults(editionSlug: string) {
    return this.presentationsService.getPublishedPresentationResults(editionSlug);
  }

  async getAdminPresentationOverview(editionSlug: string) {
    return this.presentationsService.getAdminPresentationOverview(editionSlug);
  }

  async listPresentationStages(editionSlug: string) {
    return this.presentationsService.listPresentationStages(editionSlug);
  }

  async createPresentationStage(editionSlug: string, input: {
    name: string;
    venueName: string;
    trackTheme?: string;
    displayOrder?: number;
  }) {
    return this.presentationsService.createPresentationStage(editionSlug, input);
  }

  async updatePresentationStage(stageId: string, input: {
    name?: string;
    venueName?: string;
    trackTheme?: string | null;
    currentTeamId?: string | null;
    status?: 'IDLE' | 'LIVE' | 'PAUSED' | 'CONCLUDED';
    displayOrder?: number;
    judgeIds?: string[];
  }) {
    return this.presentationsService.updatePresentationStage(stageId, input);
  }

  async deletePresentationStage(stageId: string) {
    return this.presentationsService.deletePresentationStage(stageId);
  }

  async getJudgeStageAssignment(judgeId: string, editionSlug: string) {
    return this.presentationsService.getJudgeStageAssignment(judgeId, editionSlug);
  }

  async getMasterPresentationScoreSheet(editionSlug: string) {
    return this.presentationsService.getMasterPresentationScoreSheet(editionSlug);
  }

  async listJudgesWithExpertise(editionSlug: string) {
    return this.judgingService.listJudgesWithExpertise(editionSlug);
  }

  async updateJudgeExpertise(judgeId: string, domains: string[]) {
    return this.judgingService.updateJudgeExpertise(judgeId, domains);
  }

  async updateSquadTable(editionSlug: string, teamId: string, tableNumber: string | null, allowDuplicate: boolean) {
    return this.judgingService.updateSquadTable(editionSlug, teamId, tableNumber, allowDuplicate);
  }

  async updateSquadDomains(teamId: string, data: { tableNumber?: string; domainTags: string[] }) {
    return this.judgingService.updateSquadDomains(teamId, data);
  }

  async autoAssignDomainJudges(
    editionSlug: string,
    options: { minJudgesPerSquad?: number; allowGeneralistFallback?: boolean; maxWorkloadPerJudge?: number } = {},
    adminId: string
  ) {
    return this.judgingService.autoAssignDomainJudges(editionSlug, options, adminId);
  }

  async getJudgingMatrix(editionSlug: string) {
    return this.judgingService.getJudgingMatrix(editionSlug);
  }

  async getGlobalLeaderboard(editionSlug: string, roundKind: RoundKind = 'final') {
    return this.judgingService.getGlobalLeaderboard(editionSlug, roundKind);
  }

  async getGlobalTop3(editionSlug: string) {
    return this.judgingService.getGlobalTop3(editionSlug);
  }

  async lockPodiumWinners(adminId: string, editionSlug: string, input: any) {
    return this.judgingService.lockPodiumWinners(adminId, editionSlug, input);
  }

  async publishOfficialResults(adminId: string, editionSlug: string) {
    return this.judgingService.publishOfficialResults(adminId, editionSlug);
  }

  async getPublicOfficialResults(editionSlug: string) {
    return this.judgingService.getPublicOfficialResults(editionSlug);
  }

  async releaseJudgeFeedback(adminId: string, editionSlug: string) {
    return this.judgingService.releaseJudgeFeedback(adminId, editionSlug);
  }

  async getSquadFeedback(teamId: string, requestingUserId: string, editionSlug: string) {
    return this.judgingService.getSquadFeedback(teamId, requestingUserId, editionSlug);
  }

  async createMentorTicket(
    squadId: string,
    editionSlug: string,
    input: { title: string; description: string; domain: string; urgency: string; tableNumber?: string },
    userId: string
  ) {
    return this.mentorTicketsService.createMentorTicket(squadId, editionSlug, input, userId);
  }

  async getMentorTickets(editionSlug: string, squadId?: string) {
    return this.mentorTicketsService.getMentorTickets(editionSlug, squadId);
  }

  async claimMentorTicket(ticketId: string, mentorUserId: string) {
    return this.mentorTicketsService.claimMentorTicket(ticketId, mentorUserId);
  }

  async releaseMentorTicket(ticketId: string, mentorUserId: string, editionSlug: string) {
    return this.mentorTicketsService.releaseMentorTicket(ticketId, mentorUserId, editionSlug);
  }

  async resolveMentorTicket(ticketId: string, mentorUserId: string, resolutionNotes?: string) {
    return this.mentorTicketsService.resolveMentorTicket(ticketId, mentorUserId, resolutionNotes);
  }

  async getRedemptionItems(editionSlug: string, options?: { strict?: boolean }) {
    return this.redemptionsService.getRedemptionItems(editionSlug, options);
  }

  async updateRedemptionItems(editionSlug: string, items: Array<any>) {
    return this.redemptionsService.updateRedemptionItems(editionSlug, items);
  }

  async redeemItem(
    editionSlug: string,
    participantToken: string,
    itemType: string,
    volunteerId?: string,
    notes?: string
  ) {
    return this.redemptionsService.redeemItem(editionSlug, participantToken, itemType, volunteerId, notes);
  }

  async getParticipantRedemptions(participantId: string) {
    return this.redemptionsService.getParticipantRedemptions(participantId);
  }

  async getRedemptionStats(editionSlug: string) {
    return this.redemptionsService.getRedemptionStats(editionSlug);
  }

  async getShowcaseSquads(editionSlug: string, options?: { includeVotes?: boolean }) {
    return this.showcaseService.getShowcaseSquads(editionSlug, options);
  }

  async castCommunityVote(editionSlug: string, voterToken: string, squadId: string, voterRole = 'attendee') {
    return this.showcaseService.castCommunityVote(editionSlug, voterToken, squadId, voterRole);
  }

  private certificateProgramClient() {
    this.assertCanExecute();
    if (!this.client) throw new Error('Certificate programs storage is unavailable.');
    return this.client;
  }

  async listCertificatePrograms(edition: string, offset: number, pageSize: number) {
    const { data, count, error } = await this.certificateProgramClient().from('certificate_programs')
      .select('id,name,title,subtitle,description,theme,is_active,revision', { count: 'exact' })
      .eq('edition_slug', edition).order('name').order('id').range(offset, offset + pageSize - 1);
    if (error || !data) throw new Error('Could not load certificate types.');
    return { programs: data, total: count ?? data.length };
  }

  async saveCertificateProgram(edition: string, fields: {
    name: string; title: string; subtitle: string; description: string; theme: string; is_active: boolean;
  }, actor: string, existing?: { id: string; revision: number }) {
    const base = this.certificateProgramClient().from('certificate_programs');
    const values = { ...fields, updated_by: actor, updated_at: new Date().toISOString() };
    const request = existing
      ? base.update({ ...values, revision: existing.revision + 1 }).eq('id', existing.id).eq('edition_slug', edition).eq('revision', existing.revision)
      : base.insert({ ...values, edition_slug: edition });
    const response = await request.select('id,name,title,subtitle,description,theme,is_active,revision').maybeSingle();
    if (response.error?.code === '23505') return { conflict: 'A certificate type with this name already exists.' };
    if (response.error) throw new Error('Could not save the certificate type.');
    if (!response.data) return { conflict: 'The certificate type changed. Reload it before editing.' };
    return { program: response.data };
  }

  async getCertificateProgramDesign(edition: string, program: string) {
    const client = this.certificateProgramClient();
    const { data, error } = await client.from('certificate_programs')
      .select('name,title,subtitle,description,theme,revision,design_id')
      .eq('edition_slug', edition).eq('id', program).maybeSingle();
    if (error) throw new Error('Could not read the certificate type.');
    if (!data) return null;
    const { design_id, ...fields } = data;
    if (!design_id) return { program: fields, design: null };
    const layout = await client.from('certificate_program_designs').select('design')
      .eq('program_id', program).eq('id', design_id).single();
    if (layout.error || !layout.data) throw new Error('Could not read the certificate design.');
    return { program: fields, design: layout.data.design };
  }

  async saveCertificateProgramDesign(edition: string, program: string, revision: number, design: unknown, actor: string) {
    const { data, error } = await this.certificateProgramClient().rpc('save_certificate_program_design', {
      p_edition: edition, p_program: program, p_revision: revision, p_design: design, p_actor: actor,
    });
    if (error || (data !== null && !Number.isInteger(data))) throw new Error('Could not save the certificate design.');
    return data as number | null;
  }

  async getProgramCertificateHistory(edition: string, program: string, offset: number, pageSize: number) {
    const { data, count, error } = await this.certificateProgramClient().from('verifiable_credentials')
      .select('id,recipient_name,issued_at,metadata', { count: 'exact' })
      .eq('edition_slug', edition).eq('certificate_program_id', program)
      .order('issued_at', { ascending: false }).order('id').range(offset, offset + pageSize - 1);
    if (error || !data) throw new Error('Could not load certificate history.');
    return { certificates: data.map(row => ({ id: row.id, name: row.recipient_name, issuedAt: row.issued_at,
      reference: row.metadata?.program_design?.reference ?? '', revoked: Boolean(row.metadata?.revoked_at) })), total: count ?? data.length };
  }

  async issueProgramCertificate(edition: string, program: string, revision: number, recipient: { name: string; email: string; reference: string }, actor: string) {
    const { data, error } = await this.certificateProgramClient().rpc('issue_program_certificate', {
      p_edition: edition, p_program: program, p_revision: revision, p_name: recipient.name,
      p_email: recipient.email, p_reference: recipient.reference, p_actor: actor,
    });
    if (error?.code === 'P0001') return { conflict: 'The certificate type changed or is archived. Reload before assigning.' };
    if (error || typeof data?.id !== 'string' || typeof data.alreadyIssued !== 'boolean') throw new Error('Could not confirm certificate assignment.');
    return { certificate: data };
  }

  async getCertificateOptions(editionSlug: string) {
    return this.credentialsService.getCertificateOptions(editionSlug);
  }

  async previewCertificates(...args: Parameters<CredentialsService['previewCertificates']>) {
    return this.credentialsService.previewCertificates(...args);
  }

  async generateVerifiableCredentials(...args: Parameters<CredentialsService['generateVerifiableCredentials']>) {
    return this.credentialsService.generateVerifiableCredentials(...args);
  }

  async updateCertificate(...args: Parameters<CredentialsService['updateCertificate']>) {
    return this.credentialsService.updateCertificate(...args);
  }

  async getVerifiableCredentialById(certId: string, includeDesign = false) {
    return this.credentialsService.getVerifiableCredentialById(certId, includeDesign);
  }

  async getParticipantCredentials(email: string, editionSlug: string) {
    return this.credentialsService.getParticipantCredentials(email, editionSlug);
  }

  async initJuryDeliberation(editionSlug: string, topSquadIds: string[], title = 'Final Jury Deliberation', actorId = 'system_admin', reason = 'Organizer started final jury deliberation.') {
    return this.judgingService.initJuryDeliberation(editionSlug, topSquadIds, title, actorId, reason);
  }

  async getCurrentJuryDeliberation(editionSlug: string, summaryForJudgeId?: string) {
    return this.judgingService.getCurrentJuryDeliberation(editionSlug, summaryForJudgeId);
  }

  async castJuryDeliberationVote(
    deliberationId: string,
    judgeId: string,
    selectedSquadId: string,
    rationale?: string,
    editionSlug = '2026'
  ) {
    return this.judgingService.castJuryDeliberationVote(deliberationId, judgeId, selectedSquadId, rationale, editionSlug);
  }

  async certifyJuryDeliberation(deliberationId: string, podium: Array<{ squadId: string; rank: number; title: string; prizeId: string }>, certifiedBy: string, reason: string, editionSlug = '2026') {
    return this.judgingService.certifyJuryDeliberation(deliberationId, podium, certifiedBy, reason, editionSlug);
  }

  async getColleges(query?: string, status: 'approved' | 'pending' | 'all' = 'approved', publicOnly = false, limit = 200): Promise<CollegeRecord[]> {
    return this.collegesService.getColleges(query, status, publicOnly, limit);
  }

  async getCollegeById(id: string): Promise<CollegeRecord | null> {
    return this.collegesService.getCollegeById(id);
  }

  async createCollege(input: CollegeInput, actorId?: string): Promise<CollegeRecord> {
    return this.collegesService.createCollege(input, actorId);
  }

  async resolveOrCreateCollege(params: {
    collegeName?: string;
    collegeId?: string;
    city?: string;
    state?: string;
  }): Promise<{ collegeId: string; collegeName: string; isNewPending: boolean } | null> {
    return this.collegesService.resolveOrCreateCollege(params);
  }

  async updateCollege(id: string, updates: UpdateCollegeInput, actorId?: string): Promise<CollegeRecord> {
    return this.collegesService.updateCollege(id, updates, actorId);
  }

  async mergeColleges(sourceCollegeId: string, targetCollegeId: string, reason: string, actorId?: string) {
    return this.collegesService.mergeColleges(sourceCollegeId, targetCollegeId, reason, actorId);
  }

  async deleteCollege(id: string, actorId?: string) {
    return this.collegesService.deleteCollege(id, actorId);
  }

  async getLeaderboardConfig(): Promise<LeaderboardConfigInput> {
    return this.collegeLeaderboardService.getLeaderboardConfig();
  }

  async updateLeaderboardConfig(updates: Partial<LeaderboardConfigInput>, actorId?: string): Promise<LeaderboardConfigInput> {
    return this.collegeLeaderboardService.updateLeaderboardConfig(updates, actorId);
  }

  async getLeaderboardRankings(params: {
    scope?: string;
    themeSlug?: string;
    limit?: number;
    offset?: number;
    query?: string;
    isAdmin?: boolean;
  }) {
    return this.collegeLeaderboardService.getLeaderboardRankings(params);
  }

  async getLeaderboardCollegeDetail(collegeId: string, isAdmin: boolean = false): Promise<CollegeDetailResponse> {
    return this.collegeLeaderboardService.getLeaderboardCollegeDetail(collegeId, isAdmin);
  }

  async getPartnerWallColleges() {
    return this.collegesService.getPartnerWallColleges();
  }

  async listCollegeContactRequests() {
    return this.collegesService.listCollegeContactRequests();
  }

  async reviewCollegeContactRequest(id: string, status: 'approved' | 'rejected', actor: string) {
    return this.collegesService.reviewCollegeContactRequest(id, status, actor);
  }

  async onboardPartnerCollege(params: {
    collegeId?: string;
    collegeName: string;
    city?: string;
    state?: string;
    principalName: string;
    principalDesignation: string;
    coordinatorName: string;
    coordinatorEmail: string;
    coordinatorPhone: string;
    logoUrl?: string;
    logoConsent: boolean;
  }) {
    return this.collegesService.onboardPartnerCollege(params);
  }

  async hasApprovedSpocCollege(coordinatorEmail: string): Promise<boolean> {
    return this.collegesService.hasApprovedSpocCollege(coordinatorEmail);
  }

  async getCollegePrivateDashboard(coordinatorEmail: string): Promise<any> {
    return this.collegesService.getCollegePrivateDashboard(coordinatorEmail);
  }

  async getAwardCategories() {
    return this.awardsService.getAwardCategories();
  }

  async createAwardCategory(params: {
    id: string;
    name: string;
    description: string;
    ruleType: 'auto' | 'manual';
    ruleConfig?: Record<string, any>;
    eligibilityNotes?: string;
    active?: boolean;
    displayOrder?: number;
  }) {
    return this.awardsService.createAwardCategory(params);
  }

  async updateAwardCategory(id: string, updates: Partial<any>) {
    return this.awardsService.updateAwardCategory(id, updates);
  }

  async deleteAwardCategory(id: string) {
    return this.awardsService.deleteAwardCategory(id);
  }

  async getAwards(publishedOnly = false) {
    return this.awardsService.getAwards(publishedOnly);
  }

  async assignAward(params: {
    categoryId: string;
    collegeId: string;
    note?: string;
    published?: boolean;
    actorId?: string;
  }) {
    return this.awardsService.assignAward(params);
  }

  async publishAwards(categoryIds?: string[], actorId?: string) {
    return this.awardsService.publishAwards(categoryIds, actorId);
  }

  async calculateAutoAwards() {
    return this.awardsService.calculateAutoAwards();
  }

  async getAwardsCoverage() {
    return this.awardsService.getAwardsCoverage();
  }

  async getCredibilityContent(requireVerified = false) {
    return this.eventContentService.getCredibilityContent(requireVerified);
  }

  async updateCredibilityContent(key: string, content: any, actorId?: string) {
    return this.eventContentService.updateCredibilityContent(key, content, actorId);
  }

  async revokeParticipantRegistration(participantId: string, reason: string, actorId?: string) {
    return this.squadsService.revokeParticipantRegistration(participantId, reason, actorId);
  }

  async restoreParticipantRegistration(participantId: string, reason: string, actorId?: string) {
    return this.squadsService.restoreParticipantRegistration(participantId, reason, actorId);
  }

  async createLeaderboardSnapshot(snapshotType: 'daily' | 'weekly' | 'manual' = 'daily') {
    return this.collegeLeaderboardService.createLeaderboardSnapshot(snapshotType);
  }

  async getLatestSnapshotRows(snapshotType: 'daily' | 'weekly', scope: string): Promise<LeaderboardRow[]> {
    return this.collegeLeaderboardService.getLatestSnapshotRows(snapshotType, scope);
  }

  async logLeaderboardAudit(params: {
    actorId?: string;
    action: string;
    targetType: 'college' | 'registration' | 'participant' | 'config' | 'award' | 'content';
    targetId: string;
    reason?: string;
    details?: any;
  }) {
    return this.collegeLeaderboardService.logLeaderboardAudit(params);
  }

  async getLeaderboardAuditLogs(limit = 100) {
    return this.collegeLeaderboardService.getLeaderboardAuditLogs(limit);
  }

  async importCollegesCSV(csvText: string, actorId?: string) {
    return this.collegesService.importCollegesCSV(csvText, actorId);
  }

  async backfillParticipantColleges() {
    return this.collegesService.backfillParticipantColleges();
  }

  async getTeamById(teamId: string) {
    return this.squadsService.getTeamById(teamId);
  }

  async getTeamForAdminSession(teamId: string, select: string) {
    return this.squadsService.getTeamForAdminSession(teamId, select);
  }

  async getCaptainForAdminSession(teamId: string) {
    return this.squadsService.getCaptainForAdminSession(teamId);
  }

  async getAmbassadorForAuthUser(authUserId: string) {
    return this.ambassadorsService.getAmbassadorForAuthUser(authUserId);
  }

  async getAmbassadorDashboardForAuthUser(authUserId: string, editionSlug = '2026') {
    return this.ambassadorsService.getAmbassadorDashboardForAuthUser(authUserId, editionSlug);
  }

  async provisionAmbassadorAuthAndGenerateSetupLink(ambassadorId: string, redirectTo: string) {
    return this.ambassadorsService.provisionAmbassadorAuthAndGenerateSetupLink(ambassadorId, redirectTo);
  }

  async generateAmbassadorPasswordResetLink(ambassadorId: string, redirectTo: string, actorId: string) {
    return this.ambassadorsService.generateAmbassadorPasswordResetLink(ambassadorId, redirectTo, actorId);
  }

  async claimAmbassadorPasswordResetRequest(email: string) {
    return this.ambassadorsService.claimAmbassadorPasswordResetRequest(email);
  }

  async requestAmbassadorPasswordReset(email: string, redirectTo: string) {
    return this.ambassadorsService.requestAmbassadorPasswordReset(email, redirectTo);
  }

  async updateAmbassadorAuthAccess(ambassadorId: string, active: boolean) {
    return this.ambassadorsService.updateAmbassadorAuthAccess(ambassadorId, active);
  }

  async processAmbassadorMilestonesForTeam(teamId: string) {
    return this.ambassadorsService.processAmbassadorMilestonesForTeam(teamId);
  }

  async updateAmbassadorMilestoneEmailStatus(eventId: string, status: 'sent' | 'failed' | 'skipped', error?: string | null) {
    return this.ambassadorsService.updateAmbassadorMilestoneEmailStatus(eventId, status, error);
  }

  async getAmbassadorMilestoneEvents(editionSlug = '2026') {
    return this.ambassadorsService.getAmbassadorMilestoneEvents(editionSlug);
  }

  async setAmbassadorMilestoneReward(eventId: string, given: boolean, actor: string) {
    return this.ambassadorsService.setAmbassadorMilestoneReward(eventId, given, actor);
  }

  async resolveReferralCode(
    code: string,
    captainEmail?: string,
    captainPhone?: string,
    editionSlug: string = '2026',
    options?: { requireAvailableLookup?: boolean },
  ): Promise<{ code: string; type: 'squad' | 'student_ambassador' | 'influencer'; id: string; name: string } | null> {
    return this.referralsService.resolveReferralCode(code, captainEmail, captainPhone, editionSlug, options);
  }

  async getQualifiedReferrals(code: string, contestEndAt?: string | null, editionSlug = '2026') {
    return this.referralsService.getQualifiedReferrals(code, contestEndAt, editionSlug);
  }

  async getReferralSquadProgress(code: string, contestEndAt?: string | null, editionSlug = '2026') {
    return this.referralsService.getReferralSquadProgress(code, contestEndAt, editionSlug);
  }

  async isSquadRegisteredAndPaid(team: any): Promise<boolean> {
    return this.referralsService.isSquadRegisteredAndPaid(team);
  }

  async getSquadReferralStats(teamId: string, editionSlug: string = '2026') {
    return this.referralsService.getSquadReferralStats(teamId, editionSlug);
  }

  async createAmbassadorApplication(params: {
    editionSlug?: string;
    name: string;
    email: string;
    phone: string;
    college?: string;
    year?: string;
    type: 'student_ambassador' | 'influencer';
    socialHandles?: Record<string, string>;
    audienceSize?: string;
    termsAccepted?: boolean;
    termsVersion?: string;
  }) {
    return this.ambassadorsService.createAmbassadorApplication(params);
  }

  async getAmbassadorLeaderboard(editionSlug: string = '2026', options: { ignoreSnapshot?: boolean } = {}) {
    return this.referralsService.getAmbassadorLeaderboard(editionSlug, options);
  }

  async freezeAmbassadorStandings(editionSlug: string, takenBy: string) {
    return this.referralsService.freezeAmbassadorStandings(editionSlug, takenBy);
  }

  async listReferralLeaderboardSnapshots(editionSlug = '2026') {
    return this.referralsService.listReferralLeaderboardSnapshots(editionSlug);
  }

  async setReferralExclusion(teamId: string, reason: string, actor: string, excluded = true) {
    return this.referralsService.setReferralExclusion(teamId, reason, actor, excluded);
  }

  async getReferralExclusionRecords(editionSlug = '2026') {
    return this.referralsService.getReferralExclusionRecords(editionSlug);
  }

  async setSquadPublicReferralPreference(teamId: string, visible: boolean) {
    return this.referralsService.setSquadPublicReferralPreference(teamId, visible);
  }

  async getTopReferringSquads(editionSlug = '2026') {
    return this.referralsService.getTopReferringSquads(editionSlug);
  }

  async getAllAmbassadors(editionSlug: string = '2026') {
    return this.ambassadorsService.getAllAmbassadors(editionSlug);
  }

  async countPendingAmbassadorApplications(editionSlug: string = '2026') {
    return this.ambassadorsService.countPendingApplications(editionSlug);
  }

  async updateAmbassadorStatus(
    id: string,
    action: 'approved' | 'rejected' | 'suspended' | 'disqualified',
    options?: { customCode?: string; notes?: string }
  ) {
    return this.ambassadorsService.updateAmbassadorStatus(id, action, options);
  }

  async getAmbassadorById(id: string) {
    return this.ambassadorsService.getAmbassadorById(id);
  }

  async updateAmbassadorEmailStatus(id: string, status: 'sent' | 'failed', error?: string | null) {
    return this.ambassadorsService.updateAmbassadorEmailStatus(id, status, error);
  }

  async getReferralsOverview(editionSlug: string = '2026') {
    return this.referralsService.getReferralsOverview(editionSlug);
  }

  async updateReferralConfig(
    editionSlug: string = '2026',
    updates: {
      referrals_enabled?: boolean;
      referrals_contest_end_at?: string | null;
      referrals_milestone_thresholds?: Array<number | { threshold: number; reward_label?: string }>;
      referrals_top_squad_threshold?: number;
      public_top_referring_squads_enabled?: boolean;
      ambassador_application_ack_enabled?: boolean;
      ambassador_milestone_emails_enabled?: boolean;
      ambassador_self_service_password_reset_enabled?: boolean;
    }
  ) {
    return this.referralsService.updateReferralConfig(editionSlug, updates);
  }

  async recordPageView(pageview: {
    path: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
    device?: string;
    visitorId?: string;
    isLiveStream?: boolean;
    metadata?: Record<string, unknown>;
    editionSlug?: string;
  }) {
    return this.analyticsService.recordPageView(pageview);
  }

  async getAttributionSummary(editionSlug: string = '2026') {
    return this.analyticsService.getAttributionSummary(editionSlug);
  }
}
