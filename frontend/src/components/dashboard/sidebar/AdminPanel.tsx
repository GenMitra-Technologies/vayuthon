import type { ShowcaseDashboardSnapshot } from '../../../../../shared/showcase-registration';
import { showcaseOriginalData } from './admin/showcase-original-data';
import type { DashboardPresentationTab } from '../use-showcase-dashboard';
import DashboardLoader from '../DashboardLoader';
import { AdminAccommodation } from './AccommodationWorkspace';
import { ShowcaseManagement, ShowcaseDirectory } from './admin/ShowcaseManagement';
import AdminOverview, { AdminRegistrationStats } from './admin/AdminOverview';
import type { SquadRegistration } from './admin/admin-roster-types';
import { resolveApiBase } from '../../../utils/api-base';
import { useState, useRef, useEffect, lazy } from 'react';
import { createPortal } from 'react-dom';
import type { AdminSubView, AuthUser, AdminRegistrationSummary, AdminOverviewRequestCounts } from '../types';

const AdminAccounts = lazy(() => import('./admin/AdminAccounts'));
const AdminConductPanel = lazy(() => import('./admin/AdminConductPanel'));
const AdminJudgeAssignments = lazy(() => import('./admin/AdminJudgeAssignments'));
const AdminJuryWorkflow = lazy(() => import('./admin/AdminJuryWorkflow'));
const AdminRegistrationFollowUp = lazy(() => import('./admin/AdminRegistrationFollowUp'));
const AdminRequestWindow = lazy(() => import('./admin/AdminRequestWindow'));
const AdminEmailProvider = lazy(() => import('./admin/AdminEmailProvider'));
const AdminConfigPanel = lazy(() => import('./admin/AdminConfigPanel'));
const AdminPaymentsPanel = lazy(() => import('./admin/AdminPaymentsPanel'));
const AdminCouponsPanel = lazy(() => import('./admin/AdminCouponsPanel'));
const AdminRegistrationPlanUpgrades = lazy(() => import('./admin/AdminRegistrationPlanUpgrades'));
const AdminCoordinatorWorkstreams = lazy(() => import('./admin/AdminCoordinatorWorkstreams'));
const AdminCoordinatorOperationsPanel = lazy(() => import('./admin/AdminCoordinatorOperationsPanel'));
const AdminSchedulePanel = lazy(() => import('./admin/AdminSchedulePanel'));
const AdminPrizesPanel = lazy(() => import('./admin/AdminPrizesPanel'));
const AdminSponsorsPanel = lazy(() => import('./admin/AdminSponsorsPanel'));
const AdminRulesPanel = lazy(() => import('./admin/AdminRulesPanel'));
const AdminAnnouncementsWorkspace = lazy(() => import('./admin/AdminAnnouncementsWorkspace'));
const AdminVisitorPanel = lazy(() => import('./admin/AdminVisitorPanel'));
const AdminBadgesPanel = lazy(() => import('./admin/AdminBadgesPanel'));
const AdminCertificatesPanel = lazy(() => import('./admin/AdminCertificatesPanel'));
const AdminPresentationPanel = lazy(() => import('./admin/AdminPresentationPanel'));
const AdminRedemptionsPanel = lazy(() => import('./admin/AdminRedemptionsPanel'));
const AdminLeaderboardPanel = lazy(() => import('./admin/AdminLeaderboardPanel'));
const AdminProjectFeedback = lazy(() => import('./admin/AdminProjectFeedback'));
const AdminFeedbackPanel = lazy(() => import('./admin/AdminFeedbackPanel'));
const AdminReferralsPanel = lazy(() => import('./admin/AdminReferralsPanel'));
const AdminIncidentQueue = lazy(() => import('./admin/AdminIncidentQueue'));
const AdminComplaintsPanel = lazy(() => import('./admin/AdminComplaintsPanel'));
const AdminAttributionPanel = lazy(() => import('./admin/AdminAttributionPanel'));
const AdminSubmissionReviewPanel = lazy(() => import('./admin/AdminSubmissionReviewPanel'));
const AdminSquadRoster = lazy(() => import('./admin/AdminSquadRoster'));
const AdminDirectSquadPanel = lazy(() => import('./admin/AdminDirectSquadPanel'));
const CrmManagerReport = lazy(() => import('./admin/CrmManagerReport'));
const HelpdeskLeads = lazy(() => import('./HelpdeskLeads'));

function SquadActionIcon({ name }: { name: 'register' | 'followup' | 'capacity' | 'settings' | 'refresh' | 'export' | 'talent' }) {
  const paths = {
    register: <><path d="M15 20v-1.5a4.5 4.5 0 0 0-4.5-4.5h-3A4.5 4.5 0 0 0 3 18.5V20"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6m-3-3h6"/></>,
    followup: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 3.5h8M8 9h8m-8 4h5m-5 4h3"/></>,
    capacity: <><path d="M4 19V5m0 14h16"/><path d="m7 15 4-4 3 2 5-6"/><circle cx="19" cy="7" r="1"/></>,
    settings: <><path d="m14 6 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M13 20h7"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.4-3"/></>,
    export: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 16v4h14v-4"/></>,
    talent: <><circle cx="9" cy="8" r="4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0m2-9 2 2 3-4"/></>,
  };
  return <span className="admin-squad-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg></span>;
}

interface AdminPanelProps {
  adminUsers: any[];
  adminRegistrations?: SquadRegistration[];
  eventStartDay?: string | null;
  registrationSummary?: AdminRegistrationSummary;
  requestCounts?: AdminOverviewRequestCounts;
  totalUserCount?: number;
  dataStatus: 'loading' | 'ready' | 'error';
  userRole?: AuthUser['role'];
  canManageShowcase?: boolean;
  presentationTab: DashboardPresentationTab | null;
  presentationState: 'checking' | 'presentation' | 'live';
  dashboardPresentation: ShowcaseDashboardSnapshot | null;
  onOpenLiveDashboard?: () => void;
  onRestorePresentation?: () => void;
  onRoleChange: (userId: string, newRole: string) => Promise<void>;
  onRefresh?: () => void;
  refreshVersion?: number;
  onTableSaved: (teamId: string, tableNumber: string | null) => void;
  token?: string | null;
  activeSubView: AdminSubView;
  adminHash: string;
  showCoordinatorWorkstreams: boolean;
  setActiveSubView: (v: AdminSubView) => void;
  onLoginAsAccount?: (account: any) => void;
}

export default function AdminPanel({
  adminUsers,
  adminRegistrations = [],
  eventStartDay,
  registrationSummary,
  requestCounts,
  totalUserCount = adminUsers.length,
  dataStatus,
  userRole,
  canManageShowcase = false,
  presentationTab,
  presentationState,
  dashboardPresentation,
  onOpenLiveDashboard,
  onRestorePresentation,
  onRoleChange,
  onRefresh,
  refreshVersion = 0,
  onTableSaved,
  token,
  activeSubView,
  adminHash,
  showCoordinatorWorkstreams,
  setActiveSubView,
  onLoginAsAccount,
}: AdminPanelProps) {
  const isSuperAdmin = userRole === 'super_admin';
  const [exporting, setExporting] = useState(false);
  const [exportingTalent, setExportingTalent] = useState(false);
  const [squadActionsOpen, setSquadActionsOpen] = useState(false);
  const squadActionsTrigger = useRef<HTMLButtonElement>(null);
  const squadActionsMenu = useRef<HTMLDivElement>(null);
  const squadActionsPosition = useRef({ top: 0, right: 16 });
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const accountView = activeSubView === 'users' && !showCoordinatorWorkstreams;
  const rosterView = activeSubView === 'squads' || activeSubView === 'seating' ? activeSubView : null;
  const [adminPath, adminQuery] = adminHash.split('?');
  const selectedTab = adminPath === `#admin/${activeSubView}` ? new URLSearchParams(adminQuery).get('tab') : null;

  const closeSquadActionsAndReturnFocus = () => {
    squadActionsTrigger.current?.focus({ preventScroll: true });
    setSquadActionsOpen(false);
  };

  useEffect(() => {
    if (!squadActionsOpen) return;
    const positionMenu = () => {
      const rect = squadActionsTrigger.current?.getBoundingClientRect();
      if (!rect) return;
      const menuHeight = squadActionsMenu.current?.getBoundingClientRect().height || 394;
      const belowTop = rect.bottom + 8;
      squadActionsPosition.current = {
        top: belowTop + menuHeight <= window.innerHeight - 12 ? belowTop : Math.max(12, rect.top - menuHeight - 8),
        right: window.innerWidth <= 520 ? 12 : Math.max(12, window.innerWidth - rect.right),
      };
      if (squadActionsMenu.current) {
        squadActionsMenu.current.style.top = `${squadActionsPosition.current.top}px`;
        squadActionsMenu.current.style.right = `${squadActionsPosition.current.right}px`;
      }
    };
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !squadActionsTrigger.current?.contains(target) && !squadActionsMenu.current?.contains(target)) {
        setSquadActionsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSquadActionsOpen(false);
        squadActionsTrigger.current?.focus();
      }
    };
    positionMenu();
    const actions = squadActionsMenu.current;
    (actions?.querySelector<HTMLElement>('button:not(:disabled), a[href]') ?? actions)?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [squadActionsOpen]);
  const showIncidentQueue = selectedTab === 'incidents';
  const showCoordinatorActions = selectedTab === 'actions';
  const linkedSquadId = adminPath === `#admin/${activeSubView}`
    ? new URLSearchParams(adminQuery).get('squad')
    : null;
  const apiBase = resolveApiBase();

  const handleExportCsv = async () => {
    const t = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);
    if (!t) return;
    setExporting(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/export/csv`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vayuthon_participants.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert('Failed to export CSV: ' + e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportSponsorTalentCsv = async () => {
    const t = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);
    if (!t) return;
    setExportingTalent(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/export/sponsor-talent/csv`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (!res.ok) throw new Error('Talent export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vayuthon_2026_talent_directory.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert('Failed to export Talent Directory: ' + e.message);
    } finally {
      setExportingTalent(false);
    }
  };

  const handleRefreshAll = () => {
    if (onRefresh) {
      onRefresh();
    }
  };

  const subViewHeaders: Record<AdminSubView, { tag: string; title: string; subtitle: string; showExport?: boolean }> = {
    dashboard: {
      tag: 'ADMIN OVERVIEW',
      title: 'Overview',
      subtitle: 'See real-time stats, team registrations, and overall hackathon progress.',
      showExport: true,
    },
    squads: {
      tag: 'TEAM REGISTRATIONS',
      title: 'Squads',
      subtitle: 'View registered teams, team members, payment status, and project submissions.',
      showExport: true,
    },
    registrationFollowUp: {
      tag: 'REGISTRATION',
      title: 'Registration Follow-up',
      subtitle: 'Review unpaid squads, waitlist totals, and checkout feedback. Send reminders to eligible squads.',
    },
    leads: {
      tag: 'REGISTRATION · CRM',
      title: 'CRM Leads',
      subtitle: 'Track participant and captain outreach, lead stages, notes, and follow-up dates.',
    },
    seating: {
      tag: 'EVENT OPERATIONS',
      title: 'Seating',
      subtitle: 'Find squads and manage their table assignments.',
    },
    submissions: {
      tag: 'PRIVATE · ADMIN ONLY',
      title: 'Project Submission Review',
      subtitle: 'Manage both timed phases: documentation URLs first, then project repository and demo links.',
      showExport: false,
    },
    emailDelivery: {
      tag: 'COMMUNICATIONS',
      title: 'Email Delivery',
      subtitle: 'Manage the provider that sends application notifications.',
    },
    projectFeedback: {
      tag: 'COMMUNICATIONS',
      title: 'Project Feedback',
      subtitle: 'Control when the public can send feedback to squads.',
    },
    feedback: { tag: 'EVENT FEEDBACK', title: 'Feedback Inbox', subtitle: 'Review event experiences, website issues, and suggestions.' },
    colleges: {
      tag: 'REGISTRATION',
      title: 'Colleges',
      subtitle: 'Manage the college directory, partner pipeline, incoming requests, and participant affiliations.',
    },
    leaderboard: {
      tag: 'CAMPUS CLASH LEADERBOARD',
      title: 'College Rankings',
      subtitle: 'Review internal standings, manage college awards and scoring, and inspect the audit log.',
      showExport: false,
    },
    users: {
      tag: 'USER ACCOUNTS',
      title: 'Accounts & Access',
      subtitle: isSuperAdmin ? 'Manage accounts and roles, or open an individual account to troubleshoot its normal dashboard.' : 'Grant or revoke Volunteer and Helpdesk access by account email.',
      showExport: false,
    },
    visitors: {
      tag: 'VISITOR CHECK-IN',
      title: 'Visitor List',
      subtitle: 'See all guests and visitors registered at the onboarding desk.',
      showExport: false,
    },
    collections: {
      tag: 'VISITOR PAYMENTS',
      title: 'Visitor Collections',
      subtitle: 'Track entry fees collected via cash or UPI from event visitors.',
      showExport: false,
    },
    showcaseManagement: { tag: 'ADVANCED SETTINGS', title: 'Showcase Management', subtitle: 'Manage synthetic registration records in a separate workspace.' },
    showcasePresentation: { tag: 'PRESENTATION DIRECTORY', title: 'Squads', subtitle: 'Browse a read-only presentation. Official event data is managed separately.' },
    config: {
      tag: 'EVENT SETTINGS',
      title: 'Event Settings',
      subtitle: 'Manage registration controls, event dates, venue details, and the live broadcast.',
      showExport: false,
    },
    payments: {
      tag: 'PAYMENT SETTINGS',
      title: 'Payment Methods',
      subtitle: 'Enable or disable cash, UPI, or online payment options for teams and guests.',
      showExport: false,
    },
    coupons: { tag: 'FINANCE', title: 'Coupons', subtitle: 'Manage registration discounts.' },
    upgrades: { tag: 'FINANCE', title: 'Plan Upgrades', subtitle: 'Review and manage registration plan changes.' },
    coordinatorOps: {
      tag: 'EVENT COORDINATION',
      title: 'Coordinator Tasks',
      subtitle: 'Create and assign tasks and track coordinator work.',
      showExport: false,
    },
    complaints: {
      tag: 'CONTROL DESK',
      title: 'Complaints & Incidents',
      subtitle: 'Triage squad complaints and track incidents reported by coordinators.',
      showExport: false,
    },
    schedule: {
      tag: 'EVENT SCHEDULE',
      title: 'Schedule & Milestones',
      subtitle: 'Set up hackathon checkpoints, mentoring hours, meal times, and final judging.',
      showExport: false,
    },
    prizes: {
      tag: 'PRIZES & AWARDS',
      title: 'Prizes & Awards',
      subtitle: 'Configure track bounties, cash prizes, and awards for winning teams.',
      showExport: false,
    },
    sponsors: {
      tag: 'PARTNERS & SPONSORS',
      title: 'Sponsors & Partners',
      subtitle: 'Manage partner logos, sponsorship tiers, and website links.',
      showExport: false,
    },
    rules: {
      tag: 'GUIDELINES',
      title: 'Rules & Code of Conduct',
      subtitle: 'Review and update competition rules, safety instructions, and event guidelines.',
      showExport: false,
    },
    announcements: {
      tag: 'LIVE BROADCASTS',
      title: 'Announcements & Live Updates',
      subtitle: 'Send private broadcasts to selected recipients or publish event-wide announcements.',
      showExport: false,
    },
    presentation: {
      tag: 'STAGE PRESENTATIONS',
      title: 'Stage Presentations',
      subtitle: 'Manage presentation queues, live audience votes, and final presentation tracks.',
      showExport: false,
    },
    conduct: { tag: 'CONFIDENTIAL · ORGANISER ONLY', title: 'Fair Play Assessments', subtitle: 'Record team conduct and individual recognition scores, then review internal suggestions. These records are separate from technical project judging.', showExport: false },
    deliberation: {
      tag: 'FINAL JUDGING & RESULTS',
      title: 'Final Judging & Results',
      subtitle: 'Manage jury rounds and deliberation, lock the official podium, and publish the verified winners.',
      showExport: false,
    },
    accommodation: {
      tag: 'EVENT OPERATIONS',
      title: 'Accommodation',
      subtitle: 'Review outstation accommodation requests from paid squads.',
    },
    redemptions: {
      tag: 'FOOD & SWAG DESK',
      title: 'Food & Swag Setup',
      subtitle: 'Configure meal and swag redemptions and check station totals.',
      showExport: false,
    },
    badges: {
      tag: 'EVENT OPERATIONS',
      title: 'Event Badges',
      subtitle: 'Design, print, scan, and assign event badges.',
      showExport: false,
    },
    credentials: {
      tag: 'CERTIFICATES & BADGES',
      title: 'Certificates',
      subtitle: 'Preview and issue independent event certificates and configure custom certificate types.',
      showExport: false,
    },
    referrals: {
      tag: 'OUTREACH & AMBASSADORS',
      title: 'Referrals & Ambassadors',
      subtitle: 'Manage student ambassadors, approve creator applications, and audit paid referral counts.',
      showExport: false,
    },
    attribution: {
      tag: 'TRAFFIC & CONVERSIONS',
      title: 'Traffic & Registration Sources',
      subtitle: 'Analyze where registrations and website viewers are coming from across digital channels.',
      showExport: false,
    },
  };

  const currentHeader = subViewHeaders[activeSubView] || subViewHeaders.dashboard;
  if (presentationTab && token && presentationState === 'checking') {
    return <DashboardLoader>Loading dashboard…</DashboardLoader>;
  }
  if (presentationTab && token && presentationState === 'presentation' && !dashboardPresentation) {
    return <div className="admin-panel-content">
      <ShowcaseDirectory key={presentationTab} apiBase={apiBase} token={token}
        dashboardTab={presentationTab} dashboardTitle={currentHeader.title} onOpenLiveDashboard={onOpenLiveDashboard} />
    </div>;
  }

  const demo = dashboardPresentation?.mode === 'combined' || dashboardPresentation?.mode === 'showcase'
    ? showcaseOriginalData(dashboardPresentation, adminRegistrations, registrationSummary) : null;
  const displayedSquads = demo?.rows ?? adminRegistrations;
  const displayedSummary = demo?.summary ?? registrationSummary;
  const showcaseOnly = dashboardPresentation?.mode === 'showcase';
  const recordsStatus = dataStatus !== 'ready' ? (
      <section className="dash-card">
        {dataStatus === 'error' ? (
          <>
            <p role="alert">Couldn’t load admin records.</p>
            <button type="button" className="btn-builder-orange" onClick={onRefresh}>Try again</button>
          </>
        ) : <DashboardLoader>Loading admin records…</DashboardLoader>}
      </section>
  ) : null;

  if (recordsStatus && !rosterView && !accountView) return recordsStatus;

  return (
    <>
      {recordsStatus}
    <div className={activeSubView === 'submissions' ? 'admin-panel-content admin-panel-content--submissions' : 'admin-panel-content'} hidden={Boolean(recordsStatus)} style={{ display: recordsStatus ? 'none' : 'flex', flexDirection: 'column', gap: '16px' }}>
      {!['visitors', 'collections', 'showcaseManagement', 'showcasePresentation'].includes(activeSubView) && <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '12px',
        padding: '16px 20px',
        boxShadow: '3px 3px 0 #0B0F19',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
      }}>
        <div>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#DC2626', fontWeight: 800 }}>
            {currentHeader.tag}
          </span>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, margin: '2px 0 0', color: '#0B0F19' }}>
            {currentHeader.title}
          </h2>
          <p style={{ color: '#64748B', fontSize: '12px', margin: '2px 0 0' }}>
            {currentHeader.subtitle}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {demo && <>
            <small role="status">Demo · includes simulated data</small>
            {onOpenLiveDashboard && <button type="button" className="btn-builder-white" onClick={onOpenLiveDashboard}>Switch to live data</button>}
          </>}
          {onRestorePresentation && <button type="button" className="btn-builder-white" onClick={onRestorePresentation}>Return to demo</button>}
          {activeSubView === 'squads' && !demo && (
            <div className="admin-squad-actions-dropdown">
              <button ref={squadActionsTrigger} type="button" className="admin-squad-actions-trigger"
                aria-label="Squad actions" aria-expanded={squadActionsOpen}
                aria-controls="admin-squad-actions-menu" onClick={() => setSquadActionsOpen(open => {
                  if (!open) {
                    const rect = squadActionsTrigger.current?.getBoundingClientRect();
                    if (rect) {
                      const belowTop = rect.bottom + 8;
                      const menuHeight = squadActionsMenu.current?.getBoundingClientRect().height || 394;
                      squadActionsPosition.current = {
                        top: belowTop + menuHeight <= window.innerHeight - 12 ? belowTop : Math.max(12, rect.top - menuHeight - 8),
                        right: window.innerWidth <= 520 ? 12 : Math.max(12, window.innerWidth - rect.right),
                      };
                    }
                  }
                  return !open;
                })}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
                <span>Actions</span>
              </button>
              {typeof document !== 'undefined' && createPortal(<div ref={squadActionsMenu} id="admin-squad-actions-menu" className="admin-squad-actions-menu" role="group" aria-label="Registration controls" tabIndex={-1} hidden={!squadActionsOpen}
                onBlur={event => {
                  const next = event.relatedTarget;
                  if (next instanceof Node && next !== squadActionsTrigger.current && !event.currentTarget.contains(next)) setSquadActionsOpen(false);
                }}
                style={{ top: squadActionsPosition.current.top, right: squadActionsPosition.current.right }}>
                <AdminDirectSquadPanel apiBase={apiBase} token={token || ''} onCreated={onRefresh}
                  triggerClassName="admin-squad-action-item" triggerIcon={<SquadActionIcon name="register" />} onTrigger={closeSquadActionsAndReturnFocus} />
                <a className="admin-squad-action-item" href="#admin/registrationFollowUp" onClick={() => setSquadActionsOpen(false)}><SquadActionIcon name="followup" /><span>Registration follow-up</span></a>
                <a className="admin-squad-action-item" href="#admin/config?tab=capacity" onClick={() => setSquadActionsOpen(false)}><SquadActionIcon name="capacity" /><span>Registration capacity</span></a>
                {token && <AdminRequestWindow apiBase={apiBase} token={token} kind="teamEdits"
                  triggerClassName="admin-squad-action-item" triggerIcon={<SquadActionIcon name="settings" />} onTrigger={closeSquadActionsAndReturnFocus} />}
                <button type="button" className="admin-squad-action-item" onClick={() => { closeSquadActionsAndReturnFocus(); handleRefreshAll(); }}><SquadActionIcon name="refresh" /><span>Refresh</span></button>
                <button type="button" className="admin-squad-action-item" disabled={exporting}
                  onClick={() => { closeSquadActionsAndReturnFocus(); void handleExportCsv(); }}><SquadActionIcon name="export" /><span>{exporting ? 'Exporting CSV…' : 'Export CSV'}</span></button>
                <button type="button" className="admin-squad-action-item" disabled={exportingTalent}
                  onClick={() => { closeSquadActionsAndReturnFocus(); void handleExportSponsorTalentCsv(); }}><SquadActionIcon name="talent" /><span>{exportingTalent ? 'Exporting talent CSV…' : 'Talent CSV'}</span></button>
              </div>, document.body)}
            </div>
          )}
          {activeSubView === 'config' && selectedTab === 'capacity' && <a className="btn-builder-white" href="#admin/registrationFollowUp">Registration follow-up</a>}
          {activeSubView === 'registrationFollowUp' && <>
            <a className="btn-builder-white" href="#admin/config?tab=capacity">Registration capacity</a>
            <button className="btn-builder-white" type="button" onClick={handleRefreshAll}>Refresh</button>
          </>}
          {activeSubView === 'deliberation' && (
            selectedTab === 'assignments'
              ? <a className="btn-builder-white" href="#admin/deliberation">Jury workflow</a>
              : <a className="btn-builder-white" href="#admin/deliberation?tab=assignments">Judge assignments</a>
          )}
          {activeSubView === 'schedule' && <a className="btn-builder-white" href="#admin/config?tab=schedule">Event date & duration</a>}
          {activeSubView === 'feedback' && <a className="btn-builder-white" href="#admin/projectFeedback">Project feedback settings</a>}
          {activeSubView === 'announcements' && <a className="btn-builder-white" href="#admin/config?tab=broadcast">Live broadcast settings</a>}
          {activeSubView === 'config' && <a className="btn-builder-white" href="#admin/submissions?tab=settings">Submission windows</a>}
          {(activeSubView === 'coordinatorOps' || (activeSubView === 'users' && !showCoordinatorWorkstreams)) && (
            <a className="btn-builder-white" href="#admin/users?tab=workstreams">Coordinator workstreams</a>
          )}
          {activeSubView === 'coordinatorOps' && (
            <button className="btn-builder-white" type="button" onClick={handleRefreshAll}>
              <span aria-hidden="true">⟳</span> Refresh tasks
            </button>
          )}
          {showCoordinatorWorkstreams && <a className="btn-builder-white" href="#admin/users">Back to accounts</a>}
          {activeSubView !== 'squads' && !showCoordinatorWorkstreams && !['feedback', 'deliberation', 'conduct', 'coupons', 'upgrades', 'colleges', 'leaderboard', 'badges', 'credentials', 'complaints', 'coordinatorOps', 'registrationFollowUp', 'leads', 'emailDelivery', 'projectFeedback', 'accommodation'].includes(activeSubView) && (
          <button
            type="button"
            onClick={handleRefreshAll}
            className="btn-builder-white"
            style={{
              padding: '7px 12px',
              fontSize: '11.5px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              borderRadius: '6px',
            }}
            title={activeSubView === 'announcements' ? 'Refresh announcements' : 'Refresh telemetry'}
          >
            <span>⟳</span>
            <span>Refresh</span>
          </button>
          )}

          {currentHeader.showExport && !demo && activeSubView !== 'squads' && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting}
                className="btn-builder"
                style={{
                  padding: '7px 12px',
                  fontSize: '11.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  borderRadius: '6px',
                }}
                title="Export registered squads"
              >
                <span>⬇</span>
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportSponsorTalentCsv}
                disabled={exportingTalent}
                className="btn-builder"
                style={{
                  padding: '7px 12px',
                  fontSize: '11.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  borderRadius: '6px',
                  background: '#F0FDF4',
                  borderColor: '#BBF7D0',
                  color: '#166534',
                }}
                title="Export opted-in talent directory"
              >
                <span>🎓</span>
                <span>{exportingTalent ? 'Exporting...' : 'Talent CSV'}</span>
              </button>
            </>
          )}
          {activeSubView === 'redemptions' && <div id="admin-redemptions-header-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }} />}
        </div>
      </div>}

      {activeSubView === 'showcaseManagement' && canManageShowcase && token
        && <ShowcaseManagement apiBase={apiBase} token={token} />}
      {activeSubView === 'showcaseManagement' && !canManageShowcase
        && <section className="dash-card" role="alert">Showcase Management requires a signed-in Super Admin account.</section>}
      {activeSubView === 'showcasePresentation' && token
        && <ShowcaseDirectory apiBase={apiBase} token={token} onOpenLiveDashboard={onOpenLiveDashboard} />}

      {activeSubView === 'dashboard' && (
        <AdminOverview
          apiBase={apiBase}
          token={showcaseOnly ? null : token}
          adminRegistrations={displayedSquads}
          registrationSummary={displayedSummary}
          requestCounts={showcaseOnly ? undefined : requestCounts}
          adminUsers={demo ? [] : adminUsers}
          isSuperAdmin={isSuperAdmin}
          totalUserCount={showcaseOnly ? 0 : totalUserCount}
          setActiveSubView={setActiveSubView}
          onPendingRegistrations={() => {
            setStatusFilter('pending');
            setActiveSubView('squads');
          }}
        />
      )}
      {activeSubView === 'squads' && (
        <AdminRegistrationStats adminRegistrations={displayedSquads} registrationSummary={demo?.summary} isSuperAdmin={isSuperAdmin} totalUserCount={showcaseOnly ? 0 : totalUserCount} />
      )}

      {rosterView && (
        <AdminSquadRoster
          key={rosterView}
          adminRegistrations={displayedSquads}
          eventStartDay={eventStartDay}
          readOnly={Boolean(demo)}
          activeSubView={rosterView}
          linkedSquadId={linkedSquadId?.startsWith('SHOWCASE-') && !displayedSquads.some(squad => squad.id === linkedSquadId) ? null : linkedSquadId}
          apiBase={apiBase}
          token={token}
          onRefresh={onRefresh}
          onTableSaved={onTableSaved}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
        />
      )}

      {showCoordinatorWorkstreams && <AdminCoordinatorWorkstreams apiBase={apiBase} token={token || ''} />}
      {accountView && (
        <AdminAccounts
          adminUsers={adminUsers}
          adminRegistrations={adminRegistrations}
          isSuperAdmin={isSuperAdmin}
          apiBase={apiBase}
          token={token}
          onRoleChange={onRoleChange}
          onRefresh={onRefresh}
          onLoginAsAccount={isSuperAdmin ? onLoginAsAccount : undefined}
        />
      )}

      {activeSubView === 'visitors' && <AdminVisitorPanel apiBase={apiBase} token={token || ''} view="list" />}
      {activeSubView === 'emailDelivery' && <AdminEmailProvider apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'projectFeedback' && <AdminProjectFeedback apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'feedback' && <AdminFeedbackPanel apiBase={apiBase} token={token || ''} />}
      {(activeSubView === 'colleges' || activeSubView === 'leaderboard') && (
        <AdminLeaderboardPanel key={activeSubView} apiBase={apiBase} token={token || ''} workspace={activeSubView === 'colleges' ? 'directory' : 'rankings'} />
      )}
      {activeSubView === 'collections' && <AdminVisitorPanel apiBase={apiBase} token={token || ''} view="collections" />}

      {/* SUBVIEW 3: EVENT CONFIG */}
      {activeSubView === 'registrationFollowUp' && <AdminRegistrationFollowUp key={selectedTab} initialWaitlist={selectedTab === 'waitlist'} apiBase={apiBase} token={token || ''} refreshVersion={refreshVersion} />}
      {activeSubView === 'leads' && <div className="crm-admin-workspace">
        <CrmManagerReport apiBase={apiBase} token={token || ''} />
        <HelpdeskLeads apiBase={apiBase} token={token || ''} />
      </div>}
      {activeSubView === 'config' && <AdminConfigPanel apiBase={apiBase} token={token || ''} selectedTab={selectedTab} />}
      {activeSubView === 'payments' && <AdminPaymentsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'coupons' && <AdminCouponsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'upgrades' && <AdminRegistrationPlanUpgrades apiBase={apiBase} token={token || ''} squadId={linkedSquadId} />}
      {activeSubView === 'coordinatorOps' && <AdminCoordinatorOperationsPanel apiBase={apiBase} token={token || ''} refreshVersion={refreshVersion} />}
      {activeSubView === 'complaints' && (
        <div className="dashboard-workspace">
          <nav className="admin-workspace-toolbar" aria-label="Complaints and incidents">
            <a className={!showIncidentQueue && !showCoordinatorActions ? 'btn-builder' : 'btn-builder-white'} aria-current={!showIncidentQueue && !showCoordinatorActions ? 'page' : undefined} href="#admin/complaints">Squad complaints</a>
            <a className={showIncidentQueue ? 'btn-builder' : 'btn-builder-white'} aria-current={showIncidentQueue ? 'page' : undefined} href="#admin/complaints?tab=incidents">Coordinator incidents</a>
            <a className={showCoordinatorActions ? 'btn-builder' : 'btn-builder-white'} aria-current={showCoordinatorActions ? 'page' : undefined} href="#admin/complaints?tab=actions">Coordinator action log</a>
          </nav>
          {showIncidentQueue
            ? <AdminIncidentQueue apiBase={apiBase} token={token || ''} />
            : <AdminComplaintsPanel apiBase={apiBase} token={token || ''} view={showCoordinatorActions ? 'actions' : 'complaints'} />}
        </div>
      )}

      {/* SUBVIEW 4: SCHEDULE ITINERARY */}
      {activeSubView === 'schedule' && <AdminSchedulePanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 5: PRIZES & PODIUMS */}
      {activeSubView === 'prizes' && <AdminPrizesPanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 6: SPONSORS & PARTNERS */}
      {activeSubView === 'sponsors' && <AdminSponsorsPanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 7: RULES & GUIDELINES */}
      {activeSubView === 'rules' && <AdminRulesPanel apiBase={apiBase} token={token || ''} />}

      {activeSubView === 'announcements' && (
        <AdminAnnouncementsWorkspace apiBase={apiBase} token={token} refreshVersion={refreshVersion} />
      )}

      {/* SUBVIEW 9: LIVE PRESENTATION & PEER RANKING */}
      {activeSubView === 'presentation' && <AdminPresentationPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'conduct' && <AdminConductPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'deliberation' && (
        selectedTab === 'assignments'
          ? <AdminJudgeAssignments apiBase={apiBase} token={token || ''} squadId={linkedSquadId} />
          : <AdminJuryWorkflow apiBase={apiBase} token={token || ''} initialTab={selectedTab === 'winners' ? 'winners' : 'floor'} />
      )}
      {activeSubView === 'accommodation' && token && <AdminAccommodation apiBase={apiBase} token={token} />}
      {activeSubView === 'redemptions' && <AdminRedemptionsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'badges' && <AdminBadgesPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'credentials' && <AdminCertificatesPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'referrals' && <AdminReferralsPanel apiBase={apiBase} token={token || ''} initialTab={selectedTab === 'ambassadors' ? 'ambassadors' : undefined} />}
      {activeSubView === 'attribution' && <AdminAttributionPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'submissions' && <AdminSubmissionReviewPanel apiBase={apiBase} token={token || ''} selectedTab={selectedTab} />}
    </div>
    </>
  );
}
