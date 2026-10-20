import React from 'react';
import type { AuthUser, TeamData, DashboardTab } from './types';

interface DashboardSidebarProps {
  user: AuthUser | null;
  team: TeamData | null;
  activeTab: DashboardTab;
  setActiveTab: (tab: DashboardTab) => void;
  judgeCount: number;
  onLogout: () => void;
}

export default function DashboardSidebar({
  user,
  team,
  activeTab,
  setActiveTab,
  judgeCount,
  mentorCount = 0,
  volunteerCount = 0,
  onLogout,
}: DashboardSidebarProps & { mentorCount?: number; volunteerCount?: number }) {
  const roleStyles: Record<string, { bg: string; text: string; border: string }> = {
    admin: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
    judge: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    mentor: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
    captain: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    participant: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
    volunteer: { bg: '#F3E8FF', text: '#9333EA', border: '#D8B4FE' },
  };

  const currentRoleStyle = roleStyles[user?.role || 'participant'] || roleStyles.participant;

  return (
    <aside className="dash-sidebar">
      {/* Top Header Row in Sidebar */}
      <div className="dash-sidebar-header">
        {/* User Identity */}
        <div className="dash-user-card">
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
                {user?.role || 'builder'}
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
        {/* Squad Hub (Only for captain and participant) */}
        {(user?.role === 'captain' || user?.role === 'participant') && (
          <button
            type="button"
            onClick={() => setActiveTab('squad')}
            className={`dashboard-nav-btn ${activeTab === 'squad' ? 'active' : ''}`}
          >
            <div className="nav-btn-content">
              <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
              <span>Squad Hub</span>
            </div>
            {team && (
              <span className="nav-status-badge nav-status-active">
                ✓
              </span>
            )}
          </button>
        )}

        {/* Register Squad (Only for captain or participant who does not have a squad yet) */}
        {(user?.role === 'captain' || user?.role === 'participant') && !team && (
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`dashboard-nav-btn ${activeTab === 'register' ? 'active' : ''}`}
          >
            <div className="nav-btn-content">
              <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="16"></line>
                <line x1="8" y1="12" x2="16" y2="12"></line>
              </svg>
              <span>Register Squad</span>
            </div>
            <span className="nav-status-badge nav-status-alert">
              +
            </span>
          </button>
        )}

        {/* Judge Suite (Strictly for judge role only) */}
        {user?.role === 'judge' && (
          <button
            type="button"
            onClick={() => setActiveTab('judge')}
            className={`dashboard-nav-btn ${activeTab === 'judge' ? 'active' : ''}`}
          >
            <div className="nav-btn-content">
              <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
              </svg>
              <span>Judge Suite</span>
            </div>
            <span className="nav-status-badge nav-status-count">
              {judgeCount}
            </span>
          </button>
        )}

        {/* Mentor Desk (Strictly for mentor role only) */}
        {user?.role === 'mentor' && (
          <button
            type="button"
            onClick={() => setActiveTab('mentor')}
            className={`dashboard-nav-btn ${activeTab === 'mentor' ? 'active' : ''}`}
          >
            <div className="nav-btn-content">
              <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
              <span>Mentor Desk</span>
            </div>
            <span className="nav-status-badge" style={{ background: '#FEF3C7', color: '#D97706', border: '1px solid #FDE68A' }}>
              {mentorCount || 'Hub'}
            </span>
          </button>
        )}

        {/* Volunteer Ops (Strictly for volunteer role only) */}
        {user?.role === 'volunteer' && (
          <button
            type="button"
            onClick={() => setActiveTab('volunteer')}
            className={`dashboard-nav-btn ${activeTab === 'volunteer' ? 'active' : ''}`}
          >
            <div className="nav-btn-content">
              <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 11l3 3L22 4"></path>
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
              </svg>
              <span>Volunteer Ops</span>
            </div>
            <span className="nav-status-badge" style={{ background: '#F3E8FF', color: '#9333EA', border: '1px solid #D8B4FE' }}>
              {volunteerCount ? `${volunteerCount}` : 'Desk'}
            </span>
          </button>
        )}

        {/* Admin Panel (Strictly for admin role only) */}
        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`dashboard-nav-btn ${activeTab === 'admin' ? 'active' : ''}`}
          >
            <div className="nav-btn-content">
              <svg className="nav-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
              <span>Admin Panel</span>
            </div>
            <span className="nav-status-badge nav-status-admin">
              Admin
            </span>
          </button>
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
