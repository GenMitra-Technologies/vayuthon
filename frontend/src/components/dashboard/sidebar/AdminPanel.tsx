import DashboardLoader from '../DashboardLoader';
import { AdminAccommodation } from './AccommodationWorkspace';
import AdminOverview, { AdminRegistrationStats } from './admin/AdminOverview';
import type { SquadRegistration } from './admin/admin-roster-types';
import { resolveApiBase } from '../../../utils/api-base';
import { useState, lazy } from 'react';
import type { AdminSubView, AuthUser, AdminRegistrationSummary } from '../types';
import StaffRoleGrants from './StaffRoleGrants';
import { adminWorkAreas, getAdminWorkArea, getAdminHash } from '../admin-navigation';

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
const HelpdeskLeads = lazy(() => import('./HelpdeskLeads'));

interface AdminPanelProps {
  adminUsers: any[];
  adminRegistrations?: SquadRegistration[];
  registrationSummary?: AdminRegistrationSummary;
  requestCounts?: { accommodationPending: number | null; ambassadorPending: number | null };
  totalUserCount?: number;
  dataStatus: 'loading' | 'ready' | 'error';
  userRole?: AuthUser['role'];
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
  registrationSummary,
  requestCounts,
  totalUserCount = adminUsers.length,
  dataStatus,
  userRole,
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
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const accountView = activeSubView === 'users' && !showCoordinatorWorkstreams;
  const rosterView = activeSubView === 'squads' || activeSubView === 'seating' ? activeSubView : null;
  const [adminPath, adminQuery] = adminHash.split('?');
  const selectedTab = adminPath === `#admin/${activeSubView}` ? new URLSearchParams(adminQuery).get('tab') : null;
  const showIncidentQueue = selectedTab === 'incidents';
  const showCoordinatorActions = selectedTab === 'actions';
  const linkedSquadId = adminPath === `#admin/${activeSubView}`
    ? new URLSearchParams(adminQuery).get('squad')
    : null;
  const apiBase = resolveApiBase();
  const activeWorkArea = getAdminWorkArea(activeSubView);
  const activeWorkAreaConfig = adminWorkAreas.find((area) => area.id === activeWorkArea);
  const workAreaLabels: Record<string, string> = {
    dashboard: 'Overview', squads: 'Squads', registrationFollowUp: 'Registration follow-up', leads: 'CRM leads', colleges: 'Colleges',
    visitors: 'Visitors', badges: 'Event badges', seating: 'Seating', accommodation: 'Accommodation', redemptions: 'Food & swag', coordinatorOps: 'Coordinator tasks', complaints: 'Complaints & incidents', feedback: 'Feedback inbox',
    collections: 'Visitor collections', upgrades: 'Plan upgrades', coupons: 'Coupons', payments: 'Payment methods',
    submissions: 'Submission review', presentation: 'Stage presentations', deliberation: 'Final judging & results', conduct: 'Fair play', prizes: 'Prizes', credentials: 'Certificates', leaderboard: 'College rankings',
    schedule: 'Schedule', announcements: 'Announcements', emailDelivery: 'Email delivery', projectFeedback: 'Project feedback', rules: 'Rules', sponsors: 'Sponsors', referrals: 'Referrals & ambassadors', attribution: 'Traffic sources', users: 'Accounts & access', config: 'Event settings',
  };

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
      subtitle: 'Issue verifiable winner and participation certificates and manage their designs.',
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
      {activeSubView !== 'dashboard' && activeWorkAreaConfig && (
        <nav className="admin-work-area-nav" aria-label={`${activeWorkAreaConfig.label} tools`}>
          <span>{activeWorkAreaConfig.label}</span>
          {activeWorkAreaConfig.views.map((view) => (
            <a key={view} href={getAdminHash(view as AdminSubView)} aria-current={activeSubView === view ? 'page' : undefined}>
              {workAreaLabels[view] || view}
            </a>
          ))}
        </nav>
      )}
      {activeSubView !== 'visitors' && activeSubView !== 'collections' && <div style={{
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
          {activeSubView === 'squads' && (
            <div className="admin-squad-header-actions" role="group" aria-label="Registration controls">
              <AdminDirectSquadPanel apiBase={apiBase} token={token || ''} onCreated={onRefresh} />
              <a className="btn-builder-white" href="#admin/registrationFollowUp">Registration follow-up</a>
              <a className="btn-builder-white" href="#admin/config?tab=capacity">Registration capacity</a>
              {token && <AdminRequestWindow apiBase={apiBase} token={token} kind="teamEdits" />}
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
          {!showCoordinatorWorkstreams && !['feedback', 'deliberation', 'conduct', 'coupons', 'upgrades', 'colleges', 'leaderboard', 'badges', 'credentials', 'complaints', 'coordinatorOps', 'registrationFollowUp', 'leads', 'emailDelivery', 'projectFeedback', 'accommodation'].includes(activeSubView) && (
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

          {currentHeader.showExport && (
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

      {activeSubView === 'dashboard' && (
        <>
        <AdminOverview
          apiBase={apiBase}
          token={token}
          adminRegistrations={adminRegistrations}
          registrationSummary={registrationSummary}
          requestCounts={requestCounts}
          adminUsers={adminUsers}
          isSuperAdmin={isSuperAdmin}
          totalUserCount={totalUserCount}
          setActiveSubView={setActiveSubView}
          onPendingRegistrations={() => {
            setStatusFilter('pending');
            setActiveSubView('squads');
          }}
        />
        <section className="dash-card" aria-labelledby="admin-work-areas-title">
          <div className="admin-workspace-toolbar">
            <div>
              <p className="dash-eyebrow">ONE STAFF WORKSPACE</p>
              <h2 id="admin-work-areas-title" className="dash-panel-title">Open a work area</h2>
              <p className="dashboard-panel-copy">Related tools are grouped together so staff can find the next step quickly.</p>
            </div>
          </div>
          <div className="admin-work-area-grid">
            {adminWorkAreas.filter((area) => area.id !== 'dashboard').map((area) => (
              <button key={area.id} type="button" className="admin-work-area-card" onClick={() => setActiveSubView(area.views[0] as AdminSubView)}>
                <strong>{area.label}</strong>
                <span>{area.views.length} tools</span>
                <span aria-hidden="true">Open →</span>
              </button>
            ))}
          </div>
        </section>
        </>
      )}
      {activeSubView === 'squads' && (
        <AdminRegistrationStats adminRegistrations={adminRegistrations} isSuperAdmin={isSuperAdmin} totalUserCount={totalUserCount} />
      )}

      {rosterView && (
        <AdminSquadRoster
          key={rosterView}
          adminRegistrations={adminRegistrations}
          activeSubView={rosterView}
          linkedSquadId={linkedSquadId}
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
        <>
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
        <StaffRoleGrants token={token || ''} />
        </>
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
      {activeSubView === 'registrationFollowUp' && <AdminRegistrationFollowUp apiBase={apiBase} token={token || ''} refreshVersion={refreshVersion} />}
      {activeSubView === 'leads' && <HelpdeskLeads apiBase={apiBase} token={token || ''} />}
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
