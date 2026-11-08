import React from 'react';
import type { AuthUser, TeamData, DashboardSection, DashboardTab, AdminSubView } from './types';

interface DashboardSidebarProps {
  user: AuthUser | null;
  team: TeamData | null;
  activeSection?: DashboardSection;
  activeTab?: DashboardTab;
  setActiveSection?: (section: DashboardSection) => void;
  setActiveTab?: (tab: DashboardTab) => void;
  judgeCount: number;
  mentorCount?: number;
  volunteerCount?: number;
  onLogout: () => void;
  adminSubView?: AdminSubView;
  setAdminSubView?: (v: AdminSubView) => void;
  adminRegistrationCount?: number;
  adminUserCount?: number;
  coordinatorCapabilities?: { canManageOperations: boolean; canManageContent: boolean } | null;
}

export default function DashboardSidebar({
  user,
  team,
  activeSection,
  activeTab,
  setActiveSection,
  setActiveTab,
  judgeCount,
  mentorCount = 0,
  volunteerCount = 0,
  onLogout,
  adminSubView,
  setAdminSubView,
  adminRegistrationCount = 0,
  adminUserCount = 0,
  coordinatorCapabilities,
}: DashboardSidebarProps) {
  const selectedSection = activeSection || activeTab || 'squad';
  const currentSection = selectedSection === 'privacy' ? 'profile' : selectedSection;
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
      const targetHash = subView === 'dashboard' ? 'admin' : `admin/${subView}`;
      if (window.location.hash !== `#${targetHash}`) {
        window.location.hash = targetHash;
      }
    }
  };
  const roleStyles: Record<string, { bg: string; text: string; border: string }> = {
    admin: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
    judge: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    mentor: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
    captain: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    participant: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
    volunteer: { bg: '#F3E8FF', text: '#9333EA', border: '#D8B4FE' },
    onboarder: { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
    coordinator: { bg: '#E0F2FE', text: '#0369A1', border: '#7DD3FC' },
  };

  const isBuilder = user?.role === 'captain' || user?.role === 'participant';
  const hasRegisteredSquad = Boolean(team);
  const isPaymentConfirmed = Boolean(team && (team.status === 'confirmed' || team.status === 'checked_in'));
  const displayRoleLabel = isBuilder && (!hasRegisteredSquad || !isPaymentConfirmed) ? 'BUILDER' : (user?.role || 'builder');
  const currentRoleStyle = isBuilder && (!hasRegisteredSquad || !isPaymentConfirmed)
    ? roleStyles.participant
    : (roleStyles[user?.role || 'participant'] || roleStyles.participant);

  return (
    <aside className="dash-sidebar">
      {/* Top Header Row in Sidebar */}
      <div className="dash-sidebar-header">
        {/* User Identity */}
        <div
          className="dash-user-card"
          onClick={() => handleSelect('profile')}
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
      <nav className="dash-nav-list">
        {/* Unregistered Builder: Show ONLY onboarding & registration steps */}
        {isBuilder && !hasRegisteredSquad && (
          <>
            <button
              type="button"
              onClick={() => handleSelect('squad')}
              className={`dashboard-nav-btn ${currentSection === 'squad' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
                <span>Getting Started</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelect('register')}
              className={`dashboard-nav-btn ${currentSection === 'register' ? 'active' : ''}`}
              style={{
                background: currentSection === 'register' ? '#0B0F19' : '#FFF1EB',
                borderColor: currentSection === 'register' ? '#0B0F19' : '#FFD9CC',
                color: currentSection === 'register' ? '#FFFFFF' : '#C2410C',
                fontWeight: 800,
              }}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="12" y1="8" x2="12" y2="16"></line>
                  <line x1="8" y1="12" x2="16" y2="12"></line>
                </svg>
                <span>Register Squad</span>
              </div>
              <span className="nav-status-badge nav-status-alert" style={{ background: '#FF5500', color: '#FFF' }}>
                +
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelect('profile')}
              className={`dashboard-nav-btn ${currentSection === 'profile' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                  <circle cx="12" cy="7" r="4"></circle>
                </svg>
                <span>My Profile</span>
              </div>
            </button>

            <a
              href="/guidelines"
              target="_blank"
              rel="noopener noreferrer"
              className="dashboard-nav-btn"
              style={{ textDecoration: 'none' }}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>
                <span>Rules & Guidelines ↗</span>
              </div>
            </a>
          </>
        )}

        {/* State 2: Registered Squad, but Payment Pending - Only Overview, Team details, and Payment status */}
        {isBuilder && hasRegisteredSquad && !isPaymentConfirmed && (
          <>
            <button
              type="button"
              onClick={() => handleSelect('squad')}
              className={`dashboard-nav-btn ${currentSection === 'squad' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
                <span>Overview</span>
              </div>
            </button>
            <button type="button" onClick={() => handleSelect('team')} className={`dashboard-nav-btn ${currentSection === 'team' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6M17 11h6"/></svg><span>Team details</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('profile')} className={`dashboard-nav-btn ${currentSection === 'profile' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg><span>My Profile</span></div>
            </button>
            <button
              type="button"
              onClick={() => handleSelect('payment')}
              className={`dashboard-nav-btn ${currentSection === 'payment' ? 'active' : ''}`}
              style={{
                background: currentSection === 'payment' ? '#0B0F19' : '#FFF7ED',
                borderColor: currentSection === 'payment' ? '#0B0F19' : '#FED7AA',
                color: currentSection === 'payment' ? '#FFFFFF' : '#C2410C',
                fontWeight: 700,
              }}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 15h2"/>
                </svg>
                <span>Payment status</span>
              </div>
              <span className="nav-status-badge nav-status-alert" style={{ background: '#FF5500', color: '#FFF' }}>
                Pay
              </span>
            </button>
            <a
              href="/guidelines"
              target="_blank"
              rel="noopener noreferrer"
              className="dashboard-nav-btn"
              style={{ textDecoration: 'none' }}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <polyline points="14 2 14 8 20 8"></polyline>
                  <line x1="16" y1="13" x2="8" y2="13"></line>
                  <line x1="16" y1="17" x2="8" y2="17"></line>
                </svg>
                <span>Rules & Guidelines ↗</span>
              </div>
            </a>
          </>
        )}

        {/* State 3: Payment Confirmed - Full Workspace Access */}
        {isBuilder && hasRegisteredSquad && isPaymentConfirmed && (
          <>
            <button
              type="button"
              onClick={() => handleSelect('squad')}
              className={`dashboard-nav-btn ${currentSection === 'squad' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
                <span>Overview</span>
              </div>
            </button>
            <button type="button" onClick={() => handleSelect('team')} className={`dashboard-nav-btn ${currentSection === 'team' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6M17 11h6"/></svg><span>Team details</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('profile')} className={`dashboard-nav-btn ${currentSection === 'profile' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg><span>My Profile</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('payment')} className={`dashboard-nav-btn ${currentSection === 'payment' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 15h2"/></svg><span>Payment status</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('checkinPass')} className={`dashboard-nav-btn ${currentSection === 'checkinPass' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 7h3M14 7h3M7 17h3M14 17h3"/></svg><span>Pass & Food tokens</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('mentorTickets')} className={`dashboard-nav-btn ${currentSection === 'mentorTickets' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>Ask a mentor</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('credentials')} className={`dashboard-nav-btn ${currentSection === 'credentials' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg><span>Certificates & Badges</span></div>
            </button>
            <button
              type="button"
              onClick={() => handleSelect('deliverables')}
              className={`dashboard-nav-btn ${currentSection === 'deliverables' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                  <line x1="12" y1="22.08" x2="12" y2="12"></line>
                </svg>
                <span>Project submission</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => handleSelect('presentation')}
              className={`dashboard-nav-btn ${currentSection === 'presentation' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" />
                  <path d="M17.64 6.36a3 3 0 0 1 0 4.24l-.88.88-4.24-4.24.88-.88a3 3 0 0 1 4.24 0Z" />
                </svg>
                <span>Live presentation</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => handleSelect('network')}
              className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.55a11 11 0 0 1 14.08 0"></path>
                  <path d="M1.42 9a16 16 0 0 1 21.16 0"></path>
                  <path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path>
                  <line x1="12" y1="20" x2="12.01" y2="20"></line>
                </svg>
                <span>Wi-Fi & Network</span>
              </div>
            </button>
          </>
        )}

        {/* Judge workspace (Strictly for judge role only) */}
        {user?.role === 'judge' && (
          <>
            <button type="button" onClick={() => handleSelect('judge')} className={`dashboard-nav-btn ${currentSection === 'judge' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg><span>Overview</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('judgeQueue')} className={`dashboard-nav-btn ${currentSection === 'judgeQueue' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg><span>Table judging</span></div>
              <span className="nav-status-badge nav-status-count">{judgeCount}</span>
            </button>
            <button type="button" onClick={() => handleSelect('deliberation')} className={`dashboard-nav-btn ${currentSection === 'deliberation' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><polygon points="20 7 12 3 4 7 12 11 20 7"/><polyline points="4 7 4 12 12 16 20 12 20 7"/></svg><span>Final winners vote</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('presentation')} className={`dashboard-nav-btn ${currentSection === 'presentation' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" /><path d="M17.64 6.36a3 3 0 0 1 0 4.24l-.88.88-4.24-4.24.88-.88a3 3 0 0 1 4.24 0Z" /></svg><span>Live presentation</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('network')} className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg><span>Wi-Fi & Network</span></div>
            </button>
          </>
        )}

        {/* Mentor workspace (Strictly for mentor role only) */}
        {user?.role === 'mentor' && (
          <>
            <button type="button" onClick={() => handleSelect('mentor')} className={`dashboard-nav-btn ${currentSection === 'mentor' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg><span>Overview</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('mentorTeams')} className={`dashboard-nav-btn ${currentSection === 'mentorTeams' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg><span>Assigned teams</span></div>
              <span className="nav-status-badge nav-status-count">{mentorCount}</span>
            </button>
            <button type="button" onClick={() => handleSelect('mentorTickets')} className={`dashboard-nav-btn ${currentSection === 'mentorTickets' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>Help requests</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('presentation')} className={`dashboard-nav-btn ${currentSection === 'presentation' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" /><path d="M17.64 6.36a3 3 0 0 1 0 4.24l-.88.88-4.24-4.24.88-.88a3 3 0 0 1 4.24 0Z" /></svg><span>Live presentation</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('network')} className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg><span>Wi-Fi & Network</span></div>
            </button>
          </>
        )}

        {/* Volunteer workspace (Strictly for volunteer role only) */}
        {user?.role === 'volunteer' && (
          <>
            <button type="button" onClick={() => handleSelect('volunteer')} className={`dashboard-nav-btn ${currentSection === 'volunteer' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg><span>Overview</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('volunteerScan')} className={`dashboard-nav-btn ${currentSection === 'volunteerScan' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 7h3M14 7h3M7 17h3M14 17h3"/></svg><span>Scan QR pass</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('volunteerRedeem')} className={`dashboard-nav-btn ${currentSection === 'volunteerRedeem' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg><span>Food & Swag desk</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('volunteerVisitors')} className={`dashboard-nav-btn ${currentSection === 'volunteerVisitors' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/><path d="m16 11 2 2 4-4"/></svg><span>Verify visitor</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('volunteerRoster')} className={`dashboard-nav-btn ${currentSection === 'volunteerRoster' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></svg><span>Arrival roster</span></div>
              <span className="nav-status-badge nav-status-count">{volunteerCount}</span>
            </button>
            <button type="button" onClick={() => handleSelect('presentation')} className={`dashboard-nav-btn ${currentSection === 'presentation' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" /><path d="M17.64 6.36a3 3 0 0 1 0 4.24l-.88.88-4.24-4.24.88-.88a3 3 0 0 1 4.24 0Z" /></svg><span>Live presentation</span></div>
            </button>
            <button type="button" onClick={() => handleSelect('network')} className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}>
              <div className="nav-btn-content"><svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><line x1="12" y1="20" x2="12.01" y2="20"></line></svg><span>Wi-Fi & Network</span></div>
            </button>
          </>
        )}

        {user?.role === 'onboarder' && (
          <>
            <button type="button" onClick={() => handleSelect('onboarderOverview')} className={`dashboard-nav-btn ${currentSection === 'onboarderOverview' ? 'active' : ''}`}><div className="nav-btn-content"><span>Overview</span></div></button>
            <a href="/desk/consent" className="dashboard-nav-btn" style={{ textDecoration: 'none' }}>
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
                <span>Desk Consent</span>
              </div>
              <span className="nav-status-badge nav-status-live" style={{ background: '#EDE9FE', color: '#6B21A8', border: '1px solid #C4B5FD' }}>
                MINORS
              </span>
            </a>
            <button type="button" onClick={() => handleSelect('onboarder')} className={`dashboard-nav-btn ${currentSection === 'onboarder' ? 'active' : ''}`}><div className="nav-btn-content"><span>Captain accounts</span></div></button>
            <button type="button" onClick={() => handleSelect('onboarderPayments')} className={`dashboard-nav-btn ${currentSection === 'onboarderPayments' ? 'active' : ''}`}><div className="nav-btn-content"><span>Squad collection</span></div></button>
            <div className="dash-nav-group-label">Visitor desk</div>
            <button type="button" onClick={() => handleSelect('onboarderVisitors')} className={`dashboard-nav-btn ${currentSection === 'onboarderVisitors' ? 'active' : ''}`}><div className="nav-btn-content"><span>Register visitor</span></div></button>
            <button type="button" onClick={() => handleSelect('onboarderVisitorList')} className={`dashboard-nav-btn ${currentSection === 'onboarderVisitorList' ? 'active' : ''}`}><div className="nav-btn-content"><span>Visitor list</span></div></button>
            <button type="button" onClick={() => handleSelect('onboarderCollections')} className={`dashboard-nav-btn ${currentSection === 'onboarderCollections' ? 'active' : ''}`}><div className="nav-btn-content"><span>Visitor collections</span></div></button>
            <div className="dash-nav-group-label">Event floor</div>
            <button type="button" onClick={() => handleSelect('volunteerRoster')} className={`dashboard-nav-btn ${currentSection === 'volunteerRoster' ? 'active' : ''}`}><div className="nav-btn-content"><span>Arrival roster</span></div></button>
            <button type="button" onClick={() => handleSelect('presentation')} className={`dashboard-nav-btn ${currentSection === 'presentation' ? 'active' : ''}`}><div className="nav-btn-content"><span>Live presentation</span></div></button>
            <button type="button" onClick={() => handleSelect('network')} className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}><div className="nav-btn-content"><span>Wi-Fi & Network</span></div></button>
            <a href="/desk/consent" className="dashboard-nav-btn" style={{ textDecoration: 'none' }}>
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
                <span>Desk Consent</span>
              </div>
              <span className="nav-status-badge nav-status-live" style={{ background: '#EDE9FE', color: '#6B21A8', border: '1px solid #C4B5FD' }}>
                MINORS
              </span>
            </a>
          </>
        )}

        {user?.role === 'coordinator' && (
          <>
            {coordinatorCapabilities?.canManageOperations !== false && (
              <>
                <button type="button" onClick={() => handleSelect('coordinator')} className={`dashboard-nav-btn ${currentSection === 'coordinator' ? 'active' : ''}`}><div className="nav-btn-content"><span>Overview</span></div></button>
                <button type="button" onClick={() => handleSelect('coordinatorTasks')} className={`dashboard-nav-btn ${currentSection === 'coordinatorTasks' ? 'active' : ''}`}><div className="nav-btn-content"><span>My tasks</span></div></button>
                <button type="button" onClick={() => handleSelect('coordinatorIncidents')} className={`dashboard-nav-btn ${currentSection === 'coordinatorIncidents' ? 'active' : ''}`}><div className="nav-btn-content"><span>Incidents</span></div></button>
              </>
            )}
            {coordinatorCapabilities?.canManageContent && (
              <button type="button" onClick={() => handleSelect('coordinatorContent')} className={`dashboard-nav-btn ${currentSection === 'coordinatorContent' ? 'active' : ''}`}><div className="nav-btn-content"><span>Content</span></div></button>
            )}
            <div className="dash-nav-group-label">Operations oversight</div>
            <button type="button" onClick={() => handleSelect('volunteerRoster')} className={`dashboard-nav-btn ${currentSection === 'volunteerRoster' ? 'active' : ''}`}><div className="nav-btn-content"><span>Arrival roster</span></div></button>
            <button type="button" onClick={() => handleSelect('volunteerVisitors')} className={`dashboard-nav-btn ${currentSection === 'volunteerVisitors' ? 'active' : ''}`}><div className="nav-btn-content"><span>Verify visitor</span></div></button>
            <button type="button" onClick={() => handleSelect('mentorTeams')} className={`dashboard-nav-btn ${currentSection === 'mentorTeams' ? 'active' : ''}`}><div className="nav-btn-content"><span>Mentor squads</span></div></button>
            <button type="button" onClick={() => handleSelect('presentation')} className={`dashboard-nav-btn ${currentSection === 'presentation' ? 'active' : ''}`}><div className="nav-btn-content"><span>Live presentation</span></div></button>
            <button type="button" onClick={() => handleSelect('network')} className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}><div className="nav-btn-content"><span>Wi-Fi & Network</span></div></button>
            <a href="/desk/consent" className="dashboard-nav-btn" style={{ textDecoration: 'none' }}>
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
                <span>Desk Consent</span>
              </div>
              <span className="nav-status-badge nav-status-live" style={{ background: '#EDE9FE', color: '#6B21A8', border: '1px solid #C4B5FD' }}>
                MINORS
              </span>
            </a>
          </>
        )}

        {/* Admin Direct Navigation Menu (Replacing Admin Panel with Dashboard & direct menu items) */}
        {user?.role === 'admin' && (
          <>
            <div className="dash-nav-group-label">Operations</div>
            {/* 1. Dashboard (Mission Control) */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('dashboard')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && (adminSubView === 'dashboard' || !adminSubView) ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7"></rect>
                  <rect x="14" y="3" width="7" height="7"></rect>
                  <rect x="14" y="14" width="7" height="7"></rect>
                  <rect x="3" y="14" width="7" height="7"></rect>
                </svg>
                <span>Dashboard</span>
              </div>
              <span className="nav-status-badge nav-status-admin">
                HQ
              </span>
            </button>

            {/* 2. Squads */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('squads')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'squads' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                  <circle cx="9" cy="7" r="4"></circle>
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                </svg>
                <span>Squads</span>
              </div>
              <span className="nav-status-badge nav-status-count">
                {adminRegistrationCount}
              </span>
            </button>

            {/* 2b. College Leaderboard */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('leaderboard')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'leaderboard' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 20V10M12 20V4M6 20v-6"></path>
                </svg>
                <span>Leaderboard</span>
              </div>
              <span className="nav-status-badge nav-status-live" style={{ color: '#FF5500', background: '#FFF1EB', border: '1px solid #FFD9CC' }}>
                LIVE
              </span>
            </button>

            {/* 2c. Referrals & Ambassadors */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('referrals')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'referrals' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                <span>Referrals</span>
              </div>
              <span className="nav-status-badge nav-status-live" style={{ color: '#059669', background: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                PRIZES
              </span>
            </button>

            {/* 3. Users */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('users')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'users' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
                </svg>
                <span>Users</span>
              </div>
              <span className="nav-status-badge nav-status-count">
                {adminUserCount}
              </span>
            </button>

            {/* 3b. Desk Consent */}
            <a href="/desk/consent" className="dashboard-nav-btn" style={{ textDecoration: 'none' }}>
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
                <span>Desk Consent</span>
              </div>
              <span className="nav-status-badge nav-status-live" style={{ background: '#EDE9FE', color: '#6B21A8', border: '1px solid #C4B5FD' }}>
                MINORS
              </span>
            </a>

            <button
              type="button"
              onClick={() => handleAdminSubSelect('visitors')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'visitors' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
                <span>Visitors</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleAdminSubSelect('collections')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'collections' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18" /><path d="m7 16 4-5 3 3 5-7" /></svg>
                <span>Collections</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleAdminSubSelect('redemptions')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'redemptions' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>
                <span>Food & Swag Setup</span>
              </div>
            </button>

            {/* 4. Event Config */}
            <div className="dash-nav-group-label">Event setup</div>
            <button
              type="button"
              onClick={() => handleAdminSubSelect('config')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'config' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3"></circle>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                </svg>
                <span>Event Settings</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleAdminSubSelect('payments')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'payments' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 15h2"/></svg>
                <span>Payment Settings</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleAdminSubSelect('coordinatorOps')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'coordinatorOps' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                <span>Coordinator Tasks</span>
              </div>
            </button>

            {/* 5. Schedule */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('schedule')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'schedule' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
                <span>Schedule</span>
              </div>
            </button>

            {/* 6. Prizes */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('prizes')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'prizes' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="7"></circle>
                  <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline>
                </svg>
                <span>Prizes</span>
              </div>
            </button>

            {/* 7. Sponsors */}
            <div className="dash-nav-group-label">Content & communication</div>
            <button
              type="button"
              onClick={() => handleAdminSubSelect('sponsors')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'sponsors' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                </svg>
                <span>Sponsors</span>
              </div>
            </button>

            {/* 8. Rules */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('rules')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'rules' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
                </svg>
                <span>Rules</span>
              </div>
            </button>

            {/* 9. Announcements */}
            <button
              type="button"
              onClick={() => handleAdminSubSelect('announcements')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'announcements' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                  <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                </svg>
                <span>Announcements</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleAdminSubSelect('feedback')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'feedback' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
                  <path d="M8 10h8M8 14h5" />
                </svg>
                <span>Feedback Inbox</span>
              </div>
            </button>

            <button type="button" onClick={() => handleAdminSubSelect('conduct')} className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'conduct' ? 'active' : ''}`}>
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 5h6" />
                  <path d="M9 3h6a2 2 0 0 1 2 2v1h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2V5a2 2 0 0 1 2-2Z" />
                  <path d="m8 14 2 2 5-5" />
                </svg>
                <span>Conduct Evaluation</span>
              </div>
            </button>
            {/* 10. Judging & Finale */}
            <div className="dash-nav-group-label">Judging & Finale</div>
            <button
              type="button"
              onClick={() => handleAdminSubSelect('deliberation')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'deliberation' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><polygon points="20 7 12 3 4 7 12 11 20 7"/><polyline points="4 7 4 12 12 16 20 12 20 7"/></svg>
                <span>Jury Rounds & Winners</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => handleAdminSubSelect('credentials')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'credentials' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>
                <span>Issue Certificates</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => handleAdminSubSelect('presentation')}
              className={`dashboard-nav-btn ${currentSection === 'admin' && adminSubView === 'presentation' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 12-8.5 8.5c-.83.83-2.17.83-3 0 0 0 0 0 0 0a2.12 2.12 0 0 1 0-3L12 9" />
                  <path d="M17.64 6.36a3 3 0 0 1 0 4.24l-.88.88-4.24-4.24.88-.88a3 3 0 0 1 4.24 0Z" />
                </svg>
                <span>Stage presentations</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelect('network')}
              className={`dashboard-nav-btn ${currentSection === 'network' ? 'active' : ''}`}
            >
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.55a11 11 0 0 1 14.08 0"></path>
                  <path d="M1.42 9a16 16 0 0 1 21.16 0"></path>
                  <path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path>
                  <line x1="12" y1="20" x2="12.01" y2="20"></line>
                </svg>
                <span>Wi-Fi & Network</span>
              </div>
            </button>
          </>
        )}
        {user && user.role !== 'admin' && (
          <>
            <div className="dash-nav-group-label">Feedback & support</div>
            <a className="dashboard-nav-btn" href="/event-feedback">
              <div className="nav-btn-content">
                <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
                  <path d="M8 10h8M8 14h5" />
                </svg>
                <span>Share Feedback</span>
              </div>
            </a>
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
