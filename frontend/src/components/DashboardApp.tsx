import React, { useState, useEffect } from 'react';

interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: 'admin' | 'judge' | 'mentor' | 'captain' | 'participant' | 'volunteer';
  phone?: string;
  organization?: string;
}

interface TeamData {
  id: string;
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
  hardwareDetails?: string;
  safetyClearanceRequired?: boolean;
  safetyCleared?: boolean;
  participants: Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    college: string;
    degree: string;
    graduationYear: number;
    isCaptain: boolean;
    checkedInAt?: string | null;
  }>;
  payment?: {
    orderId: string;
    provider: string;
    amount: number;
    status: string;
    receipt: string;
    verifiedAt?: string;
  } | null;
  submission?: {
    id: string;
    title: string;
    summary: string;
    github_url: string;
    demo_video_url?: string;
    live_demo_url?: string;
    pitch_deck_url?: string;
    tech_stack: string[];
    status: string;
    submitted_at: string;
  } | null;
}

export default function DashboardApp() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'squad' | 'judge' | 'admin'>('squad');
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState<TeamData | null>(null);
  const [judgeTeams, setJudgeTeams] = useState<any[]>([]);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

  const apiBase = (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) || 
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
    if (storedUser) {
      try {
        const u = JSON.parse(storedUser);
        setUser(u);
        if (u.role === 'judge') setActiveTab('judge');
        else if (u.role === 'admin') setActiveTab('admin');
        else setActiveTab('squad');
      } catch (e) {}
    }

    // Verify session from backend
    fetchMe(storedToken);
  }, []);

  const fetchMe = async (authToken: string) => {
    try {
      const res = await fetch(`${apiBase}/api/auth/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error('Session invalid');
      const data = await res.json();
      setUser(data.user);
      localStorage.setItem('vayuthon_user', JSON.stringify(data.user));

      // Load initial data based on role
      if (data.user.role === 'judge' || data.user.role === 'admin') {
        fetchJudgeTeams(authToken);
      }
      if (data.user.role === 'admin') {
        fetchAdminUsers(authToken);
      }
      fetchMyTeam(authToken);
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

  const roleColors: Record<string, { bg: string; text: string; border: string }> = {
    admin: { bg: '#FEF2F2', text: '#DC2626', border: '#FCA5A5' },
    judge: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    mentor: { bg: '#ECFDF5', text: '#059669', border: '#6EE7B7' },
    captain: { bg: '#FFF1EB', text: '#FF5500', border: '#FDBA74' },
    participant: { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' },
    volunteer: { bg: '#FDF4FF', text: '#C026D3', border: '#F0ABFC' },
  };

  const currentRoleStyle = roleColors[user?.role || 'participant'] || roleColors.participant;

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto' }}>
      {/* Top Profile & Navigation Header */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 28px',
        boxShadow: '4px 4px 0 #0B0F19',
        marginBottom: '26px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            width: '46px',
            height: '46px',
            borderRadius: '10px',
            background: '#0B0F19',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'Syne', sans-serif",
            fontWeight: 800,
            fontSize: '18px',
          }}>
            {user?.fullName?.charAt(0) || 'B'}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, fontFamily: "'Syne', sans-serif", color: '#0B0F19' }}>
                {user?.fullName}
              </h2>
              <span style={{
                fontSize: '10px',
                fontWeight: 800,
                fontFamily: "'Fira Code', monospace",
                textTransform: 'uppercase',
                padding: '2px 8px',
                borderRadius: '6px',
                background: currentRoleStyle.bg,
                color: currentRoleStyle.text,
                border: `1px solid ${currentRoleStyle.border}`,
              }}>
                {user?.role}
              </span>
            </div>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B', fontFamily: "'Fira Code', monospace" }}>
              {user?.email} {user?.organization ? `• ${user.organization}` : ''}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#0B0F19',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: "'Plus Jakarta Sans', sans-serif",
            }}
          >
            Sign Out
          </button>
        </div>
      </div>

      {/* Role View Switcher Tabs (For Admin or Cross-Role Views) */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '24px',
        borderBottom: '2px solid #E2E8F0',
        paddingBottom: '12px',
        overflowX: 'auto',
      }}>
        <button
          type="button"
          onClick={() => setActiveTab('squad')}
          style={{
            padding: '8px 18px',
            borderRadius: '8px',
            border: activeTab === 'squad' ? '1px solid #0B0F19' : '1px solid transparent',
            background: activeTab === 'squad' ? '#0B0F19' : 'transparent',
            color: activeTab === 'squad' ? '#FFFFFF' : '#475569',
            fontWeight: 700,
            fontSize: '13px',
            cursor: 'pointer',
            boxShadow: activeTab === 'squad' ? '2px 2px 0 #FF5500' : 'none',
          }}
        >
          My Squad Hub
        </button>

        {(user?.role === 'judge' || user?.role === 'admin') && (
          <button
            type="button"
            onClick={() => { setActiveTab('judge'); if (token) fetchJudgeTeams(token); }}
            style={{
              padding: '8px 18px',
              borderRadius: '8px',
              border: activeTab === 'judge' ? '1px solid #0B0F19' : '1px solid transparent',
              background: activeTab === 'judge' ? '#0B0F19' : 'transparent',
              color: activeTab === 'judge' ? '#FFFFFF' : '#475569',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              boxShadow: activeTab === 'judge' ? '2px 2px 0 #4F46E5' : 'none',
            }}
          >
            Judge Evaluation Suite ({judgeTeams.length})
          </button>
        )}

        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={() => { setActiveTab('admin'); if (token) fetchAdminUsers(token); }}
            style={{
              padding: '8px 18px',
              borderRadius: '8px',
              border: activeTab === 'admin' ? '1px solid #0B0F19' : '1px solid transparent',
              background: activeTab === 'admin' ? '#0B0F19' : 'transparent',
              color: activeTab === 'admin' ? '#FFFFFF' : '#475569',
              fontWeight: 700,
              fontSize: '13px',
              cursor: 'pointer',
              boxShadow: activeTab === 'admin' ? '2px 2px 0 #DC2626' : 'none',
            }}
          >
            Operations & Role Manager
          </button>
        )}
      </div>

      {statusMsg && (
        <div style={{
          background: statusMsg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1px solid ${statusMsg.type === 'success' ? '#34D399' : '#F87171'}`,
          borderRadius: '8px',
          padding: '12px 16px',
          fontSize: '13px',
          color: statusMsg.type === 'success' ? '#065F46' : '#B91C1C',
          marginBottom: '24px',
        }}>
          {statusMsg.text}
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: SQUAD HUB (CAPTAIN / BUILDER) */}
      {/* ===================================================================== */}
      {activeTab === 'squad' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {!team ? (
            <div style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '16px',
              padding: '40px',
              textAlign: 'center',
              boxShadow: '4px 4px 0 #0B0F19',
            }}>
              <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '20px', marginBottom: '10px' }}>
                No Squad Registered Under This Account
              </h3>
              <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '500px', margin: '0 auto 24px' }}>
                If you registered as a squad captain with <strong>{user?.email}</strong>, your team will appear here automatically. Otherwise, register your squad now!
              </p>
              <a href="/register" className="btn-builder-orange">
                Register Your Squad Now
              </a>
            </div>
          ) : (
            <>
              {/* Squad Status Overview */}
              <div style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '16px',
                padding: '28px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
                  <div>
                    <span style={{
                      fontFamily: "'Fira Code', monospace",
                      fontSize: '11px',
                      color: '#64748B',
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                    }}>
                      // REGISTERED SQUAD
                    </span>
                    <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: '26px', fontWeight: 800, margin: '4px 0 10px', color: '#0B0F19' }}>
                      {team.teamName}
                    </h1>
                    <p style={{ margin: 0, fontSize: '14px', color: '#334155', maxWidth: '650px' }}>
                      <strong>Challenge:</strong> {team.problemStatementTitle}
                    </p>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                    <span style={{
                      fontFamily: "'Fira Code', monospace",
                      fontWeight: 800,
                      fontSize: '12px',
                      padding: '4px 12px',
                      borderRadius: '8px',
                      background: team.status === 'confirmed' ? '#DCFCE7' : '#FEF3C7',
                      color: team.status === 'confirmed' ? '#15803D' : '#B45309',
                      border: `1px solid ${team.status === 'confirmed' ? '#86EFAC' : '#FDE68A'}`,
                    }}>
                      STATUS: {team.status.toUpperCase()}
                    </span>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background: '#F1F5F9',
                      color: '#475569',
                      border: '1px solid #CBD5E1',
                    }}>
                      MEDIUM: {team.solutionMedium.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Payment Badge info */}
                {team.payment && (
                  <div style={{
                    marginTop: '20px',
                    padding: '12px 16px',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                    fontSize: '12px',
                    fontFamily: "'Fira Code', monospace",
                  }}>
                    <span>RECEIPT: <strong>{team.payment.receipt}</strong></span>
                    <span>AMOUNT: <strong>₹{team.payment.amount}</strong></span>
                    <span>GATEWAY: <strong>{team.payment.provider.toUpperCase()}</strong></span>
                    <span style={{ color: '#10B981', fontWeight: 700 }}>PAYMENT VERIFIED ✓</span>
                  </div>
                )}
              </div>

              {/* Squad Roster */}
              <div style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '16px',
                padding: '24px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}>
                <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, marginBottom: '16px' }}>
                  Squad Roster ({team.participants?.length || 0} Members)
                </h3>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#64748B' }}>
                        <th style={{ padding: '10px 14px' }}>MEMBER</th>
                        <th style={{ padding: '10px 14px' }}>ROLE</th>
                        <th style={{ padding: '10px 14px' }}>COLLEGE & DEGREE</th>
                        <th style={{ padding: '10px 14px' }}>EMAIL & CONTACT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {team.participants?.map((p) => (
                        <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0B0F19' }}>
                            {p.name}
                          </td>
                          <td style={{ padding: '12px 14px' }}>
                            {p.isCaptain ? (
                              <span style={{ fontSize: '11px', fontWeight: 800, background: '#FFF1EB', color: '#FF5500', padding: '2px 8px', borderRadius: '4px', border: '1px solid #FFD8CC' }}>
                                ★ CAPTAIN
                              </span>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#64748B' }}>BUILDER</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 14px', color: '#475569' }}>
                            {p.college} ({p.degree})
                          </td>
                          <td style={{ padding: '12px 14px', fontFamily: "'Fira Code', monospace", fontSize: '12px', color: '#64748B' }}>
                            {p.email} • {p.phone}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Project Deliverables Submission Center */}
              <div style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '16px',
                padding: '28px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <div>
                    <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#FF5500', fontWeight: 700 }}>
                      // PHASE 2 DELIVERABLES
                    </span>
                    <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '20px', fontWeight: 800, margin: '2px 0 0' }}>
                      Project Deliverables & Repository
                    </h3>
                  </div>
                  {team.submission && (
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      background: '#ECFDF5',
                      color: '#059669',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      border: '1px solid #6EE7B7',
                      fontFamily: "'Fira Code', monospace",
                    }}>
                      ✓ DELIVERABLES SUBMITTED
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmitProject} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                      PROJECT TITLE
                    </label>
                    <input
                      type="text"
                      required
                      value={subTitle}
                      onChange={(e) => setSubTitle(e.target.value)}
                      placeholder="e.g. AeroTelemetry: Real-time Agricultural Drone Mesh"
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                      SUMMARY & PROBLEM SOLVED (MIN 10 CHARS)
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={subSummary}
                      onChange={(e) => setSubSummary(e.target.value)}
                      placeholder="Describe what your squad built, how it works, and key innovations..."
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px', fontFamily: 'inherit' }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                        GITHUB REPOSITORY URL *
                      </label>
                      <input
                        type="url"
                        required
                        value={subGithub}
                        onChange={(e) => setSubGithub(e.target.value)}
                        placeholder="https://github.com/your-username/your-repo"
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                        DEMO VIDEO URL (YOUTUBE / LOOM / DRIVE)
                      </label>
                      <input
                        type="url"
                        value={subDemoVideo}
                        onChange={(e) => setSubDemoVideo(e.target.value)}
                        placeholder="https://youtu.be/..."
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                        LIVE DEPLOYED DEMO URL (OPTIONAL)
                      </label>
                      <input
                        type="url"
                        value={subLiveDemo}
                        onChange={(e) => setSubLiveDemo(e.target.value)}
                        placeholder="https://yourproject.pages.dev"
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                        TECH STACK TAGS (COMMA SEPARATED)
                      </label>
                      <input
                        type="text"
                        value={subTechStack}
                        onChange={(e) => setSubTechStack(e.target.value)}
                        placeholder="React, Astro, ESP32, Python, PyTorch"
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submittingProject}
                    className="btn-builder"
                    style={{ alignSelf: 'flex-start', padding: '12px 24px', cursor: submittingProject ? 'not-allowed' : 'pointer' }}
                  >
                    {submittingProject ? 'Submitting Deliverables...' : (team.submission ? 'Update Project Deliverables' : 'Submit Project for Evaluation')}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: JUDGE EVALUATION SUITE */}
      {/* ===================================================================== */}
      {activeTab === 'judge' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px 28px',
            boxShadow: '4px 4px 0 #0B0F19',
          }}>
            <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#4F46E5', fontWeight: 700 }}>
              // EVALUATOR CONSOLE
            </span>
            <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '22px', fontWeight: 800, margin: '4px 0 10px' }}>
              Squad Evaluation & Rubric Scorecard
            </h2>
            <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
              Review project submissions, inspect GitHub repositories and demo videos, and submit scores across 4 standardized 25-point rubrics.
            </p>
          </div>

          {judgeTeams.length === 0 ? (
            <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '40px', textAlign: 'center' }}>
              <p style={{ color: '#64748B' }}>No confirmed squads available for evaluation currently.</p>
            </div>
          ) : (
            judgeTeams.map((t) => (
              <div key={t.id} style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '16px',
                padding: '24px',
                boxShadow: '3px 3px 0 #0B0F19',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
                  <div>
                    <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, margin: 0 }}>
                      {t.teamName}
                    </h3>
                    <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#475569' }}>
                      <strong>Challenge:</strong> {t.problemStatement}
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: '#F1F5F9', border: '1px solid #CBD5E1' }}>
                      {t.medium.toUpperCase()}
                    </span>
                    {t.myEvaluation ? (
                      <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 10px', borderRadius: '6px', background: '#DCFCE7', color: '#15803D', border: '1px solid #86EFAC', fontFamily: "'Fira Code', monospace" }}>
                        SCORED: {t.myEvaluation.total_score}/100
                      </span>
                    ) : (
                      <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 10px', borderRadius: '6px', background: '#FEF3C7', color: '#B45309', border: '1px solid #FDE68A', fontFamily: "'Fira Code', monospace" }}>
                        PENDING EVALUATION
                      </span>
                    )}
                  </div>
                </div>

                {/* Submission Links */}
                {t.submission ? (
                  <div style={{ marginTop: '16px', padding: '12px 14px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', fontSize: '13px' }}>
                    <div style={{ fontWeight: 700, marginBottom: '6px', color: '#0B0F19' }}>
                      Project: {t.submission.title}
                    </div>
                    <p style={{ margin: '0 0 10px', color: '#475569', fontSize: '12px' }}>{t.submission.summary}</p>
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      {t.submission.github_url && (
                        <a href={t.submission.github_url} target="_blank" rel="noopener noreferrer" style={{ color: '#4F46E5', fontWeight: 700, textDecoration: 'none', fontSize: '12px' }}>
                          ↗ GitHub Repo
                        </a>
                      )}
                      {t.submission.demo_video_url && (
                        <a href={t.submission.demo_video_url} target="_blank" rel="noopener noreferrer" style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'none', fontSize: '12px' }}>
                          ↗ Demo Video
                        </a>
                      )}
                      {t.submission.live_demo_url && (
                        <a href={t.submission.live_demo_url} target="_blank" rel="noopener noreferrer" style={{ color: '#059669', fontWeight: 700, textDecoration: 'none', fontSize: '12px' }}>
                          ↗ Live URL
                        </a>
                      )}
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: '12px', fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                    No project deliverables submitted yet by this squad.
                  </div>
                )}

                {/* Scorecard Modal / Inline Editor */}
                {evaluatingTeamId === t.id ? (
                  <div style={{ marginTop: '20px', padding: '18px', background: '#EEF2FF', borderRadius: '12px', border: '1px solid #C7D2FE' }}>
                    <h4 style={{ margin: '0 0 14px', fontFamily: "'Syne', sans-serif", fontSize: '16px', fontWeight: 800, color: '#312E81' }}>
                      Enter Rubric Scores for {t.teamName}
                    </h4>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '16px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                          INNOVATION (0-25)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scoreInnov}
                          onChange={(e) => setScoreInnov(Number(e.target.value))}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                          FEASIBILITY (0-25)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scoreFeas}
                          onChange={(e) => setScoreFeas(Number(e.target.value))}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                          IMPACT (0-25)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scoreImpact}
                          onChange={(e) => setScoreImpact(Number(e.target.value))}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                          PRESENTATION (0-25)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scorePres}
                          onChange={(e) => setScorePres(Number(e.target.value))}
                          style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                        />
                      </div>
                    </div>

                    <div style={{ marginBottom: '14px' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                        PRIVATE EVALUATOR FEEDBACK
                      </label>
                      <textarea
                        rows={2}
                        value={evalFeedback}
                        onChange={(e) => setEvalFeedback(e.target.value)}
                        placeholder="Internal feedback for jury compilation..."
                        style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontSize: '13px' }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ fontFamily: "'Fira Code', monospace", fontWeight: 800, fontSize: '15px', color: '#1E1B4B' }}>
                        TOTAL SCORE: {scoreInnov + scoreFeas + scoreImpact + scorePres} / 100
                      </div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => setEvaluatingTeamId(null)}
                          style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={savingScore}
                          onClick={() => handleSaveEvaluation(t.id)}
                          className="btn-builder"
                          style={{ padding: '8px 16px', fontSize: '12px' }}
                        >
                          {savingScore ? 'Saving...' : 'Lock & Save Scorecard'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: '16px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setEvaluatingTeamId(t.id);
                        if (t.myEvaluation) {
                          setScoreInnov(t.myEvaluation.score_innovation || 20);
                          setScoreFeas(t.myEvaluation.score_feasibility || 20);
                          setScoreImpact(t.myEvaluation.score_impact || 20);
                          setScorePres(t.myEvaluation.score_presentation || 20);
                          setEvalFeedback(t.myEvaluation.private_feedback || '');
                        }
                      }}
                      className="btn-builder-white"
                      style={{ padding: '8px 16px', fontSize: '12px' }}
                    >
                      {t.myEvaluation ? 'Update Evaluation Scorecard' : 'Evaluate This Squad'}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: ADMIN & OPERATIONS ROLE MANAGER */}
      {/* ===================================================================== */}
      {activeTab === 'admin' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px 28px',
            boxShadow: '4px 4px 0 #0B0F19',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px',
          }}>
            <div>
              <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#DC2626', fontWeight: 700 }}>
                // USER ROLES & ACCESS CONTROL
              </span>
              <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '22px', fontWeight: 800, margin: '4px 0 0' }}>
                Registered Accounts & Role Assignments
              </h2>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <a href="/admin" className="btn-builder" style={{ textDecoration: 'none', padding: '9px 16px', fontSize: '12px' }}>
                Open Operations Console ↗
              </a>
            </div>
          </div>

          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px',
            boxShadow: '4px 4px 0 #0B0F19',
          }}>
            <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, marginBottom: '16px' }}>
              All Registered Users ({adminUsers.length})
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#64748B' }}>
                    <th style={{ padding: '10px 14px' }}>NAME</th>
                    <th style={{ padding: '10px 14px' }}>EMAIL</th>
                    <th style={{ padding: '10px 14px' }}>ORGANIZATION</th>
                    <th style={{ padding: '10px 14px' }}>CURRENT ROLE</th>
                    <th style={{ padding: '10px 14px' }}>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {adminUsers.map((u) => (
                    <tr key={u.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0B0F19' }}>
                        {u.fullName}
                      </td>
                      <td style={{ padding: '12px 14px', fontFamily: "'Fira Code', monospace", fontSize: '12px', color: '#475569' }}>
                        {u.email}
                      </td>
                      <td style={{ padding: '12px 14px', color: '#64748B' }}>
                        {u.organization || '—'}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: roleColors[u.role]?.bg || '#F1F5F9',
                          color: roleColors[u.role]?.text || '#334155',
                          border: `1px solid ${roleColors[u.role]?.border || '#CBD5E1'}`,
                          textTransform: 'uppercase',
                        }}>
                          {u.role}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          style={{
                            padding: '6px 10px',
                            borderRadius: '6px',
                            border: '1px solid #CBD5E1',
                            fontSize: '12px',
                            background: '#FFFFFF',
                            fontFamily: 'inherit',
                          }}
                        >
                          <option value="participant">Participant</option>
                          <option value="captain">Captain</option>
                          <option value="judge">Judge</option>
                          <option value="mentor">Mentor</option>
                          <option value="volunteer">Volunteer</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
