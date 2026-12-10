import React, { useEffect, useRef } from 'react';
import { adminNavigation, getAdminHash } from './admin-navigation';
import { adminNavIcons } from './admin-nav-icons';
import type { AuthUser, TeamData, DashboardSection, DashboardTab, AdminSubView } from './types';

interface DashboardSidebarProps {
  user: AuthUser | null;
  workspaceRole?: string;
  onWorkspaceChange?: (role: string) => void;
  team: TeamData | null;
  activeSection?: DashboardSection;
  activeTab?: DashboardTab;
  setActiveSection?: (section: DashboardSection) => void;
  setActiveTab?: (tab: DashboardTab) => void;
  deliberationActive?: boolean;
  projectReportNavigation?: boolean;
  mentorCount?: number;
  volunteerCount?: number;
  onLogout: () => void;
  adminSubView?: AdminSubView;
  canManageShowcase?: boolean;
  setAdminSubView?: (v: AdminSubView) => void;
  adminRegistrationCount?: number;
  adminUserCount?: number;
  coordinatorCapabilities?: { canManageOperations: boolean; canManageContent: boolean } | null;
}

export default function DashboardSidebar({
  user,
  workspaceRole,
  onWorkspaceChange,
  team,
  activeSection,
  activeTab,
  setActiveSection,
  setActiveTab,
  deliberationActive = false,
  projectReportNavigation = false,
  onLogout,
  adminSubView,
  canManageShowcase = false,
  setAdminSubView,
  coordinatorCapabilities,
}: DashboardSidebarProps) {
  const selectedSection = activeSection || activeTab || 'squad';
  const currentSection = selectedSection === 'privacy'
    ? 'profile'
    : selectedSection === 'admin' && adminSubView
      ? adminSubView
      : selectedSection;
  const navigationRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const navigation = navigationRef.current;
    if (!navigation) return;

    let frame = 0;
    const revealActive = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const active = navigation.querySelector<HTMLElement>('.dashboard-nav-btn.active');
        if (!active || navigation.scrollWidth <= navigation.clientWidth) return;
        const strip = navigation.getBoundingClientRect();
        const item = active.getBoundingClientRect();
        if (item.left < strip.left || item.right > strip.right) {
          const maxScrollLeft = navigation.scrollWidth - navigation.clientWidth;
          const targetScrollLeft = navigation.scrollLeft + item.left - strip.left;
          navigation.scrollLeft = Math.max(0, Math.min(targetScrollLeft, maxScrollLeft));
        }
      });
    };

    // Route hydration and responsive/font layout can finish after the first
    // effect. Recheck after size or active-item changes so deep links always
    // open with their selected navigation item visible.
    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(revealActive);
    const observeNavItems = () => {
      navigation.querySelectorAll<HTMLElement>('.dashboard-nav-btn').forEach((item) => resizeObserver?.observe(item));
      revealActive();
    };
    const mutationObserver = new MutationObserver(observeNavItems);
    resizeObserver?.observe(navigation);
    mutationObserver.observe(navigation, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    observeNavItems();
    void document.fonts?.ready.then(revealActive);
    revealActive();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
    };
  }, [currentSection, adminSubView, user?.role]);

  const handleSelect = (section: DashboardSection) => {
    setActiveSection?.(section);
    setActiveTab?.(section);
    // Keep deep links and browser back/forward navigation in sync with the
    // visible workspace. DashboardApp validates the hash against the verified
    // server role before rendering the requested section.
    if (typeof window !== 'undefined' && window.location.hash !== `#${section}`) {
      window.location.hash = section;
    }
  };

  const handleAdminSubSelect = (subView: AdminSubView) => {
    setActiveSection?.('admin');
    setActiveTab?.('admin');
    setAdminSubView?.(subView);
    if (typeof window !== 'undefined') {
      localStorage.setItem('vayuthon_admin_subview', subView);
      const targetHash = getAdminHash(subView);
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    }
  };
  const roleStyles: Record<string, { bg: string; text: string; border: string }> = {
    super_admin: { bg: '#FEE2E2', text: '#991B1B', border: '#F87171' },
    admin: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
    reviewer: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    judge: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    mentor: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
    captain: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    participant: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
    volunteer: { bg: '#F3E8FF', text: '#9333EA', border: '#D8B4FE' },
    onboarder: { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
    helpdesk: { bg: '#FFF7ED', text: '#C2410C', border: '#FDBA74' },
    coordinator: { bg: '#E0F2FE', text: '#0369A1', border: '#7DD3FC' },
    ambassador: { bg: '#FCE7F3', text: '#BE185D', border: '#F9A8D4' },
  };

  const isBuilder = user?.role === 'captain' || user?.role === 'participant';
  const hasRegisteredSquad = Boolean(team);
  const isPaymentConfirmed = Boolean(team && (team.status === 'confirmed' || team.status === 'checked_in'));
  const showProjectReport = projectReportNavigation && hasRegisteredSquad;
  const displayRoleLabel = isBuilder && (!hasRegisteredSquad || !isPaymentConfirmed)
    ? 'BUILDER'
    : (user?.role === 'super_admin' ? 'SUPER ADMIN' : (user?.role || 'builder'));
  const currentRoleStyle = isBuilder && (!hasRegisteredSquad || !isPaymentConfirmed)
    ? roleStyles.participant
    : (roleStyles[user?.role || 'participant'] || roleStyles.participant);

  const iconProps = {
    className: 'nav-icon',
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  const icons = {
    overview: (
      <svg {...iconProps}><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></svg>
    ),
    squad: (
      <svg {...iconProps}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
    ),
    team: (
      <svg {...iconProps}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><path d="M20 8v6M17 11h6" /></svg>
    ),
    profile: (
      <svg {...iconProps}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
    ),
    payment: (
      <svg {...iconProps}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /><path d="M7 15h2" /></svg>
    ),
    referrals: (
      <svg {...iconProps}><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
    ),
    qrPass: (
      <svg {...iconProps}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M7 7h3M14 7h3M7 17h3M14 17h3" /></svg>
    ),
    presentation: (
      <svg {...iconProps}><path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" /><path d="M17.64 6.36a3 3 0 0 1 0 4.24l-.88.88-4.24-4.24.88-.88a3 3 0 0 1 4.24 0Z" /></svg>
    ),
    network: (
      <svg {...iconProps}><path d="M5 12.55a11 11 0 0 1 14.08 0" /><path d="M1.42 9a16 16 0 0 1 21.16 0" /><path d="M8.53 16.11a6 6 0 0 1 6.95 0" /><line x1="12" y1="20" x2="12.01" y2="20" /></svg>
    ),
    rules: (
      <svg {...iconProps}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
    ),
    deskConsent: (
      <svg {...iconProps}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
    ),
    verifyVisitor: (
      <svg {...iconProps}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /><path d="m16 11 2 2 4-4" /></svg>
    ),
    roster: (
      <svg {...iconProps}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M16 11h6" /></svg>
    ),
    tasks: (
      <svg {...iconProps}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
    ),
    incident: (
      <svg {...iconProps}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
    ),
    star: (
      <svg {...iconProps}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>
    ),
    collections: (
      <svg {...iconProps}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
    ),
    visitorAdd: (
      <svg {...iconProps}><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
    ),
    visitorList: (
      <svg {...iconProps}><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></svg>
    ),
  };

  const renderSectionBtn = (section: DashboardSection, label: string, icon: React.ReactNode, style?: React.CSSProperties) => (
    <button
      key={section}
      type="button"
      onClick={() => handleSelect(section)}
      className={`dashboard-nav-btn ${currentSection === section ? 'active' : ''}`}
      aria-current={currentSection === section ? 'page' : undefined}
      style={style}
    >
      <div className="nav-btn-content">
        {icon}
        <span>{label}</span>
      </div>
    </button>
  );

  const eventFeedbackNavBtn = renderSectionBtn('eventFeedback', 'Share Feedback', (
    <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
      <path d="M8 10h8M8 14h5" />
    </svg>
  ));
  const referSquadNavBtn = renderSectionBtn('referrals', 'Refer a Squad', icons.referrals);
  const profileNavBtn = renderSectionBtn('profile', 'My Profile', icons.profile);
  const presentationNavBtn = renderSectionBtn('presentation', 'Live presentation', icons.presentation);
  const networkNavBtn = renderSectionBtn('network', 'Wi-Fi & Network', icons.network);
  const deskConsentLink = (
    <a href="/desk/consent" className="dashboard-nav-btn" style={{ textDecoration: 'none' }}>
      <div className="nav-btn-content">
        {icons.deskConsent}
        <span>Desk Consent</span>
      </div>
    </a>
  );
  const guidelinesLink = (
    <a
      href="/guidelines"
      target="_blank"
      rel="noopener noreferrer"
      className="dashboard-nav-btn"
      style={{ textDecoration: 'none' }}
    >
      <div className="nav-btn-content">
        {icons.rules}
        <span>Rules & Guidelines ↗</span>
      </div>
    </a>
  );

  return (
    <aside className="dash-sidebar">
      {/* Top Header Row in Sidebar */}
      <div className="dash-sidebar-header">
        {/* User Identity */}
        <div
          className="dash-user-card"
          onClick={() => handleSelect('profile')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handleSelect('profile');
            }
          }}
          role="button"
          tabIndex={0}
          style={{ cursor: 'pointer' }}
          title="View & Edit Profile"
        >
          <div className="dash-avatar">
            {(user?.fullName?.charAt(0) || 'B').toUpperCase()}
          </div>
          <div className="dash-user-info">
            <div className="dash-user-name">
              {user?.fullName || 'Builder'}
            </div>
            <div className="dash-user-meta">
              <span
                className="dash-user-role-badge"
                style={{
                  background: currentRoleStyle.bg,
                  color: currentRoleStyle.text,
                  border: `1px solid ${currentRoleStyle.border}`,
                }}
              >
                {displayRoleLabel}
              </span>
            </div>
          </div>
        </div>

        {user && (user.roles?.length ?? 0) > 1 && <label className="dash-role-switcher">
          <span>Switch workspace</span>
          <select aria-label="Switch workspace role" value={workspaceRole || user.role} onChange={(event) => onWorkspaceChange?.(event.target.value)}>
            {user.roles?.map((role) => <option key={role} value={role}>{role === 'captain' ? 'Participant' : role.charAt(0).toUpperCase() + role.slice(1).replace('_', ' ')}</option>)}
          </select>
        </label>}

        {/* Mobile-Only Compact Logout Button */}
        <button
          type="button"
          onClick={onLogout}
          className="dash-mobile-logout-btn"
          title="Sign Out"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
          <span>Sign Out</span>
        </button>
      </div>

      {/* Navigation Links - Strictly scoped to user's assigned role */}
      <nav ref={navigationRef} className="dash-nav-list" aria-label="Workspace navigation">
        {isBuilder && (
          <>
            <div className="dash-nav-group-label">Team</div>
            {renderSectionBtn('squad', 'Overview', icons.squad)}
            {hasRegisteredSquad ? (
              <>
                {renderSectionBtn('team', 'Team details', icons.team)}
                {renderSectionBtn('payment', 'Payment status', icons.payment)}
              </>
            ) : renderSectionBtn('register', 'Register a team', icons.team)}

            {(isPaymentConfirmed || showProjectReport) && (
              <>
                <div className="dash-nav-group-label">Project</div>
                {isPaymentConfirmed && renderSectionBtn('deliverables', 'Project Overview', (
                  <svg {...iconProps}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>
                ))}
                {isPaymentConfirmed && presentationNavBtn}
                {showProjectReport && renderSectionBtn('project-report', 'Project Report', icons.rules)}
              </>
            )}

            {hasRegisteredSquad && (
              <>
                <div className="dash-nav-group-label">Event access</div>
                {isPaymentConfirmed && renderSectionBtn('checkinPass', 'Pass & Food tokens', icons.qrPass)}
                {renderSectionBtn('accommodation', 'Accommodation', (
                  <svg {...iconProps}><path d="M3 20v-8m18 8v-8M3 17h18M5 13V7h14v6M3 13h18M8 10h3m2 0h3" /></svg>
                ))}
                {isPaymentConfirmed && networkNavBtn}
                {isPaymentConfirmed && renderSectionBtn('credentials', 'Certificates & Badges', (
                  <svg {...iconProps}><circle cx="12" cy="8" r="7" /><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88" /></svg>
                ))}
              </>
            )}

            <div className="dash-nav-group-label">Support</div>
            {isPaymentConfirmed && renderSectionBtn('mentorTickets', 'Ask a mentor', (
              <svg {...iconProps}><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
            ))}
            {isPaymentConfirmed && renderSectionBtn('complaints', 'Concerns & Help', (
              <svg {...iconProps}><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
            ))}
            {guidelinesLink}
            {eventFeedbackNavBtn}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
            {referSquadNavBtn}
          </>
        )}

        {user?.role === 'reviewer' && (
          <>
            <div className="dash-nav-group-label">Pre-event research</div>
            {renderSectionBtn('reviewer', 'Research notes', icons.rules)}
            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Judge workspace (Strictly for judge role only) */}
        {user?.role === 'judge' && (
          <>
            <div className="dash-nav-group-label">Judging desk</div>
            {renderSectionBtn('judgeQueue', 'Judging', icons.rules)}
            {deliberationActive && renderSectionBtn('deliberation', 'Final winners vote', (
              <svg {...iconProps}><line x1="12" y1="3" x2="12" y2="21" /><polygon points="20 7 12 3 4 7 12 11 20 7" /><polyline points="4 7 4 12 12 16 20 12 20 7" /></svg>
            ))}

            <div className="dash-nav-group-label">Event floor</div>
            {presentationNavBtn}
            {networkNavBtn}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Mentor workspace (Strictly for mentor role only) */}
        {user?.role === 'mentor' && (
          <>
            <div className="dash-nav-group-label">Mentorship</div>
            {renderSectionBtn('mentorTickets', 'Help requests', (
              <svg {...iconProps}><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
            ))}

            {renderSectionBtn('mentorTeams', 'Assigned teams', icons.star)}

            <div className="dash-nav-group-label">Event floor</div>
            {presentationNavBtn}
            {networkNavBtn}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Volunteer workspace (Strictly for volunteer role only) */}
        {user?.role === 'volunteer' && (
          <>
            <div className="dash-nav-group-label">Arrival & Check-in</div>
            {renderSectionBtn('volunteer', 'Overview', icons.overview)}
            {renderSectionBtn('volunteerScan', 'Scan QR pass', icons.qrPass)}
            {renderSectionBtn('volunteerRoster', 'Arrival roster', icons.roster)}
            {renderSectionBtn('eventBadges', 'Event Badges', icons.qrPass)}

            <div className="dash-nav-group-label">Food, Swag & Visitors</div>
            {renderSectionBtn('volunteerRedeem', 'Food & Swag desk', (
              <svg {...iconProps}><path d="M18 8h1a4 4 0 0 1 0 8h-1" /><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" /><line x1="6" y1="1" x2="6" y2="4" /><line x1="10" y1="1" x2="10" y2="4" /><line x1="14" y1="1" x2="14" y2="4" /></svg>
            ))}
            {renderSectionBtn('volunteerVisitors', 'Verify visitor', icons.verifyVisitor)}

            <div className="dash-nav-group-label">Event floor</div>
            {presentationNavBtn}
            {networkNavBtn}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Onboarder workspace */}
        {user?.role === 'onboarder' && (
          <>
            <div className="dash-nav-group-label">Squad onboarding</div>
            {renderSectionBtn('onboarderOverview', 'Overview', icons.overview)}
            {renderSectionBtn('onboarder', 'Captain accounts', icons.squad)}
            {renderSectionBtn('onboarderPayments', 'Squad collection', icons.collections)}
            {deskConsentLink}

            <div className="dash-nav-group-label">Visitor desk</div>
            {renderSectionBtn('onboarderVisitors', 'Register visitor', icons.visitorAdd)}
            {renderSectionBtn('onboarderVisitorList', 'Visitor list', icons.visitorList)}
            {renderSectionBtn('onboarderCollections', 'Visitor collections', icons.collections)}

            <div className="dash-nav-group-label">Event floor</div>
            {renderSectionBtn('volunteerRoster', 'Arrival roster', icons.roster)}
            {renderSectionBtn('eventBadges', 'Event Badges', icons.qrPass)}
            {presentationNavBtn}
            {networkNavBtn}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Helpdesk workspace */}
        {user?.role === 'helpdesk' && (
          <>
            <div className="dash-nav-group-label">Squad support</div>
            {renderSectionBtn('helpdesk', 'Accounts & payments', icons.collections)}
            {renderSectionBtn('helpdeskLeads', 'Manage leads', icons.overview)}
            {renderSectionBtn('helpdeskRegistration', 'Register squad', icons.squad)}
            {renderSectionBtn('onboarderOverview', 'Registrations', icons.overview)}
            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Coordinator workspace */}
        {user?.role === 'coordinator' && (
          <>
            {(coordinatorCapabilities?.canManageOperations !== false || coordinatorCapabilities?.canManageContent) && (
              <>
                <div className="dash-nav-group-label">Operations</div>
                {coordinatorCapabilities?.canManageOperations !== false && (
                  <>
                    {renderSectionBtn('coordinator', 'Overview', icons.overview)}
                    {renderSectionBtn('coordinatorTasks', 'My tasks', icons.tasks)}
                    {renderSectionBtn('coordinatorIncidents', 'Incidents', icons.incident)}
                  </>
                )}
                {coordinatorCapabilities?.canManageContent && (
                  renderSectionBtn('coordinatorContent', 'Content', icons.rules)
                )}
              </>
            )}

            <div className="dash-nav-group-label">Floor oversight</div>
            {renderSectionBtn('volunteerRoster', 'Arrival roster', icons.roster)}
            {renderSectionBtn('eventBadges', 'Event Badges', icons.qrPass)}
            {renderSectionBtn('volunteerVisitors', 'Verify visitor', icons.verifyVisitor)}
            {deskConsentLink}
            {renderSectionBtn('mentorTeams', 'Mentor squads', icons.star)}

            <div className="dash-nav-group-label">Event floor</div>
            {presentationNavBtn}
            {networkNavBtn}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Ambassador workspace */}
        {user?.role === 'ambassador' && (
          <>
            <div className="dash-nav-group-label">Ambassador</div>
            {renderSectionBtn('ambassador', 'Referral dashboard', icons.referrals)}
            {renderSectionBtn('ambassadorMilestones', 'Milestones', icons.star)}

            <div className="dash-nav-group-label">Account</div>
            {profileNavBtn}
          </>
        )}

        {/* Admin Direct Navigation Menu (Replacing Admin Panel with Dashboard & direct menu items) */}
        {(user?.role === 'admin' || user?.role === 'super_admin') && (
          <>
            {adminNavigation.filter(group => !('showcaseRestricted' in group) || canManageShowcase).map((group) => (
              <React.Fragment key={group.label ?? 'overview'}>
                {group.label && <div className="dash-nav-group-label">{group.label}</div>}
                {group.views.filter(view => view.id !== 'showcasePresentation').map(({ id, label }) => {
                  const isActive = selectedSection === 'admin' && (adminSubView ?? 'dashboard') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleAdminSubSelect(id)}
                      className={`dashboard-nav-btn ${isActive ? 'active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <div className="nav-btn-content">
                        <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          {adminNavIcons[id]}
                        </svg>
                        <span>{label}</span>
                      </div>
                    </button>
                  );
                })}
                {'extra' in group && { deskConsentLink, networkNavBtn, profileNavBtn }[group.extra]}
              </React.Fragment>
            ))}
          </>
        )}
        {user && !isBuilder && user.role !== 'admin' && user.role !== 'super_admin' && (
          <>
            <div className="dash-nav-group-label">Feedback & support</div>
            {eventFeedbackNavBtn}
          </>
        )}
      </nav>

      {/* Desktop Sign Out */}
      <div className="dash-desktop-logout">
        <button
          type="button"
          onClick={onLogout}
          className="dash-logout-btn"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
