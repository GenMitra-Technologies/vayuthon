import DashboardAnnouncements from './dashboard/DashboardAnnouncements';
import DashboardLoader from './dashboard/DashboardLoader';
import { SquadAccommodation } from './dashboard/sidebar/AccommodationWorkspace';
import { dashboardPresentationTab, useShowcaseDashboard } from './dashboard/use-showcase-dashboard';
import { useDashboardHash } from './dashboard/use-dashboard-hash';
import { getAdminHash, canOpenAdminSubview } from './dashboard/admin-navigation';
import AmbassadorDashboard from './ambassadors/AmbassadorDashboard';
import { monitorDashboardSession } from '../utils/dashboard-session';
import { clearBrowserSession, signOutAndOpenLogin, openDashboardSignIn, renewBrowserSession, upgradeLegacyBrowserSession } from '../utils/browser-session';
import { resolveApiBase } from '../utils/api-base';
import { APP_TIMEZONE } from '../utils/timezone';
import { getDefaultTabForRole, isAdminRole, isTabAllowedForRole, parseDashboardHash } from './dashboard/dashboard-routing';
import { readSubmissionArtifacts, validateSubmissionArtifacts, type SubmissionArtifacts } from '../../../shared/submission-paths';
import { ReviewerWorkspace } from './dashboard/sidebar/ReviewerWorkspace';
import type { JudgeDrafts, JudgeSaveInput, JudgeSaveResult } from '../utils/judge-scorecard';
import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import type { EventPass } from './dashboard/sidebar/CheckInPass';
import { validateProjectSubmission } from '../utils/validations';
import type {
  AuthUser,
  TeamData,
  DashboardTab,
  AdminSubView,
  AdminRegistrationSummary,
  StatusNotification,
  MentorTeam,
  VolunteerParticipant,
  AdminOverviewRequestCounts,
} from './dashboard/types';
import DashboardSidebar from './dashboard/DashboardSidebar';
import DashboardResponsiveNavigation from './dashboard/DashboardResponsiveNavigation';
import WorkspaceBoundary from './dashboard/WorkspaceBoundary';
import './dashboard/dashboard.css';

const EventFeedbackForm = lazy(() => import('./EventFeedbackForm'));
const RegistrationForm = lazy(() => import('./RegistrationForm'));
const SquadProjectReport = lazy(() => import('./dashboard/sidebar/ProjectReport'));
const SquadHub = lazy(() => import('./dashboard/sidebar/SquadHub'));
const SquadReferralsWorkspace = lazy(() => import('./dashboard/sidebar/SquadReferralsWorkspace'));
const TeamWorkspace = lazy(() => import('./dashboard/sidebar/TeamWorkspace'));
const PaymentWorkspace = lazy(() => import('./dashboard/sidebar/PaymentWorkspace'));
const ProjectDeliverables = lazy(() => import('./dashboard/sidebar/ProjectDeliverables'));
const JudgeProjectReports = lazy(() => import('./dashboard/sidebar/JudgeProjectReports'));
const JudgeSuite = lazy(() => import('./dashboard/sidebar/JudgeSuite'));
const MentorDesk = lazy(() => import('./dashboard/sidebar/MentorDesk'));
const EventBadgeDesk = lazy(() => import('./dashboard/sidebar/EventBadgeDesk'));
const VolunteerOps = lazy(() => import('./dashboard/sidebar/VolunteerOps'));
const VolunteerScanner = lazy(() => import('./dashboard/sidebar/VolunteerScanner'));
const VisitorVerificationDesk = lazy(() => import('./dashboard/sidebar/VisitorVerificationDesk'));
const CoordinatorDesk = lazy(() => import('./dashboard/sidebar/CoordinatorDesk'));
const CoordinatorContentDesk = lazy(() => import('./dashboard/sidebar/CoordinatorContentDesk'));
const AdminPanel = lazy(() => import('./dashboard/sidebar/AdminPanel'));
const CheckInPass = lazy(() => import('./dashboard/sidebar/CheckInPass'));
const NetworkWorkspace = lazy(() => import('./dashboard/sidebar/NetworkWorkspace'));
const SquadPresentationView = lazy(() => import('./dashboard/sidebar/SquadPresentationView'));
const JudgeDeliberationView = lazy(() => import('./dashboard/sidebar/JudgeDeliberationView'));
const ParticipantHelpDeskView = lazy(() => import('./dashboard/sidebar/ParticipantHelpDeskView'));
const ParticipantCredentialsView = lazy(() => import('./dashboard/sidebar/ParticipantCredentialsView'));
const SquadComplaintsView = lazy(() => import('./dashboard/sidebar/SquadComplaintsView'));
const StaffOverview = lazy(() => import('./dashboard/sidebar/StaffOverview'));
const OnboarderDesk = lazy(() => import('./dashboard/sidebar/OnboarderDesk'));
const OnboarderOverview = lazy(() => import('./dashboard/sidebar/OnboarderOverview'));
const OnboarderPaymentDesk = lazy(() => import('./dashboard/sidebar/OnboarderPaymentDesk'));
const HelpdeskWorkspace = lazy(() => import('./dashboard/sidebar/HelpdeskWorkspace'));
const HelpdeskLeads = lazy(() => import('./dashboard/sidebar/HelpdeskLeads'));
const AdminDirectSquadPanel = lazy(() => import('./dashboard/sidebar/admin/AdminDirectSquadPanel'));
const VisitorDesk = lazy(() => import('./dashboard/sidebar/VisitorDesk'));
const ProfileWorkspace = lazy(() => import('./dashboard/sidebar/ProfileWorkspace'));
const MyPrivacy = lazy(() => import('./privacy/MyPrivacy'));
const OnboarderVisitorCollections = lazy(() => import('./dashboard/sidebar/VisitorReports').then((module) => ({ default: module.OnboarderVisitorCollections })));
const OnboarderVisitorList = lazy(() => import('./dashboard/sidebar/VisitorReports').then((module) => ({ default: module.OnboarderVisitorList })));

export default function DashboardApp() {
  const apiBase = resolveApiBase();

  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('vayuthon_user');
        return stored ? JSON.parse(stored) : null;
      }
    } catch (e) { }
    return null;
  });
  const [adminIdentity, setAdminIdentity] = useState<{ token: string; user: AuthUser } | null>(null);
  const [endingAccountAccess, setEndingAccountAccess] = useState(false);
  // Hash listeners are registered once. Keep the verified role outside their
  // initial render closure so a stale localStorage role cannot redirect a
  // freshly authenticated user back to another role's tab.
  const currentRoleRef = useRef<string>('participant');
  const [token, setToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>(() => {
    if (typeof window === 'undefined') return 'squad';
    try {
      const stored = localStorage.getItem('vayuthon_user');
      const role = stored ? JSON.parse(stored)?.role || 'participant' : 'participant';
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('action') === 'register' && isTabAllowedForRole(role, 'register')) {
        return 'register';
      }
      return parseDashboardHash(window.location.hash, role).tab;
    } catch (e) {
      return 'squad';
    }
  });
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const [workspaceRole, setWorkspaceRole] = useState<AuthUser['role']>();
  const primaryRoleRef = useRef<AuthUser['role'] | undefined>(undefined);
  const showAmbassador = workspaceRole === 'ambassador';
  const ambassadorWorkspaceRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [team, setTeam] = useState<TeamData | null>(null);
  const [squadOverview, setSquadOverview] = useState<{ authToken: string; status: 'loading' | 'ready' | 'error' } | null>(null);
  const squadOverviewRead = useRef(0);
  const squadOverviewStatus = squadOverview?.authToken === token ? squadOverview?.status : undefined;
  const [paymentReadState, setPaymentReadState] = useState<{ authToken: string; teamId: string; status: 'loading' | 'error' | 'ready' } | null>(null);
  const paymentRead = useRef(0);
  const [profileComplete, setProfileComplete] = useState(false);
  const [profileCompletionLoading, setProfileCompletionLoading] = useState(true);
  const [teamDetailsRead, setTeamDetailsRead] = useState<{
    authToken: string; teamId: string; status: 'loading' | 'ready' | 'error'; snapshot?: TeamData;
  } | null>(null);
  const teamDetailsRequest = useRef<AbortController | null>(null);
  const teamDetailsFresh = useRef<{ authToken: string; teamId: string; role: string | undefined; time: number } | undefined>(undefined);
  const teamDetails = teamDetailsRead?.authToken === token && teamDetailsRead?.teamId === team?.id ? teamDetailsRead : null;
  const [checkInPassState, setCheckInPassState] = useState<{ authToken: string; status: 'loading' | 'unavailable' | 'error' | 'ready'; pass: EventPass | null } | null>(null);
  const checkInPassRequest = useRef(0);
  const currentCheckInPass = checkInPassState?.authToken === token ? checkInPassState : null;
  const [judgeTeams, setJudgeTeams] = useState<any[]>([]);
  const [judgeRoundKind, setJudgeRoundKind] = useState<string>();
  const [judgeQueueError, setJudgeQueueError] = useState(false);
  const [judgeStageOpen, setJudgeStageOpen] = useState<boolean | null>(null);
  const [deliberationActive, setDeliberationActive] = useState(false);
  const [judgeAssignmentCount, setJudgeAssignmentCount] = useState<number>();
  const [judgeOverviewStage, setJudgeOverviewStage] = useState<boolean | null>(null);
  const [judgeOverviewError, setJudgeOverviewError] = useState(false);
  const judgeReads = useRef<Partial<Record<'summary' | 'queue', AbortController>>>({});
  const [mentorTeams, setMentorTeams] = useState<MentorTeam[]>([]);
  const [mentorAssignmentCount, setMentorAssignmentCount] = useState<number>();
  const [mentorTeamsState, setMentorTeamsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mentorSummaryError, setMentorSummaryError] = useState(false);
  const mentorReads = useRef<Partial<Record<'summary' | 'roster', AbortController>>>({});
  const [volunteerParticipants, setVolunteerParticipants] = useState<VolunteerParticipant[]>([]);
  const [volunteerSummary, setVolunteerSummary] = useState<{ totalParticipants: number; checkedInCount: number; pendingCount: number }>();
  const [volunteerRosterState, setVolunteerRosterState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [volunteerSummaryError, setVolunteerSummaryError] = useState(false);
  const volunteerReads = useRef<Partial<Record<'summary' | 'roster', AbortController>>>({});
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminRegistrations, setAdminRegistrations] = useState<any[]>([]);
  const [adminEventStartDay, setAdminEventStartDay] = useState<string | null>(null);
  const [adminOverview, setAdminOverview] = useState<{
    teams: typeof adminRegistrations;
    users: typeof adminUsers;
    summary: AdminRegistrationSummary;
    requestCounts?: AdminOverviewRequestCounts;
    totalUsers: number;
  } | null>(null);
  const adminReadScope = JSON.stringify([apiBase, token, user?.id, user?.role]);
  const adminFresh = useRef<Partial<Record<'overview' | 'squads' | 'accounts', { scope: string; version: number; time: number }>>>({});
  const [adminRequest, setAdminRequest] = useState<{ scope: string; view: AdminSubView; status: 'loading' | 'ready' | 'error' } | null>(null);
  const [adminRefresh, setAdminRefresh] = useState(0);
  const [adminSubView, setAdminSubView] = useState<AdminSubView>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    try {
      const stored = localStorage.getItem('vayuthon_user');
      const role = stored ? JSON.parse(stored)?.role || 'participant' : 'participant';
      if (isAdminRole(role)) {
        const parsed = parseDashboardHash(window.location.hash, role);
        if (parsed.adminSub && parsed.adminSub !== 'dashboard') {
          return parsed.adminSub;
        }
        const storedSub = localStorage.getItem('vayuthon_admin_subview');
        if (canOpenAdminSubview(storedSub, role)) return storedSub;
      }
    } catch (e) { }
    return 'dashboard';
  });
  const adminHash = useDashboardHash();
  const [adminPath, adminQuery] = adminHash.split('?');
  const showCoordinatorWorkstreams = adminSubView === 'users' && adminPath === '#admin/users'
    && new URLSearchParams(adminQuery).get('tab') === 'workstreams';
  const presentationTab = dashboardPresentationTab(adminSubView, showCoordinatorWorkstreams);
  const showcaseIdentity = !loading && !sessionUnavailable && !showAmbassador && activeTab === 'admin' &&
    isAdminRole(user?.role) && user && !user.isSystemToken && !user.impersonation && !user.isAdminImpersonation &&
    primaryRoleRef.current === user.role ? `${user.id}:${user.role}` : null;
  const presentationScope = presentationTab ? showcaseIdentity : null;
  const useOriginalPresentation = presentationTab === 'overview' || presentationTab === 'squads';
  const showcaseAccess = useShowcaseDashboard(apiBase, token, presentationScope, useOriginalPresentation);
  const authorizedPresentation = showcaseAccess.state;
  const [liveDashboardScope, setLiveDashboardScope] = useState<string | null>(null);
  const liveOverride = Boolean(presentationScope && liveDashboardScope === presentationScope);
  const presentationState = liveOverride ? 'live' : authorizedPresentation;
  const dashboardPresentation = liveOverride ? null : showcaseAccess.dashboard;
  const readLiveAdmin = presentationState === 'live' || dashboardPresentation?.mode === 'combined';
  const [statusMsg, setStatusMsg] = useState<StatusNotification | null>(null);
  const [eventStatus, setEventStatus] = useState<string>('REGISTRATION_OPEN');
  const [teamEventStartDay, setTeamEventStartDay] = useState<string | null>(null);
  const [submissionDeadline, setSubmissionDeadline] = useState<string | null>(null);
  const [submissionStartAt, setSubmissionStartAt] = useState<string | null>(null);
  const [documentationSubmissionDeadline, setDocumentationSubmissionDeadline] = useState<string | null>(null);
  const [documentationSubmissionStartAt, setDocumentationSubmissionStartAt] = useState<string | null>(null);
  const [spotPaymentMode, setSpotPaymentMode] = useState<'portal' | 'cash' | 'both'>('both');
  const [enabledGateways, setEnabledGateways] = useState<Array<'razorpay' | 'cashfree'>>(['razorpay', 'cashfree']);
  const [projectFeedbackEnabled, setProjectFeedbackEnabled] = useState(false);
  // Deliverables submission state
  const [subTitle, setSubTitle] = useState('');
  const [subSummary, setSubSummary] = useState('');
  const [documentationAvailable, setDocumentationAvailable] = useState(true);
  const [submissionLoadError, setSubmissionLoadError] = useState('');
  const [submissionLoadStatus, setSubmissionLoadStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [submissionArtifacts, setSubmissionArtifacts] = useState<SubmissionArtifacts>({});
  const [subTechStack, setSubTechStack] = useState('');
  const [projectSubmissionNotice, setProjectSubmissionNotice] = useState<StatusNotification | null>(null);
  const [submittingProject, setSubmittingProject] = useState(false);
  const [lockedViewNotice, setLockedViewNotice] = useState<'registration' | 'payment' | null>(null);
  const [documentationUrl, setDocumentationUrl] = useState('');
  const [submittingDocumentation, setSubmittingDocumentation] = useState(false);

  // Judge scoring state
  const [evaluatingTeamId, setEvaluatingTeamId] = useState<string | null>(null);
  const [judgeDrafts, setJudgeDrafts] = useState<JudgeDrafts>({});
  const [savingScore, setSavingScore] = useState(false);
  const [coordinatorCapabilities, setCoordinatorCapabilities] = useState<{ canManageOperations: boolean; canManageContent: boolean } | null>(null);

  useEffect(() => {
    const storedToken = localStorage.getItem('vayuthon_token');
    const storedUser = localStorage.getItem('vayuthon_user');

    if (!storedToken) {
      clearBrowserSession();
      openDashboardSignIn();
      return;
    }

    setToken(storedToken);

    let initialRole = 'participant';
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        setUser(u);
        initialRole = u.role || 'participant';
      } catch (e) { }
    }
    currentRoleRef.current = initialRole;

    const parsed = parseDashboardHash(window.location.hash, initialRole);
    let targetTab: DashboardTab = parsed.tab;
    const urlParams = new URLSearchParams(window.location.search);
    if ((urlParams.get('action') === 'register' || window.location.hash === '#register') && isTabAllowedForRole(initialRole, 'register')) {
      targetTab = 'register';
    }
    setActiveTab(targetTab);
    if (parsed.adminSub) {
      setAdminSubView(parsed.adminSub);
    }

    const handleSwitchTab = (e: any) => {
      const requested = e.detail as DashboardTab;
      const currentRole = currentRoleRef.current;
      if (isTabAllowedForRole(currentRole, requested)) {
        setActiveTab(requested);
        window.location.hash = requested;
      } else {
        const fallback = getDefaultTabForRole(currentRole);
        setActiveTab(fallback);
        window.location.hash = fallback;
      }
    };

    const handleHashChange = () => {
      const currentRole = currentRoleRef.current;
      const parsed = parseDashboardHash(window.location.hash, currentRole);
      setActiveTab(parsed.tab);
      if (parsed.adminSub) {
        setAdminSubView(parsed.adminSub);
      }
    };

    window.addEventListener('vayuthon:switch-tab', handleSwitchTab);
    window.addEventListener('hashchange', handleHashChange);

    void fetchMe(storedToken);

    return () => {
      window.removeEventListener('vayuthon:switch-tab', handleSwitchTab);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    return monitorDashboardSession(apiBase, token, expireSession, setToken);
  }, [apiBase, token]);

  const fetchEventConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/config`);
      if (res.ok) {
        const data = await res.json();
        const st = data.config?.status || data.config?.currentPhase;
        if (st) setEventStatus(st);
        const start = typeof data.config?.startAt === 'string' ? Date.parse(data.config.startAt) : NaN;
        const startDay = Number.isFinite(start)
          ? new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(start)
          : typeof data.config?.eventDate === 'string' ? data.config.eventDate : null;
        setTeamEventStartDay(startDay);
        setSubmissionDeadline(data.config?.submissionDeadline || null);
        setSubmissionStartAt(data.config?.submissionStartAt || null);
        setDocumentationSubmissionDeadline(data.config?.documentationSubmissionDeadline || null);
        setDocumentationSubmissionStartAt(data.config?.documentationSubmissionStartAt || null);
        const paymentMode = data.config?.spotRegistrationPaymentMode;
        if (paymentMode === 'portal' || paymentMode === 'cash' || paymentMode === 'both') setSpotPaymentMode(paymentMode);
        if (Array.isArray(data.config?.enabledPaymentGateways)) {
          const valid = data.config.enabledPaymentGateways.filter((g: string) => g === 'razorpay' || g === 'cashfree');
          if (valid.length > 0) setEnabledGateways(valid);
        }
        setProjectFeedbackEnabled(Boolean(data.config?.projectFeedbackEnabled));
      }
    } catch (e) { }
  };

  // Synchronize the verified account and workspace to the header dropdown.
  useEffect(() => {
    if (loading || sessionUnavailable || !token) return;
    window.dispatchEvent(
      new CustomEvent('vayuthon:sync-dashboard', {
        detail: {
          activeTab: showAmbassador ? 'ambassador' : activeTab,
          user,
          identity: user ? { ...user, role: user.roles?.[0] || user.role } : user,
          team,
          judgeCount: judgeAssignmentCount,
          deliberationActive,
          mentorCount: mentorAssignmentCount,
          volunteerCount: volunteerSummary?.totalParticipants,
        },
      })
    );
  }, [activeTab, user, team, deliberationActive, judgeAssignmentCount, mentorAssignmentCount, volunteerSummary?.totalParticipants, showAmbassador, loading, sessionUnavailable, token]);

  // Deep-linkable hash synchronization for active tab and admin subviews
  useEffect(() => {
    if (loading || !user) return;
    if (!isTabAllowedForRole(user.role, activeTab)) {
      const fallback = getDefaultTabForRole(user.role);
      setActiveTab(fallback);
      window.location.hash = fallback;
      return;
    }
    let expectedHash = `#${activeTab}`;
    if (activeTab === 'admin') {
      expectedHash = getAdminHash(adminSubView);
      localStorage.setItem('vayuthon_admin_subview', adminSubView);
    }
    const currentHash = activeTab === 'admin' && window.location.hash.startsWith('#admin/')
      ? window.location.hash.split('?')[0]
      : window.location.hash;
    if (currentHash !== expectedHash) {
      window.location.hash = expectedHash.replace(/^#/, '');
    }
  }, [activeTab, adminSubView, user?.role, loading, showAmbassador]);

  // Guard: For builders, systematically constrain navigation based on squad registration and payment confirmation
  useEffect(() => {
    const isBuilder = user?.role === 'captain' || user?.role === 'participant';
    if (!loading && !showAmbassador && isBuilder && squadOverviewStatus === 'ready') {
      if (!team) {
        const allowedUnregisteredTabs: DashboardTab[] = ['squad', 'register', 'profile', 'privacy', 'eventFeedback', 'referrals'];
        if (!allowedUnregisteredTabs.includes(activeTab)) {
          setLockedViewNotice('registration');
          setActiveTab('squad');
          if (typeof window !== 'undefined' && window.location.hash !== '#squad') {
            window.location.hash = 'squad';
          }
        }
      } else {
        const isConfirmed = team.status === 'confirmed' || team.status === 'checked_in';
        if (!isConfirmed) {
          const allowedUnpaidTabs: DashboardTab[] = ['squad', 'team', 'accommodation', 'profile', 'privacy', 'eventFeedback', 'payment', 'referrals', 'register'];
          if (!allowedUnpaidTabs.includes(activeTab)) {
            setLockedViewNotice('payment');
            setActiveTab('payment');
            if (typeof window !== 'undefined' && window.location.hash !== '#payment') {
              window.location.hash = 'payment';
            }
          }
        }
      }
    }
  }, [loading, team, activeTab, user?.role, showAmbassador, squadOverviewStatus]);

  const fetchMe = async (authToken: string, allowRenewal = true): Promise<void> => {
    setLoading(true);
    setSessionUnavailable(false);
    try {
      const res = await fetch(`${apiBase}/api/auth/me`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (localStorage.getItem('vayuthon_token') !== authToken) return;
      if (res.status === 401) {
        const next = allowRenewal ? await renewBrowserSession(apiBase, authToken) : null;
        if (next) {
          setToken(next);
          await fetchMe(next, false);
        } else if (localStorage.getItem('vayuthon_token') === authToken) {
          if (next === null && localStorage.getItem('vayuthon_admin_identity')) {
            try {
              const saved = JSON.parse(localStorage.getItem('vayuthon_admin_identity') || 'null');
              if (saved?.token && saved?.user) {
                await fetch(`${apiBase}/api/admin/squad-access/end-current`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saved.token}` }, body: JSON.stringify({ sessionId: JSON.parse(localStorage.getItem('vayuthon_user') || '{}')?.impersonation?.sessionId }) });
                localStorage.setItem('vayuthon_token', saved.token);
                localStorage.setItem('vayuthon_user', JSON.stringify(saved.user));
                localStorage.removeItem('vayuthon_admin_identity');
                window.location.replace('/dashboard#admin/squads');
              } else expireSession();
            } catch { expireSession(); }
          }
          else if (next === null) expireSession();
          else setSessionUnavailable(true);
        }
        return;
      }
      if (!res.ok) throw new Error('Unable to verify session');
      const data = await res.json();
      if (localStorage.getItem('vayuthon_token') !== authToken) return;
      const account: AuthUser = data.user;
      if (account.isAdminImpersonation) {
        try {
          const saved = JSON.parse(localStorage.getItem('vayuthon_admin_identity') || 'null');
          if (saved?.token && saved?.user) {
            setAdminIdentity(saved);
          } else { setSessionUnavailable(true); return; }
        } catch { }
      }
      authToken = await upgradeLegacyBrowserSession(apiBase, authToken);
      if (localStorage.getItem('vayuthon_token') !== authToken) return;
      setToken(authToken);
      primaryRoleRef.current = account.role;
      setProfileComplete(account.profileComplete === true || account.isSystemToken === true);
      setProfileCompletionLoading(false);
      localStorage.setItem('vayuthon_user', JSON.stringify(account));

      const params = new URLSearchParams(window.location.search);
      const requestedWorkspace = params.get('workspace');
      const preferenceKey = `vayuthon_workspace:${account.id}`;
      const roles = account.roles ?? [account.role];
      const bareDashboard = !window.location.hash && !window.location.search;
      const savedWorkspace = bareDashboard ? localStorage.getItem(preferenceKey) : null;
      const candidate = requestedWorkspace
        || (bareDashboard && !roles.includes('ambassador') ? savedWorkspace : null);
      // An approved ambassador who already has a builder account keeps both
      // roles. On a fresh, unqualified dashboard visit, open the newly granted
      // ambassador workspace; explicit workspace URLs and saved preferences
      // still take precedence.
      const selectedRole = roles.find((role) => role === candidate)
        ?? (bareDashboard && roles.includes('ambassador') ? 'ambassador' : account.role);
      const openAmbassador = selectedRole === 'ambassador' && roles.includes('ambassador')
        && (requestedWorkspace === 'ambassador' || bareDashboard);
      const confirmedUser = { ...account, role: selectedRole };
      currentRoleRef.current = confirmedUser.role;
      setUser(confirmedUser);
      ambassadorWorkspaceRef.current = openAmbassador;
      setWorkspaceRole(selectedRole);
      if (requestedWorkspace && !roles.some((role) => role === requestedWorkspace)) {
        params.delete('workspace');
        const query = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
      }
      if (roles.length > 1 && (requestedWorkspace || bareDashboard)) {
        localStorage.setItem(preferenceKey, selectedRole);
      }
      if (openAmbassador) return;

      const { tab, adminSub } = parseDashboardHash(window.location.hash, confirmedUser.role);
      const openRegistration = params.get('action') === 'register' && isTabAllowedForRole(confirmedUser.role, 'register');
      const workspaceTab = openAmbassador ? 'ambassador' : isTabAllowedForRole(confirmedUser.role, tab) ? tab : getDefaultTabForRole(confirmedUser.role);
      setActiveTab(openRegistration ? 'register' : workspaceTab);
      if (adminSub && isAdminRole(confirmedUser.role)) setAdminSubView(adminSub);

      // Strictly query only role-authorized APIs
      if (isAdminRole(confirmedUser.role)) {
        // Admin data sets are deliberately loaded only when their dedicated
        // workspace is opened; a dashboard visit must not download every
        // roster, payment, and profile in the edition.
      } else if (confirmedUser.role === 'captain' || confirmedUser.role === 'participant') {
        // Event status only drives builder-only deliverables access. Avoid an
        // unnecessary public configuration request for every staff workspace.
        fetchEventConfig();
        await fetchMyTeam(authToken, 'overview');
      } else if (confirmedUser.role === 'coordinator') {
        try {
          const capabilityResponse = await fetch(`${apiBase}/api/coordinator/capabilities`, { headers: { Authorization: `Bearer ${authToken}` } });
          const capabilityData = await capabilityResponse.json();
          if (!capabilityResponse.ok || !capabilityData.success) throw new Error('Unable to load coordinator access');
          const capabilities = capabilityData.capabilities;
          setCoordinatorCapabilities(capabilities);
          setActiveTab((current) => {
            const operationsTab = current === 'coordinator' || current === 'coordinatorTasks' || current === 'coordinatorIncidents';
            if (operationsTab && !capabilities.canManageOperations) return 'coordinatorContent';
            if (current === 'coordinatorContent' && !capabilities.canManageContent) return 'coordinator';
            return current;
          });
        } catch {
          // Keep established operations access available while a non-critical
          // capability lookup is temporarily unavailable.
          setCoordinatorCapabilities({ canManageOperations: true, canManageContent: false });
        }
      }
    } catch {
      setSessionUnavailable(true);
    } finally {
      setLoading(false);
    }
  };

  async function saveTeamDetails(
    action: 'edit_team_name' | 'edit_project_details',
    details: Partial<Pick<TeamData, 'teamName' | 'problemStatementTitle' | 'solutionMedium'>>,
  ) {
    if (!token || !team) throw new Error('Sign in to edit team details.');
    if (action === 'edit_team_name' && teamDetails?.status !== 'ready') throw new Error('Reload the team roster before saving.');
    const response = await fetch(`${apiBase}/api/team-join`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, teamId: team.id, ...details }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error(data?.error || 'Could not save changes.');
    setTeam((current) => current?.id === team.id ? { ...current, ...details } : current);
    setTeamDetailsRead(current => current?.authToken === token && current.teamId === team.id && current.snapshot
      ? { ...current, snapshot: { ...current.snapshot, ...details } } : current);
    const updatedProblem = details.problemStatementTitle;
    if (updatedProblem && !team.submission) {
      setSubTitle((current) => current === team.problemStatementTitle ? updatedProblem : current);
    }
  }

  const fetchTeamDetails = async (authToken: string, teamId: string) => {
    teamDetailsFresh.current = undefined;
    teamDetailsRequest.current?.abort();
    const controller = new AbortController();
    teamDetailsRequest.current = controller;
    const isCurrent = () => teamDetailsRequest.current === controller && activeTabRef.current === 'team'
      && localStorage.getItem('vayuthon_token') === authToken;
    const update = (status: 'loading' | 'ready' | 'error', snapshot?: TeamData) => {
      if (!isCurrent()) return;
      setTeamDetailsRead(current => ({
        authToken, teamId, status, snapshot: snapshot ?? (current?.authToken === authToken && current?.teamId === teamId ? current.snapshot : undefined),
      }));
    };
    update('loading');
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(`${apiBase}/api/squad/team`, {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: controller.signal,
      });
      const data = await res.json();
      if (!isCurrent()) return;
      if (res.status === 404 || (res.ok && data?.success === true && data.team?.id !== teamId)) {
        // A transfer or withdrawal may have changed membership. Ask the overview
        // to determine the new squad rather than mixing records from two squads.
        update('error');
        void fetchMyTeam(authToken, 'overview');
        return;
      }
      if (!res.ok || data?.success !== true || typeof data.team?.teamEditsEnabled !== 'boolean' || !Array.isArray(data.team?.participants) ||
        !data.team.participants.every((member: any) => typeof member?.id === 'string'
          && typeof member?.name === 'string' && typeof member?.email === 'string')) throw new Error();
      teamDetailsFresh.current = { authToken, teamId, role: currentRoleRef.current, time: performance.now() };
      update('ready', data.team);
      setTeam(current => current?.id === teamId ? { ...current, ...data.team } : current);
    } catch {
      update('error');
    } finally {
      window.clearTimeout(timeout);
      if (teamDetailsRequest.current === controller) teamDetailsRequest.current = null;
    }
  };

  const fetchMyTeam = async (authToken: string, scope: 'overview' | 'payment' | 'submission' = 'overview') => {
    const overviewRead = scope === 'overview' ? ++squadOverviewRead.current : null;
    const isCurrentOverview = () => overviewRead !== null && overviewRead === squadOverviewRead.current
      && localStorage.getItem('vayuthon_token') === authToken;
    if (overviewRead !== null) {
      setSquadOverview(current => current?.authToken === authToken && current.status === 'ready'
        ? current : { authToken, status: 'loading' });
    }
    const paymentTeamId = scope === 'payment' ? team?.id : undefined;
    const paymentRequest = paymentTeamId ? ++paymentRead.current : null;
    const isCurrentPayment = () => paymentRequest !== null && paymentRequest === paymentRead.current
      && localStorage.getItem('vayuthon_token') === authToken;
    const updatePayment = (status: 'loading' | 'error' | 'ready') => {
      if (paymentTeamId && isCurrentPayment()) setPaymentReadState({ authToken, teamId: paymentTeamId, status });
    };
    if (scope === 'payment') {
      if (!paymentTeamId) return false;
      updatePayment('loading');
    }
    if (scope === 'submission') {
      setSubmissionLoadStatus('loading');
      setSubmissionLoadError('');
    }
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      let res = await fetch(`${apiBase}/api/squad/${scope}`, { headers, ...((scope === 'overview' || scope === 'payment') && { signal: AbortSignal.timeout(12000) }) });
      let legacySubmission = false;
      if (scope === 'submission' && res.status === 404) {
        const body = await res.clone().text();
        if (/route not found|^404 not found$/i.test(body.trim())) {
          res = await fetch(`${apiBase}/api/squad/my-team`, { headers });
          legacySubmission = true;
        }
      }
      if (scope === 'overview') {
        if (!res.ok) throw new Error('Squad overview unavailable.');
        const data = await res.json();
        if (data?.success !== true || (data.team !== null && typeof data.team?.id !== 'string')) {
          throw new Error('Squad overview unavailable.');
        }
        if (isCurrentOverview()) {
          setTeam(current => data.team && current?.id === data.team.id ? { ...current, ...data.team } : data.team);
          setSquadOverview({ authToken, status: 'ready' });
        }
        return;
      }
      if (scope === 'payment') {
        if (!res.ok) throw new Error('Payment status unavailable.');
        const data = await res.json();
        if (data?.success !== true || data.team?.id !== paymentTeamId || !Object.hasOwn(data.team, 'payment')) {
          throw new Error('Payment status unavailable.');
        }
        if (!isCurrentPayment()) return false;
        setTeam(current => current?.id === paymentTeamId ? { ...current, ...data.team } : current);
        updatePayment('ready');
        return ['confirmed', 'checked_in'].includes(data.team.status) ? 'confirmed' : 'pending';
      }
      if (res.ok) {
        const data = await res.json();
        if (data.team) setTeam((previous) => ({ ...previous, ...data.team }));
        if (scope === 'submission' && data.team) {
          setDocumentationAvailable(!legacySubmission && data.documentationAvailable !== false);
          if (data.team.submission) {
            setSubTitle(data.team.submission.title || '');
            setSubSummary(data.team.submission.summary || '');
            setSubmissionArtifacts(readSubmissionArtifacts(data.team.submission));
            setSubTechStack((data.team.submission.tech_stack || []).join(', '));
          } else {
            setSubTitle(data.team.problemStatementTitle || '');
            setSubSummary('');
            setSubmissionArtifacts({});
            setSubTechStack('');
          }
          setDocumentationUrl(data.team.documentationSubmission?.documentation_url || '');
          setSubmissionLoadStatus('ready');
        } else if (scope === 'submission') {
          setSubmissionLoadStatus('error');
        }
      } else if (scope === 'submission') {
        if (res.status === 401) {
          setSubmissionLoadError('Your session could not access project submissions. Sign in again and reopen this page.');
        } else if (res.status === 404) {
          setSubmissionLoadError('No team submission record was found for your account. Check your team registration and try again.');
        }
        setSubmissionLoadStatus('error');
      }
    } catch {
      if (isCurrentOverview()) setSquadOverview({ authToken, status: 'error' });
      if (scope === 'payment') {
        updatePayment('error');
        return false;
      }
      if (scope === 'submission') setSubmissionLoadStatus('error');
    }
  };

  const fetchCheckInPass = async (authToken: string) => {
    if (user?.isAdminImpersonation && user.impersonation?.mode !== 'account') return;
    const request = ++checkInPassRequest.current;
    const update = (status: 'loading' | 'unavailable' | 'error' | 'ready', pass: EventPass | null = null) => {
      if (request === checkInPassRequest.current && localStorage.getItem('vayuthon_token') === authToken) {
        setCheckInPassState({ authToken, status, pass });
      }
    };
    update('loading');
    try {
      const res = await fetch(`${apiBase}/api/squad/checkin-pass`, {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if ((res.status === 404 && data.success === false) || (res.status === 403 && data.code === 'PAYMENT_PENDING')) {
        update('unavailable');
      } else if (res.ok && data.success === true && typeof data.pass?.token === 'string' && data.pass.token) {
        update('ready', data.pass);
      } else {
        update('error');
      }
    } catch {
      update('error');
    }
  };

  const teamDetailsAreFresh = (authToken: string, teamId: string) => {
    const fresh = teamDetailsFresh.current;
    return fresh?.authToken === authToken && fresh.teamId === teamId && fresh.role === currentRoleRef.current
      && performance.now() - fresh.time < 30_000;
  };

  // Detail requests are deliberately lazy. The overview is small; roster,
  // payment, check-in pass, and submission records are requested only on their
  // dedicated screens.
  useEffect(() => {
    if (showAmbassador || !token || (user?.role !== 'captain' && user?.role !== 'participant')) return;
    const scope = activeTab === 'deliverables' ? 'submission' : activeTab === 'referrals' ? 'overview' : null;
    if (scope) fetchMyTeam(token, scope);
    if (activeTab === 'checkinPass') fetchCheckInPass(token);
  }, [activeTab, token, user?.role, user?.isAdminImpersonation, user?.impersonation?.mode, showAmbassador]);

  useEffect(() => {
    if (!showAmbassador && activeTab === 'team' && token && team?.id && (user?.role === 'captain' || user?.role === 'participant')) {
      if (!teamDetailsAreFresh(token, team.id)) void fetchTeamDetails(token, team.id);
    }
    return () => {
      teamDetailsRequest.current?.abort();
      teamDetailsRequest.current = null;
    };
  }, [apiBase, activeTab, token, team?.id, user?.role, showAmbassador]);

  useEffect(() => {
    if (showAmbassador || activeTab !== 'payment' || !token || !team?.id || squadOverviewStatus !== 'ready'
      || (user?.role !== 'captain' && user?.role !== 'participant')) return;
    void fetchMyTeam(token, 'payment');
  }, [activeTab, token, team?.id, squadOverviewStatus, user?.role, showAmbassador]);

  useEffect(() => {
    setDeliberationActive(false);
    if (showAmbassador || !token || user?.role !== 'judge') return;
    let cancelled = false;
    const refreshDeliberation = async () => {
      try {
        const response = await fetch(`${apiBase}/api/judge/deliberation/current?summary=true`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled) setDeliberationActive(['active', 'head_to_head'].includes(data.session?.status));
      } catch {
        // Keep the last known status until the next successful refresh.
      }
    };
    void refreshDeliberation();
    const interval = setInterval(refreshDeliberation, 12000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [apiBase, token, user?.role, showAmbassador]);

  useEffect(() => {
    setJudgeAssignmentCount(undefined);
    setJudgeOverviewStage(null);
    setJudgeOverviewError(false);
    setJudgeStageOpen(null);
    setJudgeQueueError(false);
    setJudgeRoundKind(undefined);
    setJudgeTeams([]);
    return () => {
      for (const controller of Object.values(judgeReads.current)) controller?.abort();
      judgeReads.current = {};
    };
  }, [apiBase, token, user?.id, user?.role]);

  useEffect(() => {
    if (!loading && !sessionUnavailable && !showAmbassador && token && user?.role === 'judge') void fetchJudgeSummary(token);
  }, [apiBase, token, user?.id, user?.role, loading, sessionUnavailable, showAmbassador]);

  useEffect(() => {
    if (!loading && !sessionUnavailable && !showAmbassador && token && activeTab === 'judgeQueue'
      && isTabAllowedForRole(user?.role, 'judgeQueue')) void fetchJudgeTeams(token);
    return () => {
      judgeReads.current.queue?.abort();
      delete judgeReads.current.queue;
    };
  }, [apiBase, token, user?.id, user?.role, activeTab, loading, sessionUnavailable, showAmbassador]);

  useEffect(() => {
    setMentorAssignmentCount(undefined);
    setMentorSummaryError(false);
    setMentorTeamsState('loading');
    setMentorTeams([]);
    return () => {
      for (const controller of Object.values(mentorReads.current)) controller?.abort();
      mentorReads.current = {};
    };
  }, [apiBase, token, user?.id, user?.role]);

  useEffect(() => {
    if (!loading && !sessionUnavailable && !showAmbassador && token && user?.role === 'mentor') void fetchMentorSummary(token);
  }, [apiBase, token, user?.id, user?.role, loading, sessionUnavailable, showAmbassador]);

  useEffect(() => {
    if (!loading && !sessionUnavailable && !showAmbassador && token && activeTab === 'mentorTeams'
      && isTabAllowedForRole(user?.role, 'mentorTeams')) void fetchMentorTeams(token);
    return () => {
      mentorReads.current.roster?.abort();
      delete mentorReads.current.roster;
    };
  }, [apiBase, token, user?.id, user?.role, activeTab, loading, sessionUnavailable, showAmbassador]);

  useEffect(() => {
    setVolunteerSummary(undefined);
    setVolunteerSummaryError(false);
    setVolunteerRosterState('loading');
    setVolunteerParticipants([]);
    return () => {
      for (const controller of Object.values(volunteerReads.current)) controller?.abort();
      volunteerReads.current = {};
    };
  }, [apiBase, token, user?.id, user?.role]);

  useEffect(() => {
    if (!loading && !sessionUnavailable && !showAmbassador && token && user?.role === 'volunteer') {
      void fetchVolunteerSummary(token);
    }
  }, [apiBase, token, user?.id, user?.role, loading, sessionUnavailable, showAmbassador]);

  useEffect(() => {
    if (!loading && !sessionUnavailable && !showAmbassador && token && activeTab === 'volunteerRoster'
      && isTabAllowedForRole(user?.role, 'volunteerRoster')) void fetchVolunteerRoster(token);
    return () => {
      volunteerReads.current.roster?.abort();
      delete volunteerReads.current.roster;
    };
  }, [apiBase, token, user?.id, user?.role, activeTab, loading, sessionUnavailable, showAmbassador]);

  useEffect(() => {
    if (loading || sessionUnavailable || !token || !isAdminRole(user?.role) || activeTab !== 'admin' || !readLiveAdmin) return;
    if (adminSubView !== 'dashboard' && adminSubView !== 'squads' && adminSubView !== 'seating' && adminSubView !== 'users') return;
    if (adminSubView === 'users' && user?.role !== 'super_admin') return;
    if (showCoordinatorWorkstreams) return;

    const controller = new AbortController();
    const request = async (path: string) => {
      const response = await fetch(`${apiBase}/api/admin/${path}`, {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Unable to load admin data');
      return response.json();
    };
    const isCurrent = () => !controller.signal.aborted && localStorage.getItem('vayuthon_token') === token;
    const setStatus = (status: 'loading' | 'ready' | 'error') =>
      setAdminRequest({ scope: adminReadScope, view: adminSubView, status });
    const keys = adminSubView === 'dashboard' ? ['overview'] as const
      : adminSubView === 'users' ? ['squads', 'accounts'] as const : ['squads'] as const;
    const fresh = (key: typeof keys[number]) => {
      const last = adminFresh.current[key];
      return last?.scope === adminReadScope && last.version === adminRefresh && performance.now() - last.time < 30_000;
    };
    const stamp = (key: typeof keys[number]) => {
      adminFresh.current[key] = { scope: adminReadScope, version: adminRefresh, time: performance.now() };
    };
    // Reuse only recent, successful reads for the same authenticated workspace.
    // Manual refresh and mutations advance adminRefresh and bypass all snapshots.
    if (keys.every(fresh)) {
      if (isCurrent()) setStatus('ready');
      return;
    }
    setStatus('loading');
    const load = async () => {
      if (adminSubView === 'dashboard') {
        adminFresh.current.overview = undefined;
        const [registrations, accounts] = await Promise.all([
          request('registrations?view=overview'),
          user?.role === 'super_admin' ? request('users?view=overview') : null,
        ]);
        if (!isCurrent()) return;
        if (!Array.isArray(registrations?.teams) || !Number.isFinite(registrations?.summary?.totalSquads)
          || (user?.role === 'super_admin' && (!Array.isArray(accounts?.users) || !Number.isFinite(accounts?.totalUsers)))) {
          throw new Error('Incomplete admin overview');
        }
        setAdminOverview({
          teams: registrations.teams,
          summary: registrations.summary,
          requestCounts: registrations.requestCounts,
          users: accounts?.users ?? [],
          totalUsers: accounts?.totalUsers ?? 0,
        });
        stamp('overview');
      } else {
        const loadSquads = !fresh('squads');
        const loadAccounts = adminSubView === 'users' && !fresh('accounts');
        if (loadSquads) adminFresh.current.squads = undefined;
        if (loadAccounts) adminFresh.current.accounts = undefined;
        const [registrations, accounts] = await Promise.all([
          loadSquads ? request('registrations') : null,
          loadAccounts ? request('users') : null,
        ]);
        if (!isCurrent()) return;
        if ((loadSquads && !Array.isArray(registrations?.teams)) || (loadAccounts && !Array.isArray(accounts?.users))) {
          throw new Error('Incomplete admin records');
        }
        if (loadSquads) {
          setAdminRegistrations(registrations.teams);
          setAdminEventStartDay(typeof registrations.eventStartDay === 'string' ? registrations.eventStartDay : null);
          stamp('squads');
        }
        if (loadAccounts) {
          setAdminUsers(accounts.users);
          stamp('accounts');
        }
      }
      setStatus('ready');
    };
    void load().catch(() => {
      if (isCurrent()) setStatus('error');
    });
    return () => controller.abort();
  }, [activeTab, adminSubView, adminRefresh, adminReadScope, apiBase, loading, readLiveAdmin, sessionUnavailable, showCoordinatorWorkstreams, token, user?.role]);

  const loadJudgeData = async (authToken: string, kind: 'summary' | 'queue') => {
    judgeReads.current[kind]?.abort();
    const controller = new AbortController();
    judgeReads.current[kind] = controller;
    if (kind === 'queue') {
      setJudgeStageOpen(null);
      setJudgeQueueError(false);
    } else {
      setJudgeOverviewError(false);
    }
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${apiBase}/api/judge/teams${kind === 'summary' ? '?summary=true' : ''}`, {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: controller.signal,
      });
      const data = await response.json();
      if (judgeReads.current[kind] !== controller) return false;
      if (!response.ok || data?.success !== true || typeof data.stageOpen !== 'boolean'
        || !Number.isInteger(data.totalTeams) || data.totalTeams < 0) throw new Error();
      if (kind === 'queue') {
        if (!Array.isArray(data.teams) || !data.teams.every((team: any) =>
          typeof team?.id === 'string' && typeof team.teamName === 'string' && typeof team.roundId === 'string')) throw new Error();
        setJudgeStageOpen(data.stageOpen);
        setJudgeRoundKind(data.round?.kind);
        setJudgeTeams(data.teams);
      } else {
        setJudgeOverviewStage(data.stageOpen);
        setJudgeAssignmentCount(data.totalTeams);
      }
      return true;
    } catch {
      if (judgeReads.current[kind] !== controller) return false;
      if (kind === 'queue') setJudgeQueueError(true);
      else {
        setJudgeOverviewStage(null);
        setJudgeAssignmentCount(undefined);
        setJudgeOverviewError(true);
      }
      return false;
    } finally {
      window.clearTimeout(timeout);
      if (judgeReads.current[kind] === controller) delete judgeReads.current[kind];
    }
  };

  const fetchJudgeTeams = (authToken: string) => loadJudgeData(authToken, 'queue');
  const fetchJudgeSummary = (authToken: string) => loadJudgeData(authToken, 'summary');

  const loadMentorData = async (authToken: string, kind: 'summary' | 'roster') => {
    mentorReads.current[kind]?.abort();
    const controller = new AbortController();
    mentorReads.current[kind] = controller;
    if (kind === 'roster') setMentorTeamsState('loading');
    else setMentorSummaryError(false);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${apiBase}/api/mentor/teams${kind === 'summary' ? '?summary=true' : ''}`, {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true) throw new Error();
      if (mentorReads.current[kind] !== controller) return;
      if (kind === 'roster') {
        if (!Array.isArray(data.teams)) throw new Error();
        setMentorTeams(data.teams);
        setMentorTeamsState('ready');
      } else {
        if (!Number.isInteger(data.totalTeams) || data.totalTeams < 0) throw new Error();
        setMentorAssignmentCount(data.totalTeams);
      }
    } catch {
      if (mentorReads.current[kind] !== controller) return;
      if (kind === 'roster') setMentorTeamsState('error');
      else {
        setMentorAssignmentCount(undefined);
        setMentorSummaryError(true);
      }
    } finally {
      window.clearTimeout(timeout);
      if (mentorReads.current[kind] === controller) delete mentorReads.current[kind];
    }
  };

  const fetchMentorTeams = (authToken: string) => loadMentorData(authToken, 'roster');
  const fetchMentorSummary = (authToken: string) => loadMentorData(authToken, 'summary');

  const loadVolunteerData = async (authToken: string, kind: 'summary' | 'roster') => {
    volunteerReads.current[kind]?.abort();
    const controller = new AbortController();
    volunteerReads.current[kind] = controller;
    if (kind === 'roster') setVolunteerRosterState('loading');
    else setVolunteerSummaryError(false);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${apiBase}/api/volunteer/roster${kind === 'summary' ? '?summary=true' : ''}`, {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true) throw new Error();
      if (volunteerReads.current[kind] !== controller) return;
      if (kind === 'roster') {
        if (!Array.isArray(data.participants)) throw new Error();
        setVolunteerParticipants(data.participants);
        setVolunteerRosterState('ready');
      } else {
        if (![data.totalParticipants, data.checkedInCount, data.pendingCount].every(n => Number.isInteger(n) && n >= 0)) throw new Error();
        setVolunteerSummary({ totalParticipants: data.totalParticipants, checkedInCount: data.checkedInCount, pendingCount: data.pendingCount });
      }
    } catch {
      if (volunteerReads.current[kind] !== controller) return;
      if (kind === 'roster') setVolunteerRosterState('error');
      else {
        setVolunteerSummary(undefined);
        setVolunteerSummaryError(true);
      }
    } finally {
      window.clearTimeout(timeout);
      if (volunteerReads.current[kind] === controller) delete volunteerReads.current[kind];
    }
  };

  const fetchVolunteerRoster = (authToken: string) => loadVolunteerData(authToken, 'roster');
  const fetchVolunteerSummary = (authToken: string) => loadVolunteerData(authToken, 'summary');

  function expireSession() {
    clearBrowserSession();
    setToken(null);
    setUser(null);
    openDashboardSignIn();
  }

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    void signOutAndOpenLogin(apiBase);
  };

  const startAccountAccess = async (account: any) => {
    const reason = window.prompt(`Why are you opening ${account.fullName || account.email} for troubleshooting? (8–500 characters)`);
    if (!reason?.trim()) return;
    try {
      const response = await fetch(`${apiBase}/api/admin/users/${encodeURIComponent(account.id)}/access-session`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not open account access.');
      if (token && user) {
        setAdminIdentity({ token, user });
        localStorage.setItem('vayuthon_admin_identity', JSON.stringify({ token, user }));
      }
      localStorage.setItem('vayuthon_token', data.token);
      localStorage.setItem('vayuthon_user', JSON.stringify({ id: account.id, email: account.email, fullName: account.fullName, role: account.role, isAdminImpersonation: true, impersonation: { mode: 'account', targetUserId: account.id, targetFullName: account.fullName, targetRole: account.role, reason: reason.trim(), sessionId: data.sessionId, expiresAt: data.expiresAt } }));
      localStorage.removeItem('vayuthon_session_renewable');
      window.location.assign('/dashboard');
    } catch (error: any) {
      window.alert(error?.message || 'Could not open account access.');
    }
  };

  const endSquadAccess = async () => {
    const impersonation = user?.impersonation;
    if (!impersonation || endingAccountAccess) return;
    const adminStored = adminIdentity || (() => {
      try { return JSON.parse(localStorage.getItem('vayuthon_admin_identity') || 'null'); } catch { return null; }
    })();
    setEndingAccountAccess(true);
    if (adminStored?.token && adminStored?.user) {
      // Restore the admin in the current app immediately. Ending the audited
      // server session is best-effort and must not hold the button/navigation.
      localStorage.setItem('vayuthon_token', adminStored.token);
      localStorage.setItem('vayuthon_user', JSON.stringify(adminStored.user));
      localStorage.removeItem('vayuthon_admin_identity');
      localStorage.removeItem('vayuthon_session_renewable');
      setToken(adminStored.token);
      setUser(adminStored.user);
      setAdminIdentity(null);
      setWorkspaceRole(undefined);
      primaryRoleRef.current = adminStored.user.role;
      currentRoleRef.current = adminStored.user.role;
      setAdminSubView('users');
      setActiveTab('admin');
      window.history.replaceState(null, '', '/dashboard#admin/users');
      void fetch(`${apiBase}/api/admin/squad-access/end-current`, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminStored.token}` },
        body: JSON.stringify({ sessionId: impersonation.sessionId }),
      }).catch(() => undefined);
    } else {
      localStorage.removeItem('vayuthon_admin_identity');
      clearBrowserSession();
      window.location.replace('/login/');
    }
  };

  const handleSubmitProject = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!team || !token) return;
    setProjectSubmissionNotice(null);

    const validationRes = validateProjectSubmission(subTitle, subSummary, submissionArtifacts.githubUrl || '', false);
    if (!validationRes.valid) {
      setProjectSubmissionNotice({ type: 'error', text: validationRes.error || 'Please fill in all required project deliverables correctly.' });
      return;
    }
    const artifactErrors = validateSubmissionArtifacts(team.solutionMedium, submissionArtifacts);
    if (artifactErrors.length) {
      setProjectSubmissionNotice({ type: 'error', text: artifactErrors.join(' ') });
      return;
    }
    const startsAt = submissionStartAt ? Date.parse(submissionStartAt) : NaN;
    const endsAt = submissionDeadline ? Date.parse(submissionDeadline) : NaN;
    const submittedAt = Date.now();
    if (['RESULTS_PUBLISHED', 'ARCHIVED'].includes(eventStatus) || !(submittedAt >= startsAt && submittedAt < endsAt)) {
      setProjectSubmissionNotice({ type: 'error', text: 'The project submission window is closed.' });
      return;
    }

    setSubmittingProject(true);

    const techArray = subTechStack.split(',').map((s) => s.trim()).filter(Boolean);

    try {
      const res = await fetch(`${apiBase}/api/squad/submit-project`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          teamId: team.id,
          title: subTitle.trim(),
          summary: subSummary.trim(),
          ...Object.fromEntries(Object.entries(submissionArtifacts).map(([field, value]) => [field, value.trim()]).filter(([, value]) => value)),
          techStack: techArray,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.details?.map((detail: { message: string }) => detail.message).join(' ') || data.error || 'Failed to submit deliverables');
      }

      setProjectSubmissionNotice({ type: 'success', text: 'Project deliverables submitted successfully!' });
      if (data.submission) {
        setTeam((current) => current?.id === team.id ? { ...current, submission: data.submission } : current);
      }
    } catch (err: any) {
      setProjectSubmissionNotice({ type: 'error', text: err.message || 'Submission error' });
    } finally {
      setSubmittingProject(false);
    }
  };

  const handleSubmitDocumentation = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!team || !token) return;
    setStatusMsg(null);
    let parsedUrl: URL;
    try { parsedUrl = new URL(documentationUrl.trim()); }
    catch { setStatusMsg({ type: 'error', text: 'Enter a valid documentation URL beginning with https://.' }); return; }
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || documentationUrl.trim().length > 2000) {
      setStatusMsg({ type: 'error', text: 'Use a valid http or https documentation URL under 2,000 characters.' });
      return;
    }
    setSubmittingDocumentation(true);
    try {
      const response = await fetch(`${apiBase}/api/squad/submit-documentation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ teamId: team.id, documentationUrl: documentationUrl.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to submit your documentation link.');
      setStatusMsg({ type: 'success', text: 'Project documentation link submitted.' });
      if (data.documentationSubmission) {
        setTeam((current) => current?.id === team.id ? { ...current, documentationSubmission: data.documentationSubmission } : current);
      }
    } catch (error: any) {
      setStatusMsg({ type: 'error', text: error.message || 'Unable to submit your documentation link.' });
    } finally { setSubmittingDocumentation(false); }
  };

  const handleSaveEvaluation = async (input: JudgeSaveInput): Promise<JudgeSaveResult> => {
    if (!token) return { success: false, error: 'Your session has expired. Sign in again before saving.' };
    if (judgeStageOpen !== true || judgeQueueError) {
      return { success: false, error: 'Refresh the judging queue and confirm the round is open before saving.' };
    }
    const team = judgeTeams.find(t => t.id === input.teamId);
    if (!team || team.roundId !== input.roundId) return { success: false, error: 'The judging round changed. Refresh the queue before saving.' };
    setSavingScore(true);
    try {
      const res = await fetch(`${apiBase}/api/judge/evaluate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok || !data.success) return { success: false, error: data.error || 'Could not save your evaluation. Please try again.' };
      setJudgeTeams(current => current.map(row => row.id === input.teamId && row.roundId === input.roundId ? { ...row, myEvaluation: data.evaluation } : row));
      void fetchJudgeSummary(token);
      return { success: true, evaluation: data.evaluation };
    } catch {
      return { success: false, error: 'Could not connect. Your scores and comments have been kept; please retry.' };
    } finally { setSavingScore(false); }
  };

  const handleRoleChange = async (targetUserId: string, newRole: string) => {
    if (!token) throw new Error('Your session has expired.');
    const response = await fetch(`${apiBase}/api/admin/users/${targetUserId}/role`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role: newRole }),
    });
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      throw new Error(details?.error || 'Unable to change role.');
    }
    setStatusMsg({ type: 'success', text: `Role updated to ${newRole}` });
    setAdminRefresh((version) => version + 1);
  };

  const handleTokenCheckIn = async (checkinToken: string, ageDecision: 'adult' | 'minor' | 'under13' = 'adult') => {
    if (!token) throw new Error('Your session has expired.');
    const res = await fetch(`${apiBase}/api/volunteer/checkin-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ token: checkinToken, ageDecision }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const err: any = new Error(data.error || 'Unable to check in this pass.');
      if (data.participantId) err.participantId = data.participantId;
      else if (data.participant?.id) err.participantId = data.participant.id;
      throw err;
    }
    setStatusMsg({ type: 'success', text: `${data.participant.name} checked in successfully.` });
    // The scan response confirms arrival. It does not change the registered
    // builder count, and the arrival roster fetches fresh data when opened.
    return { confirmationStatus: data.participant.confirmation_status };
  };

  const canManageShowcase = Boolean(!loading && !sessionUnavailable && user?.role === 'super_admin'
    && primaryRoleRef.current === 'super_admin' && !user.isSystemToken && !user.impersonation && !user.isAdminImpersonation);
  const showProfileReminder = !user?.isSystemToken && !profileCompletionLoading && !profileComplete;
  const blurDashboardContent = showProfileReminder && activeTab !== 'profile' && activeTab !== 'eventFeedback';
  const effectiveTab = activeTab;
  const needsSquadOverview = (user?.role === 'captain' || user?.role === 'participant')
    && !['profile', 'privacy', 'eventFeedback'].includes(effectiveTab);
  const blockUnverifiedSquad = needsSquadOverview && !team && squadOverviewStatus !== 'ready';

  if (sessionUnavailable) {
    return (
      <section className="dash-card">
        <h1>Couldn’t connect to your workspace</h1>
        <p role="status">Your session is still saved. Try again when your connection is available.</p>
        <button type="button" className="btn-builder-orange" onClick={() => { if (token) void fetchMe(token); }}>Try again</button>
      </section>
    );
  }

  if (loading || !token) {
    return (
      <DashboardLoader>Opening your workspace…</DashboardLoader>
    );
  }

  return (
    <div className="dashboard-shell">
      {user?.isAdminImpersonation && user.impersonation && (
        <div className="dashboard-shell-tools">
          <div className="dashboard-impersonation-banner" role="alert">
            <div><strong>SUPER ADMIN ACCOUNT ACCESS · {user.impersonation.targetFullName || user.impersonation.teamName || user.fullName}</strong><span>{user.impersonation.mode === 'account' ? `Viewing as ${user.impersonation.targetRole || user.role}` : 'Read only squad view'} · expires {new Date(user.impersonation.expiresAt).toLocaleTimeString()} · reason: {user.impersonation.reason}</span></div>
            <button type="button" className="btn-builder-white" disabled={endingAccountAccess} onClick={() => void endSquadAccess()}>{endingAccountAccess ? 'Returning to admin…' : user.impersonation.mode === 'account' ? 'Exit account view' : 'Exit squad view'}</button>
          </div>
        </div>
      )}
      {/* Alert Notification */}
      {statusMsg && (
        <div className={`dashboard-notice dashboard-notice--${statusMsg.type}`} role={statusMsg.type === 'error' ? 'alert' : 'status'}>
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      {/* Main Container Layout */}
      <div className="dash-container">
        <DashboardResponsiveNavigation>
          <DashboardSidebar
            user={user}
            workspaceRole={workspaceRole}
            onWorkspaceChange={(role) => {
              const params = new URLSearchParams(window.location.search);
              params.set('workspace', role);
              window.location.assign(`/dashboard?${params.toString()}`);
            }}
            team={team}
            activeTab={effectiveTab}
            setActiveTab={setActiveTab}
            deliberationActive={deliberationActive}
            projectReportNavigation={['RESULTS_PUBLISHED', 'ARCHIVED'].includes(eventStatus)}
            mentorCount={mentorAssignmentCount}
            volunteerCount={volunteerSummary?.totalParticipants}
            coordinatorCapabilities={coordinatorCapabilities}
            onLogout={handleLogout}
            adminSubView={adminSubView}
            canManageShowcase={canManageShowcase}
            setAdminSubView={setAdminSubView}
            adminRegistrationCount={adminOverview?.summary?.totalSquads ?? adminRegistrations.length}
            adminUserCount={adminOverview?.totalUsers ?? adminUsers.length}
          />
        </DashboardResponsiveNavigation>

        {/* Right Main Area */}
        <main className="dash-main-area">
          <WorkspaceBoundary workspace={effectiveTab === 'admin' ? `admin:${adminSubView}` : effectiveTab}>
          <Suspense fallback={<DashboardLoader>Loading workspace…</DashboardLoader>}>
          {token && user && !blurDashboardContent && (!user.isAdminImpersonation || user.impersonation?.mode === 'account') && (
            <DashboardAnnouncements key={token} apiBase={apiBase} token={token} />
          )}

          <div className={`dashboard-content-shell${blurDashboardContent ? ' has-profile-reminder' : ''}`}>
            <div className="dashboard-page-content" aria-hidden={blurDashboardContent} inert={blurDashboardContent}>
          {needsSquadOverview && squadOverviewStatus === 'error' && (
            <section className="dash-card">
              <h2>Couldn’t load your squad</h2>
              <p role="alert">{team ? 'Showing your last loaded squad details.' : 'Your session is still saved. Check your squad before starting or joining a team.'}</p>
              <button type="button" className="btn-builder-orange" onClick={() => void fetchMyTeam(token, 'overview')}>Retry squad lookup</button>
            </section>
          )}
          {blockUnverifiedSquad && squadOverviewStatus !== 'error' && <DashboardLoader>Loading your squad…</DashboardLoader>}
          {!blockUnverifiedSquad && <>
          {effectiveTab === 'ambassador' && user?.role === 'ambassador' && <AmbassadorDashboard token={token} page="referrals" />}
          {effectiveTab === 'ambassadorMilestones' && user?.role === 'ambassador' && <AmbassadorDashboard token={token} page="milestones" />}
          {((lockedViewNotice === 'registration' && effectiveTab === 'squad' && !team)
            || (lockedViewNotice === 'payment' && effectiveTab === 'payment' && team && !['confirmed', 'checked_in'].includes(team.status))) && (
            <div className="dash-card">
              <p role="status">{lockedViewNotice === 'registration' ? 'Start or join a team to open that view.' : 'Confirm your team payment to open that view.'}</p>
              <button className="btn-builder-white" type="button" onClick={() => setLockedViewNotice(null)}>Dismiss</button>
            </div>
          )}
          {/* SIDEBAR VIEW 1: SQUAD HUB (Strictly captain & participant) */}

          {effectiveTab === 'squad' && (user?.role === 'captain' || user?.role === 'participant') && (
            <SquadHub
              user={user}
              team={team}
              token={token}
              onTeamUpdated={() => token ? fetchMyTeam(token, 'overview') : undefined}
              eventStatus={eventStatus}
              documentationStart={documentationSubmissionStartAt}
              documentationDeadline={documentationSubmissionDeadline}
              submissionStart={submissionStartAt}
              submissionDeadline={submissionDeadline}
              feedbackEnabled={projectFeedbackEnabled}
              apiBase={apiBase}
              onGoToRegister={() => setActiveTab('register')}
              onGoToTeam={() => setActiveTab('team')}
              onGoToPayment={() => setActiveTab('payment')}
              onGoToDeliverables={() => setActiveTab('deliverables')}
            />
          )}

          {effectiveTab === 'team' && (user?.role === 'captain' || user?.role === 'participant') && (
            <>
              {team && teamDetails?.status === 'error' && (
                <section className="dash-card">
                  <p role="alert">Couldn’t load the team roster.{teamDetails.snapshot ? ' Showing your last loaded roster. Editing is paused.' : ''}</p>
                  <button type="button" className="btn-builder-white" onClick={() => token && void fetchTeamDetails(token, team.id)}>Retry team roster</button>
                </section>
              )}
              {team && teamDetails?.status !== 'error' && teamDetails?.status !== 'ready' && (
                <DashboardLoader>Loading team details…</DashboardLoader>
              )}
              {(!team || teamDetails?.snapshot) && (
                <TeamWorkspace
                  key={teamDetails?.snapshot?.id ?? 'no-team'}
                  team={teamDetails?.snapshot ?? null}
                  eventStartDay={teamEventStartDay}
                  readOnly={teamDetails?.status !== 'ready'}
                  apiBase={apiBase}
                  token={token}
                  user={user}
                  troubleshootingMode={Boolean(user?.troubleshootingMode)}
                  onSaveTeamName={(teamName) => saveTeamDetails('edit_team_name', { teamName })}
                  onRefreshDetails={() => {
                    if (token && team?.id && !document.hidden && !teamDetailsRequest.current && !teamDetailsAreFresh(token, team.id)) {
                      void fetchTeamDetails(token, team.id);
                    }
                  }}
                  onTeamUpdated={(notice, refreshIdentity) => {
                    if (token) {
                      if (refreshIdentity) {
                        if (notice) setStatusMsg({ type: 'success', text: notice });
                        void fetchMe(token);
                      }
                      if (team?.id) void fetchTeamDetails(token, team.id);
                      void fetchMyTeam(token, 'overview');
                    }
                  }}
                />
              )}
            </>
          )}

          {effectiveTab === 'accommodation' && isTabAllowedForRole(user?.role, 'accommodation') && team && token && (
            <SquadAccommodation apiBase={apiBase} token={token} />
          )}

          {effectiveTab === 'profile' && (
            <ProfileWorkspace
              user={user && { ...user, role: primaryRoleRef.current ?? user.role }}
              apiBase={apiBase}
              token={token}
              coordinatorCapabilities={coordinatorCapabilities}
              onProfileUpdated={(updated) => {
                setUser((prev) => {
                  const next = prev ? { ...prev, ...updated, role: prev.role } : prev;
                  if (next && typeof window !== 'undefined') {
                    localStorage.setItem('vayuthon_user', JSON.stringify({ ...next, role: primaryRoleRef.current ?? next.role }));
                    window.dispatchEvent(new CustomEvent('vayuthon:sync-dashboard', { detail: { user: next } }));
                  }
                  return next;
                });
                if ((updated as any)?.profileComplete !== undefined) setProfileComplete(Boolean((updated as any).profileComplete));
                else fetchMe(token || '');
              }}
            />
          )}

          {effectiveTab === 'eventFeedback' && user && <EventFeedbackForm apiBase={apiBase} />}

          {effectiveTab === 'privacy' && isTabAllowedForRole(user?.role, 'privacy') && (
            <section className="dash-card privacy-page" style={{ maxWidth: '960px' }}>
              <a className="privacy-back-link" href="#profile">← Back to profile</a>
              <MyPrivacy apiBase={apiBase} token={token} />
            </section>
          )}

          {effectiveTab === 'payment' && (user?.role === 'captain' || user?.role === 'participant') && (
            <PaymentWorkspace team={team} apiBase={apiBase}
              loadFailed={paymentReadState?.authToken === token && paymentReadState?.teamId === team?.id && paymentReadState.status === 'error'}
              onRetryLoad={() => void fetchMyTeam(token, 'payment')}
              onPaymentUpdated={async () => {
              const status = token ? await fetchMyTeam(token, 'payment') : false;
              if (!status) throw new Error('Unable to refresh payment status.');
              return status;
            }} />
          )}

          {effectiveTab === 'referrals' && (user?.role === 'captain' || user?.role === 'participant') && (
            <SquadReferralsWorkspace
              team={team}
              apiBase={apiBase}
              token={token}
              onTeamUpdated={() => (token ? fetchMyTeam(token, 'overview') : undefined)}
              onGoToRegister={() => setActiveTab('register')}
              onGoToPayment={() => setActiveTab('payment')}
            />
          )}

          {effectiveTab === 'checkinPass' && (user?.role === 'captain' || user?.role === 'participant') && (
            user?.isAdminImpersonation && user.impersonation?.mode !== 'account' ? (
              <section className="dash-card" role="status">
                <div className="dashboard-eyebrow">// PERSONAL EVENT PASS</div>
                <h2 className="dash-panel-title">Pass hidden in troubleshooting view</h2>
                <p className="dash-panel-copy">Personal check-in QR codes belong to individual squad members. They aren’t shown in a super-admin troubleshooting session.</p>
                <button type="button" className="btn-builder-orange" onClick={() => { setActiveTab('squad'); window.location.hash = 'squad'; }}>Return to Squad Hub</button>
              </section>
            ) : <CheckInPass
              pass={currentCheckInPass?.pass ?? null}
              loading={!currentCheckInPass || currentCheckInPass.status === 'loading'}
              loadFailed={currentCheckInPass?.status === 'error'}
              onRetry={() => { if (token) void fetchCheckInPass(token); }}
            />
          )}

          {/* SIDEBAR VIEW 1A-NET: PRIVATE WI-FI & NETWORK LOGISTICS (Authenticated builders) */}
          {effectiveTab === 'network' && (
            <NetworkWorkspace apiBase={apiBase} token={token} tableNumber={team?.tableNumber} />
          )}

          {effectiveTab === 'project-report' && isTabAllowedForRole(user?.role, 'project-report') && token && (
            <SquadProjectReport key={team?.id} apiBase={apiBase} token={token} />
          )}

          {/* SIDEBAR VIEW 1B: PROJECT DELIVERABLES (Sprint Mode) */}
          {effectiveTab === 'deliverables' && (user?.role === 'captain' || user?.role === 'participant') && (
            team && submissionLoadStatus !== 'ready' ? (
              <section className="dash-card">
                {submissionLoadStatus === 'loading' ? (
                  <DashboardLoader>Loading project submissions…</DashboardLoader>
                ) : (
                  <>
                    <p role="alert">{submissionLoadError || 'Could not load your project submissions. Try again in a moment.'}</p>
                    <button type="button" className="btn-builder-white" onClick={() => token && void fetchMyTeam(token, 'submission')}>Try again</button>
                  </>
                )}
              </section>
            ) : <ProjectDeliverables
              user={user}
              team={team}
              eventStatus={eventStatus}
              submissionDeadline={submissionDeadline}
              submissionStartAt={submissionStartAt}
              documentationSubmissionDeadline={documentationSubmissionDeadline}
              documentationSubmissionStartAt={documentationSubmissionStartAt}
              documentationAvailable={documentationAvailable}
              documentationUrl={documentationUrl}
              setDocumentationUrl={setDocumentationUrl}
              submittingDocumentation={submittingDocumentation}
              onSubmitDocumentation={handleSubmitDocumentation}
              onGoToSquadHub={() => {
                setActiveTab('squad');
                window.location.hash = 'squad';
              }}
              onGoToRegister={() => {
                setActiveTab('register');
                window.location.hash = 'register';
              }}
              subTitle={subTitle}
              setSubTitle={setSubTitle}
              subSummary={subSummary}
              setSubSummary={setSubSummary}
              submissionArtifacts={submissionArtifacts}
              onArtifactChange={(field, value) => setSubmissionArtifacts(current => ({ ...current, [field]: value }))}
              subTechStack={subTechStack}
              setSubTechStack={setSubTechStack}
              submittingProject={submittingProject}
              projectSubmissionNotice={projectSubmissionNotice}
              onSubmitProject={handleSubmitProject}
              onSaveProjectDetails={(details) => saveTeamDetails('edit_project_details', details)}
            />
          )}

          {/* SIDEBAR VIEW 1C: LIVE PRESENTATION (Builders, Judges, Mentors, Volunteers, Onboarders, Coordinators, Admin) */}
          {effectiveTab === 'presentation' && isTabAllowedForRole(user?.role, 'presentation') && (
            <SquadPresentationView
              user={user}
              team={team}
              apiBase={apiBase}
              token={token}
            />
          )}

          {/* SIDEBAR VIEW 1D: MENTOR HELP DESK (Squads) / DISPATCH QUEUE (Mentors) */}
          {effectiveTab === 'mentorTickets' && (user?.role === 'captain' || user?.role === 'participant' || isAdminRole(user?.role)) && (
            <ParticipantHelpDeskView apiBase={apiBase} team={team} user={user} />
          )}

          {/* SIDEBAR VIEW 1E: VERIFIABLE DIGITAL CREDENTIALS & CERTIFICATES */}
          {effectiveTab === 'credentials' && (user?.role === 'captain' || user?.role === 'participant' || isAdminRole(user?.role)) && (
            <ParticipantCredentialsView key={token ?? ''} apiBase={apiBase} team={team} user={user} token={token} />
          )}

          {/* SIDEBAR VIEW 1F: SQUAD COMPLAINTS & CONCERNS */}
          {effectiveTab === 'complaints' && (user?.role === 'captain' || user?.role === 'participant' || isAdminRole(user?.role)) && (
            <SquadComplaintsView apiBase={apiBase} team={team} token={token} />
          )}

          {/* SIDEBAR VIEW 1F: MEAL & SWAG VOLUNTEER STATION */}
          {effectiveTab === 'volunteerRedeem' && isTabAllowedForRole(user?.role, 'volunteerRedeem') && (
            <VolunteerScanner onCheckInToken={handleTokenCheckIn} initialMode="meal" />
          )}

          {/* SIDEBAR VIEW 1G: GRAND FINALE DELIBERATION MATRIX */}
          {effectiveTab === 'deliberation' && isTabAllowedForRole(user?.role, 'deliberation') && (
            <JudgeDeliberationView
              user={user}
              apiBase={apiBase}
              token={token}
            />
          )}

          {/* SIDEBAR VIEW 2: REGISTER SQUAD (Strictly captain & participant) */}
          {effectiveTab === 'register' && (user?.role === 'captain' || user?.role === 'participant') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {team ? (
                <div style={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '16px',
                  padding: '36px 28px',
                  boxShadow: '4px 4px 0 #0B0F19',
                  textAlign: 'center',
                }}>
                  <div style={{
                    width: '54px',
                    height: '54px',
                    borderRadius: '50%',
                    background: '#ECFDF5',
                    border: '1.5px solid #10B981',
                    color: '#10B981',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                    fontSize: '24px',
                    fontWeight: 800,
                  }}>
                    ✓
                  </div>
                  <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', fontWeight: 800, marginBottom: '8px' }}>
                    Squad Already Registered
                  </h3>
                  <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '500px', margin: '0 auto 20px', lineHeight: 1.55 }}>
                    Your account is already attached to <strong>"{team.teamName}"</strong>. Each account can register or belong to one active squad per edition.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('squad')}
                    className="btn-builder-orange"
                    style={{ padding: '11px 24px', fontSize: '13.5px', cursor: 'pointer', border: 'none' }}
                  >
                    View Squad in Squad Hub →
                  </button>
                </div>
              ) : (
                <RegistrationForm
                  initialCaptain={{
                    name: user?.fullName,
                    email: user?.email,
                    phone: user?.phone,
                    participantStatus: user?.participantStatus || undefined,
                    college: user?.college || undefined,
                    collegeId: user?.collegeId || undefined,
                    degree: user?.degree || undefined,
                    graduationYear: user?.graduationYear != null && user.graduationYear !== '' ? Number(user.graduationYear) : undefined,
                    organization: user?.organization || undefined,
                    jobRole: user?.jobRole || undefined,
                  }}
                  isInsideDashboard={true}
                  endpoint={user?.spotRegistrationAuthorized ? '/api/squad/spot-register' : '/api/registrations'}
                  authToken={token}
                  registrationLabel={user?.spotRegistrationAuthorized ? 'ON-SITE SQUAD REGISTRATION' : 'SQUAD REGISTRATION'}
                  spotPaymentMode={user?.spotRegistrationAuthorized ? spotPaymentMode : undefined}
                  enabledGateways={enabledGateways}
                  onSuccess={(newTeamData) => {
                    if (newTeamData.status === 'confirmed') {
                      setStatusMsg({ type: 'success', text: `Squad "${newTeamData.teamName || 'Your squad'}" registered successfully!` });
                    } else {
                      setStatusMsg(null);
                    }
                    const destination = newTeamData.status === 'confirmed' ? 'squad' : 'payment';
                    const nextUrl = new URL(window.location.href);
                    if (nextUrl.searchParams.get('action') === 'register') nextUrl.searchParams.delete('action');
                    nextUrl.hash = destination;
                    window.history.replaceState(null, '', nextUrl);
                    // The account refresh also reads the saved squad. Set the
                    // destination first so the old unregistered guard cannot
                    // bounce a newly registered captain back to signup.
                    if (token) void fetchMe(token);
                    setActiveTab(destination);
                  }}
                />
              )}
            </div>
          )}

          {effectiveTab === 'reviewer' && user?.role === 'reviewer' && token && (
            <ReviewerWorkspace key={user.id} apiBase={apiBase} token={token} />
          )}

          {/* SIDEBAR VIEW 3: JUDGE OVERVIEW (Strictly judge) */}
          {effectiveTab === 'judge' && user?.role === 'judge' && (
            <>
              <StaffOverview
                eyebrow="TABLE-TO-TABLE EVALUATION"
                title="Table evaluation overview"
                description={judgeOverviewStage === false ? 'Table-by-table scoring unlocks when organizers open the evaluation stage. Your assigned squad tables will appear here automatically.' : 'Walk directly from table to table across the venue to review prototypes and inspect code. Open your roving table queue when ready.'}
                countLabel="ASSIGNED TABLES"
                count={judgeAssignmentCount}
                availability={judgeOverviewStage === false ? 'closed' : judgeOverviewStage === true ? 'open' : 'ready'}
                actionLabel="Start Table Evaluations →"
                onOpenQueue={() => {
                  setActiveTab('judgeQueue');
                  window.location.hash = 'judgeQueue';
                }}
              />
              {judgeOverviewError && (
                <div className="dash-card">
                  <p role="alert">Couldn’t load judging status or the assigned table count.</p>
                  <button type="button" className="btn-builder-white" onClick={() => token && void fetchJudgeSummary(token)}>Retry judging overview</button>
                </div>
              )}
            </>
          )}

          {effectiveTab === 'judge' && user?.role === 'judge' && token && (
            <JudgeProjectReports apiBase={apiBase} token={token} />
          )}

          {/* SIDEBAR VIEW 3B: JUDGE EVALUATION QUEUE */}
          {effectiveTab === 'judgeQueue' && isTabAllowedForRole(user?.role, 'judgeQueue') && (
            <JudgeSuite
              judgeTeams={judgeTeams}
              stageOpen={judgeStageOpen}
              roundKind={judgeRoundKind}
              queueError={judgeQueueError}
              evaluatingTeamId={evaluatingTeamId}
              setEvaluatingTeamId={setEvaluatingTeamId}
              drafts={judgeDrafts}
              setDrafts={setJudgeDrafts}
              onRefresh={async () => token ? await fetchJudgeTeams(token) : false}
              savingScore={savingScore}
              onSaveEvaluation={handleSaveEvaluation}
            />
          )}

          {/* SIDEBAR VIEW 4: MENTOR OVERVIEW */}
          {effectiveTab === 'mentor' && isTabAllowedForRole(user?.role, 'mentor') && (
            <>
              <StaffOverview
                eyebrow="// MENTORSHIP"
                title="Mentor overview"
                description="Your squad information is intentionally kept out of this overview. Open the assigned squads page only when you need to prepare for a mentoring session."
                countLabel="ASSIGNED SQUADS"
                count={mentorAssignmentCount}
                actionLabel="View assigned squads"
                onOpenQueue={() => {
                  setActiveTab('mentorTeams');
                  window.location.hash = 'mentorTeams';
                }}
              />
              {mentorSummaryError && (
                <div className="dash-card">
                  <p role="alert">Couldn’t load the assigned squad count.</p>
                  <button type="button" className="btn-builder-white" onClick={() => token && void fetchMentorSummary(token)}>Retry squad count</button>
                </div>
              )}
            </>
          )}

          {/* SIDEBAR VIEW 4B: MENTOR ASSIGNMENTS */}
          {((effectiveTab === 'mentorTeams' && isTabAllowedForRole(user?.role, 'mentorTeams')) ||
            (effectiveTab === 'mentorTickets' && user?.role === 'mentor')) && (
            effectiveTab === 'mentorTeams' && mentorTeamsState !== 'ready' ? (
              mentorTeamsState === 'error' ? <section className="dash-card">
                <p role="alert">Couldn’t load your assigned squads.</p>
                <button type="button" className="btn-builder-white" onClick={() => token && void fetchMentorTeams(token)}>Retry assigned squads</button>
                {user?.role === 'mentor' && <a className="btn-builder-white" href="#mentorTickets">Open help requests</a>}
              </section> : <DashboardLoader>Loading assigned squads…</DashboardLoader>
            ) :
            <MentorDesk
              canUsePrivateNotes={user?.role === 'mentor'}
              teams={mentorTeams}
              userId={user?.id}
              activeView={effectiveTab === 'mentorTickets' ? 'tickets' : 'roster'}
              onViewChange={user?.role === 'mentor' ? (view) => {
                const tab = view === 'tickets' ? 'mentorTickets' : 'mentorTeams';
                setActiveTab(tab);
                window.location.hash = tab;
              } : undefined}
            />
          )}

          {/* SIDEBAR VIEW 5: VOLUNTEER OVERVIEW */}
          {effectiveTab === 'volunteer' && isTabAllowedForRole(user?.role, 'volunteer') && (
            <>
              <StaffOverview
                eyebrow="// VOLUNTEER OPERATIONS"
                title="Arrival desk overview"
                description="The overview stays lightweight. Open the QR scanner to welcome a builder, or open the arrival roster only when you need to review attendance."
                countLabel="REGISTERED BUILDERS"
                count={volunteerSummary?.totalParticipants}
                availability="ready"
                actionLabel="Open QR scanner"
                onOpenQueue={() => {
                  setActiveTab('volunteerScan');
                  window.location.hash = 'volunteerScan';
                }}
              />
              {volunteerSummaryError && (
                <div className="dash-card">
                  <p role="alert">Couldn’t load the builder count.</p>
                  <button type="button" className="btn-builder-white" onClick={() => token && void fetchVolunteerSummary(token)}>Retry builder count</button>
                </div>
              )}
            </>
          )}

          {effectiveTab === 'eventBadges' && isTabAllowedForRole(user?.role, 'eventBadges') && (
            <div className="badge-workspace"><EventBadgeDesk apiBase={apiBase} token={token} role={user?.role} /></div>
          )}

          {effectiveTab === 'volunteerScan' && isTabAllowedForRole(user?.role, 'volunteerScan') && <VolunteerScanner onCheckInToken={handleTokenCheckIn} />}

          {effectiveTab === 'volunteerVisitors' && isTabAllowedForRole(user?.role, 'volunteerVisitors') && <VisitorVerificationDesk apiBase={apiBase} token={token} />}

          {effectiveTab === 'volunteerRoster' && isTabAllowedForRole(user?.role, 'volunteerRoster') && (
            volunteerRosterState === 'ready' ? <VolunteerOps participants={volunteerParticipants} /> :
            volunteerRosterState === 'error' ? <section className="dash-card">
              <p role="alert">Couldn’t load the arrival roster.</p>
              <button type="button" className="btn-builder-white" onClick={() => token && void fetchVolunteerRoster(token)}>Retry arrival roster</button>
            </section> : <DashboardLoader>Loading the arrival roster…</DashboardLoader>
          )}

          {effectiveTab === 'onboarder' && isTabAllowedForRole(user?.role, 'onboarder') && (
            <OnboarderDesk apiBase={apiBase} token={token} />
          )}
          {effectiveTab === 'helpdeskRegistration' && user?.role === 'helpdesk' && (
            <AdminDirectSquadPanel apiBase={apiBase} token={token || ''} inline />
          )}
          {effectiveTab === 'helpdeskLeads' && (user?.role === 'helpdesk' || isAdminRole(user?.role)) && <HelpdeskLeads apiBase={apiBase} token={token} />}
          {effectiveTab === 'onboarderOverview' && isTabAllowedForRole(user?.role, 'onboarderOverview') && <OnboarderOverview apiBase={apiBase} token={token} />}
          {effectiveTab === 'onboarderPayments' && isTabAllowedForRole(user?.role, 'onboarderPayments') && <OnboarderPaymentDesk apiBase={apiBase} token={token} />}
          {effectiveTab === 'onboarderVisitors' && isTabAllowedForRole(user?.role, 'onboarderVisitors') && <VisitorDesk apiBase={apiBase} token={token} />}
          {effectiveTab === 'onboarderVisitorList' && isTabAllowedForRole(user?.role, 'onboarderVisitorList') && <OnboarderVisitorList apiBase={apiBase} token={token} />}
          {effectiveTab === 'onboarderCollections' && isTabAllowedForRole(user?.role, 'onboarderCollections') && <OnboarderVisitorCollections apiBase={apiBase} token={token} />}
          {effectiveTab === 'helpdesk' && isTabAllowedForRole(user?.role, 'helpdesk') && <HelpdeskWorkspace apiBase={apiBase} token={token} />}

          {effectiveTab === 'coordinator' && isTabAllowedForRole(user?.role, 'coordinator') && <CoordinatorDesk apiBase={apiBase} token={token} view="overview" />}
          {effectiveTab === 'coordinatorTasks' && isTabAllowedForRole(user?.role, 'coordinatorTasks') && <CoordinatorDesk apiBase={apiBase} token={token} view="tasks" />}
          {effectiveTab === 'coordinatorIncidents' && isTabAllowedForRole(user?.role, 'coordinatorIncidents') && <CoordinatorDesk apiBase={apiBase} token={token} view="incidents" />}
          {effectiveTab === 'coordinatorContent' && isTabAllowedForRole(user?.role, 'coordinatorContent') && <CoordinatorContentDesk apiBase={apiBase} token={token} />}

          {/* SIDEBAR VIEW 6: ADMIN PANEL & OPERATIONS CONSOLE (Admin & Super Admin) */}
          {effectiveTab === 'admin' && isAdminRole(user?.role) && (
            <AdminPanel
              adminUsers={adminSubView === 'dashboard' ? adminOverview?.users ?? [] : adminUsers}
              adminRegistrations={adminSubView === 'dashboard' ? adminOverview?.teams ?? [] : adminRegistrations}
              eventStartDay={adminEventStartDay}
              registrationSummary={adminSubView === 'dashboard' ? adminOverview?.summary : undefined}
              requestCounts={adminSubView === 'dashboard' ? adminOverview?.requestCounts : undefined}
              totalUserCount={adminOverview?.totalUsers}
              dataStatus={dashboardPresentation?.mode !== 'showcase' && !showCoordinatorWorkstreams && (adminSubView === 'dashboard' || adminSubView === 'squads' || adminSubView === 'seating' || (adminSubView === 'users' && user?.role === 'super_admin'))
                ? adminRequest?.scope === adminReadScope && adminRequest.view === adminSubView ? adminRequest.status : 'loading'
                : 'ready'}
              userRole={user?.role}
              canManageShowcase={canManageShowcase}
              presentationTab={presentationTab}
              presentationState={presentationState}
              dashboardPresentation={dashboardPresentation}
              onOpenLiveDashboard={showcaseIdentity ? () => setLiveDashboardScope(showcaseIdentity) : undefined}
              onRestorePresentation={liveOverride && authorizedPresentation === 'presentation' ? () => setLiveDashboardScope(null) : undefined}
              onRoleChange={handleRoleChange}
              onTableSaved={(teamId, tableNumber) => setAdminRegistrations((teams) =>
                teams.map((team) => team.id === teamId ? { ...team, tableNumber } : team)
              )}
              refreshVersion={adminRefresh}
              onRefresh={() => setAdminRefresh((version) => version + 1)}
              token={token}
              activeSubView={adminSubView}
              adminHash={adminHash}
              showCoordinatorWorkstreams={showCoordinatorWorkstreams}
              setActiveSubView={setAdminSubView}
              onLoginAsAccount={startAccountAccess}
            />
          )}

          {/* ACCESS RESTRICTED GUARD */}
          {user && !isTabAllowedForRole(user.role, activeTab) && (
            <div style={{
              background: '#FFFFFF',
              border: '2px solid #EF4444',
              borderRadius: '16px',
              padding: '40px 24px',
              textAlign: 'center',
              boxShadow: '4px 4px 0 #0B0F19',
              marginTop: '10px',
            }}>
              <div style={{
                width: '54px',
                height: '54px',
                borderRadius: '50%',
                background: '#FEF2F2',
                border: '1.5px solid #EF4444',
                color: '#EF4444',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
                fontSize: '22px',
                fontWeight: 800,
              }}>
                ✕
              </div>
              <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#991B1B', marginBottom: '8px' }}>
                Access Restricted
              </h3>
              <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '440px', margin: '0 auto 20px', lineHeight: 1.55 }}>
                Your account role (<strong>{user.role}</strong>) does not have authorization to view this desk or portal section.
              </p>
              <button
                type="button"
                onClick={() => {
                  const fallbackTab = getDefaultTabForRole(user.role);
                  setActiveTab(fallbackTab);
                  window.location.hash = fallbackTab;
                }}
                className="btn-builder-orange"
                style={{ padding: '10px 24px', fontSize: '13.5px', cursor: 'pointer', border: 'none' }}
              >
                Go to My Assigned Desk →
              </button>
            </div>
          )}
          </>}
            </div>
            {blurDashboardContent && (
              <div className="profile-access-overlay" role="status">
                <div className="profile-access-prompt">
                  <span aria-hidden="true">◎</span>
                  <strong>Complete your profile to view this page</strong>
                  <p>You can switch between dashboard pages. Finish the required profile details to reveal their content.</p>
                  <button type="button" className="btn-builder-orange" onClick={() => { setActiveTab('profile'); window.location.hash = 'profile'; }}>
                    Complete Profile
                  </button>
                </div>
              </div>
            )}
          </div>
          </Suspense>
          </WorkspaceBoundary>
        </main>
      </div>
    </div>
  );
}
