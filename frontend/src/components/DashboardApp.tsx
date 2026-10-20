import React, { useState, useEffect } from 'react';
import RegistrationForm from './RegistrationForm';
import type {
  AuthUser,
  TeamData,
  DashboardTab,
  StatusNotification,
  MentorTeam,
  VolunteerParticipant,
} from './dashboard/types';
import DashboardSidebar from './dashboard/DashboardSidebar';
import DashboardHeader from './dashboard/DashboardHeader';
import SquadHubTab from './dashboard/tabs/SquadHubTab';
import JudgeTab from './dashboard/tabs/JudgeTab';
import MentorTab from './dashboard/tabs/MentorTab';
import VolunteerTab from './dashboard/tabs/VolunteerTab';
import AdminTab from './dashboard/tabs/AdminTab';
import './dashboard/dashboard.css';

export const ROLE_ALLOWED_TABS: Record<string, DashboardTab[]> = {
  captain: ['squad', 'register'],
  participant: ['squad', 'register'],
  judge: ['judge'],
  mentor: ['mentor'],
  volunteer: ['volunteer'],
  admin: ['admin'],
};

export const getDefaultTabForRole = (role?: string): DashboardTab => {
  if (role === 'judge') return 'judge';
  if (role === 'mentor') return 'mentor';
  if (role === 'volunteer') return 'volunteer';
  if (role === 'admin') return 'admin';
  return 'squad';
};

export const isTabAllowedForRole = (role?: string, tab?: DashboardTab): boolean => {
  const effectiveRole = role || 'participant';
  const allowed = ROLE_ALLOWED_TABS[effectiveRole] || ['squad'];
  return !!tab && allowed.includes(tab);
};

export default function DashboardApp() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>('squad');
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<TeamData | null>(null);
  const [judgeTeams, setJudgeTeams] = useState<any[]>([]);
  const [mentorTeams, setMentorTeams] = useState<MentorTeam[]>([]);
  const [volunteerParticipants, setVolunteerParticipants] = useState<VolunteerParticipant[]>([]);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [adminRegistrations, setAdminRegistrations] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<StatusNotification | null>(null);

  // Deliverables submission state
  const [subTitle, setSubTitle] = useState('');
  const [subSummary, setSubSummary] = useState('');
  const [subGithub, setSubGithub] = useState('');
  const [subDemoVideo, setSubDemoVideo] = useState('');
  const [subLiveDemo, setSubLiveDemo] = useState('');
  const [subTechStack, setSubTechStack] = useState('');
  const [submittingProject, setSubmittingProject] = useState(false);

  // Judge scoring state
  const [evaluatingTeamId, setEvaluatingTeamId] = useState<string | null>(null);
  const [scoreInnov, setScoreInnov] = useState<number>(20);
  const [scoreFeas, setScoreFeas] = useState<number>(20);
  const [scoreImpact, setScoreImpact] = useState<number>(20);
  const [scorePres, setScorePres] = useState<number>(20);
  const [evalFeedback, setEvalFeedback] = useState('');
  const [savingScore, setSavingScore] = useState(false);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    (import.meta as any).env?.PUBLIC_API_URL ||
    'http://localhost:8787';

  useEffect(() => {
    const storedToken = localStorage.getItem('vayuthon_token');
    const storedUser = localStorage.getItem('vayuthon_user');

    if (!storedToken) {
      window.location.href = '/login';
      return;
    }

    setToken(storedToken);

    let initialRole = 'participant';
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        setUser(u);
        initialRole = u.role || 'participant';
      } catch (e) {}
    }

    const defaultRoleTab = getDefaultTabForRole(initialRole);
    let targetTab: DashboardTab = defaultRoleTab;

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const hash = window.location.hash.replace('#', '') as DashboardTab;
      if ((urlParams.get('action') === 'register' || hash === 'register') && isTabAllowedForRole(initialRole, 'register')) {
        targetTab = 'register';
      } else if (hash && isTabAllowedForRole(initialRole, hash)) {
        targetTab = hash;
      }
    } catch (e) {}

    setActiveTab(targetTab);
    if (window.location.hash !== `#${targetTab}`) {
      window.location.hash = targetTab;
    }

    const handleSwitchTab = (e: any) => {
      const requested = e.detail as DashboardTab;
      const currentRole = user?.role || initialRole;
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
      const hash = window.location.hash.replace('#', '') as DashboardTab;
      const currentRole = user?.role || initialRole;
      if (isTabAllowedForRole(currentRole, hash)) {
        setActiveTab(hash);
      } else {
        const fallback = getDefaultTabForRole(currentRole);
        setActiveTab(fallback);
        window.location.hash = fallback;
      }
    };

    window.addEventListener('vayuthon:switch-tab', handleSwitchTab);
    window.addEventListener('hashchange', handleHashChange);

    fetchMe(storedToken);

    return () => {
      window.removeEventListener('vayuthon:switch-tab', handleSwitchTab);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  // Synchronize active tab, user, and team state to the header dropdown
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('vayuthon:sync-dashboard', {
        detail: {
          activeTab,
          user,
          team,
          judgeCount: judgeTeams.length,
          mentorCount: mentorTeams.length,
          volunteerCount: volunteerParticipants.length,
        },
      })
    );
  }, [activeTab, user, team, judgeTeams.length, mentorTeams.length, volunteerParticipants.length]);

  const fetchMe = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/auth/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error('Session invalid');
      const data = await res.json();
      const confirmedUser: AuthUser = data.user;
      setUser(confirmedUser);
      localStorage.setItem('vayuthon_user', JSON.stringify(confirmedUser));

      // Re-verify that current activeTab is permitted for this confirmed user role
      setActiveTab((prevTab) => {
        if (!isTabAllowedForRole(confirmedUser.role, prevTab)) {
          const properTab = getDefaultTabForRole(confirmedUser.role);
          window.location.hash = properTab;
          return properTab;
        }
        return prevTab;
      });

      // Strictly query only role-authorized APIs
      if (confirmedUser.role === 'judge') {
        fetchJudgeTeams(authToken);
      } else if (confirmedUser.role === 'mentor') {
        fetchMentorTeams(authToken);
      } else if (confirmedUser.role === 'volunteer') {
        fetchVolunteerRoster(authToken);
      } else if (confirmedUser.role === 'admin') {
        fetchAdminUsers(authToken);
        fetchAdminRegistrations(authToken);
      } else if (confirmedUser.role === 'captain' || confirmedUser.role === 'participant') {
        fetchMyTeam(authToken);
      }
    } catch (e) {
      localStorage.removeItem('vayuthon_token');
      localStorage.removeItem('vayuthon_user');
      window.location.href = '/login';
    } finally {
      setLoading(false);
    }
  };

  const fetchMyTeam = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/squad/my-team`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setTeam(data.team);
        if (data.team.submission) {
          setSubTitle(data.team.submission.title || '');
          setSubSummary(data.team.submission.summary || '');
          setSubGithub(data.team.submission.github_url || '');
          setSubDemoVideo(data.team.submission.demo_video_url || '');
          setSubLiveDemo(data.team.submission.live_demo_url || '');
          setSubTechStack((data.team.submission.tech_stack || []).join(', '));
        } else {
          setSubTitle(data.team.problemStatementTitle || '');
        }
      }
    } catch (e) {}
  };

  const fetchJudgeTeams = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/judge/teams`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setJudgeTeams(data.teams || []);
      }
    } catch (e) {}
  };

  const fetchAdminUsers = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/admin/users`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAdminUsers(data.users || []);
      }
    } catch (e) {}
  };

  const fetchAdminRegistrations = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/admin/registrations`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAdminRegistrations(data.teams || []);
      }
    } catch (e) {}
  };

  const fetchMentorTeams = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/mentor/teams`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMentorTeams(data.teams || []);
      }
    } catch (e) {}
  };

  const fetchVolunteerRoster = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/volunteer/roster`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setVolunteerParticipants(data.participants || []);
      }
    } catch (e) {}
  };

  const handleToggleVolunteerCheckIn = async (participantId: string, checkedIn: boolean) => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBase}/api/volunteer/checkin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ participantId, checkedIn }),
      });
      if (res.ok) {
        fetchVolunteerRoster(token);
        setStatusMsg({
          type: 'success',
          text: checkedIn ? 'Participant marked as checked in successfully!' : 'Check-in undone successfully.',
        });
      }
    } catch (e) {}
  };

  const handleLogout = () => {
    localStorage.removeItem('vayuthon_token');
    localStorage.removeItem('vayuthon_user');
    window.location.href = '/login';
  };

  const handleSubmitProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !token) return;
    setStatusMsg(null);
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
          githubUrl: subGithub.trim(),
          demoVideoUrl: subDemoVideo.trim() || undefined,
          liveDemoUrl: subLiveDemo.trim() || undefined,
          techStack: techArray,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit deliverables');
      }

      setStatusMsg({ type: 'success', text: 'Project deliverables submitted successfully!' });
      fetchMyTeam(token);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Submission error' });
    } finally {
      setSubmittingProject(false);
    }
  };

  const handleSaveEvaluation = async (teamId: string) => {
    if (!token) return;
    setSavingScore(true);
    setStatusMsg(null);

    try {
      const res = await fetch(`${apiBase}/api/judge/evaluate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          teamId,
          scoreInnovation: Number(scoreInnov),
          scoreFeasibility: Number(scoreFeas),
          scoreImpact: Number(scoreImpact),
          scorePresentation: Number(scorePres),
          privateFeedback: evalFeedback.trim() || undefined,
          status: 'submitted',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save evaluation');
      }

      setStatusMsg({ type: 'success', text: `Scorecard saved! Total Score: ${data.evaluation.total_score}/100` });
      setEvaluatingTeamId(null);
      fetchJudgeTeams(token);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message || 'Evaluation error' });
    } finally {
      setSavingScore(false);
    }
  };

  const handleRoleChange = async (targetUserId: string, newRole: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/users/${targetUserId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ role: newRole }),
      });

      if (res.ok) {
        setStatusMsg({ type: 'success', text: `Role updated to ${newRole}` });
        fetchAdminUsers(token);
      }
    } catch (e) {}
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '80px 20px', fontFamily: "'Fira Code', monospace" }}>
        <div style={{ fontSize: '16px', fontWeight: 700, color: '#0B0F19' }}>INITIALIZING VAYUTHON PORTAL...</div>
        <p style={{ color: '#64748B', fontSize: '13px', marginTop: '8px' }}>Verifying authenticated session credentials</p>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', maxWidth: '100%' }}>
      {/* Alert Notification */}
      {statusMsg && (
        <div style={{
          background: statusMsg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1px solid ${statusMsg.type === 'success' ? '#10B981' : '#EF4444'}`,
          borderRadius: '12px',
          padding: '12px 18px',
          fontSize: '13.5px',
          color: statusMsg.type === 'success' ? '#065F46' : '#B91C1C',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          boxShadow: '3px 3px 0 #0B0F19',
        }}>
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '14px', color: 'inherit' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Container Layout */}
      <div className="dash-container">
        {/* Modular Left Sticky Sidebar */}
        <DashboardSidebar
          user={user}
          team={team}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          judgeCount={judgeTeams.length}
          mentorCount={mentorTeams.length}
          volunteerCount={volunteerParticipants.length}
          onLogout={handleLogout}
        />

        {/* Right Main Area */}
        <main className="dash-main-area">
          <DashboardHeader activeTab={activeTab} team={team} />

          {/* TAB 1: SQUAD HUB (Strictly captain & participant) */}
          {activeTab === 'squad' && (user?.role === 'captain' || user?.role === 'participant') && (
            <SquadHubTab
              user={user}
              team={team}
              onGoToRegister={() => setActiveTab('register')}
              subTitle={subTitle}
              setSubTitle={setSubTitle}
              subSummary={subSummary}
              setSubSummary={setSubSummary}
              subGithub={subGithub}
              setSubGithub={setSubGithub}
              subDemoVideo={subDemoVideo}
              setSubDemoVideo={setSubDemoVideo}
              subLiveDemo={subLiveDemo}
              setSubLiveDemo={setSubLiveDemo}
              subTechStack={subTechStack}
              setSubTechStack={setSubTechStack}
              submittingProject={submittingProject}
              onSubmitProject={handleSubmitProject}
            />
          )}

          {/* TAB 2: REGISTER SQUAD (Strictly captain & participant) */}
          {activeTab === 'register' && (user?.role === 'captain' || user?.role === 'participant') && (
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
                  <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '22px', fontWeight: 800, marginBottom: '8px' }}>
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
                    college: user?.organization,
                  }}
                  isInsideDashboard={true}
                  onSuccess={(newTeamData) => {
                    setStatusMsg({ type: 'success', text: `Squad "${newTeamData.teamName || 'Your squad'}" registered successfully!` });
                    if (token) fetchMyTeam(token);
                    setActiveTab('squad');
                  }}
                />
              )}
            </div>
          )}

          {/* TAB 3: JUDGE SUITE (Strictly judge) */}
          {activeTab === 'judge' && user?.role === 'judge' && (
            <JudgeTab
              judgeTeams={judgeTeams}
              evaluatingTeamId={evaluatingTeamId}
              setEvaluatingTeamId={setEvaluatingTeamId}
              scoreInnov={scoreInnov}
              setScoreInnov={setScoreInnov}
              scoreFeas={scoreFeas}
              setScoreFeas={setScoreFeas}
              scoreImpact={scoreImpact}
              setScoreImpact={setScoreImpact}
              scorePres={scorePres}
              setScorePres={setScorePres}
              evalFeedback={evalFeedback}
              setEvalFeedback={setEvalFeedback}
              savingScore={savingScore}
              onSaveEvaluation={handleSaveEvaluation}
            />
          )}

          {/* TAB 4: MENTOR DESK (Strictly mentor) */}
          {activeTab === 'mentor' && user?.role === 'mentor' && (
            <MentorTab
              teams={mentorTeams}
            />
          )}

          {/* TAB 5: VOLUNTEER OPS (Strictly volunteer) */}
          {activeTab === 'volunteer' && user?.role === 'volunteer' && (
            <VolunteerTab
              participants={volunteerParticipants}
              onToggleCheckIn={handleToggleVolunteerCheckIn}
            />
          )}

          {/* TAB 6: ADMIN PANEL & OPERATIONS CONSOLE (Strictly admin) */}
          {activeTab === 'admin' && user?.role === 'admin' && (
            <AdminTab
              adminUsers={adminUsers}
              adminRegistrations={adminRegistrations}
              onRoleChange={handleRoleChange}
              onRefresh={() => {
                if (token) {
                  fetchAdminUsers(token);
                  fetchAdminRegistrations(token);
                }
              }}
              token={token}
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
              <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '20px', fontWeight: 800, color: '#991B1B', marginBottom: '8px' }}>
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
        </main>
      </div>
    </div>
  );
}
