import { requestBrowserSignIn } from '../../utils/browser-session';
import { resolveApiBase } from '../../utils/api-base';
import React, { useEffect, useState } from 'react';
import './college-portal.css';

export default function CollegePrivatePortal() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [portalData, setPortalData] = useState<any | null>(null);
  const [pendingAttendanceOnly, setPendingAttendanceOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const apiBase = resolveApiBase();

  useEffect(() => {
    if (!activeToken) return;
    const controller = new AbortController();
    async function verify() {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch(`${apiBase}/api/auth/me`, {
          headers: { Authorization: `Bearer ${activeToken}` },
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!controller.signal.aborted && response.status === 401) {
          clearPortalAccess('Your SPOC session expired. Sign in again.');
        }
      } catch {}
    }
    document.addEventListener('visibilitychange', verify);
    const interval = window.setInterval(verify, 60000);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', verify);
      window.clearInterval(interval);
    };
  }, [activeToken, apiBase]);

  const loadPortal = async (token: string) => {
    if (!token.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/colleges/portal`, { headers: { Authorization: `Bearer ${token.trim()}` } });
      const data = await res.json();
      if (res.ok && data.success) {
        setPortalData(data);
        setActiveToken(token.trim());
      } else {
        setErrorMsg(data.error || 'Access denied. Check that your SPOC email has been approved.');
      }
    } catch (err: any) {
      setErrorMsg('Failed to connect to SPOC portal server.');
    } finally {
      setLoading(false);
    }
  };

  const signIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { response, data, reference } = await requestBrowserSignIn(apiBase, '/api/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      }, 'faculty');
      if (!response.ok || !data.success || !reference) throw new Error(data.error || 'Sign in failed');
      setPassword('');
      await loadPortal(reference);
    } catch (error: any) { setErrorMsg(error.message || 'Sign in failed'); }
    finally { setLoading(false); }
  };

  const exportCsv = () => {
    const rows = [['Student', 'Degree', 'Graduation year', 'Team', 'Verification', 'Attendance'],
      ...portalData.roster.map((p: any) => [p.name, p.degree, p.graduationYear, p.teamId, p.verificationStatus, p.attendanceConfirmed ? 'Confirmed' : 'Pending'])];
    const csv = rows.map(row => row.map((value: unknown) => {
      let cell = String(value ?? '');
      if (/^[\s]*[=+@-]/.test(cell)) cell = "'" + cell;
      return '"' + cell.replace(/"/g, '""') + '"';
    }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'student-roster.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function clearPortalAccess(message: string | null = null) {
    setPortalData(null);
    setActiveToken(null);
    setPendingAttendanceOnly(false);
    setErrorMsg(message);
  }

  async function signOut() {
    const accessToken = activeToken;
    clearPortalAccess();
    if (!accessToken) return;
    await fetch(`${apiBase}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'XMLHttpRequest' },
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
  }

  const handleToggleCircular = async () => {
    if (!activeToken || !portalData) return;
    setUpdatingStatus(true);
    try {
      const current = Boolean(portalData.college?.circularIssued);
      const res = await fetch(`${apiBase}/api/colleges/portal/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeToken}` },
        body: JSON.stringify({ circularIssued: !current }),
      });
      if (res.status === 401) {
        clearPortalAccess('Your SPOC session expired. Sign in again.');
        return;
      }
      const data = await res.json();
      if (res.ok && data.success) {
        setPortalData((prev: any) => ({
          ...prev,
          college: {
            ...prev.college,
            circularIssued: !current,
          },
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(label);
      setTimeout(() => setCopyStatus(null), 2500);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  return (
    <div className="faculty-portal" style={{ maxWidth: '1080px', margin: '0 auto', padding: '36px 16px 80px' }}>
      <style>{`@media print {
        body * { visibility: hidden; }
        .faculty-roster, .faculty-roster * { visibility: visible; }
        .faculty-roster { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; }
        .roster-export-actions { display: none !important; }
        .faculty-roster tr { break-inside: avoid; }
        .faculty-roster th, .faculty-roster td { padding: 6px; border-bottom: 1px solid #ddd; }
      }`}</style>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#EEF2FF', border: '1.5px solid #C7D2FE', padding: '4px 14px', borderRadius: '9999px', marginBottom: '12px' }}>
          <span style={{ fontSize: '13px' }}>🔐</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#4338CA', letterSpacing: '0.05em' }}>
            INSTITUTION SPOC PORTAL
          </span>
        </div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 'clamp(26px, 4.5vw, 40px)', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', letterSpacing: '-0.02em' }}>
          {portalData ? 'Campus Innovation Dashboard' : 'Institution SPOC Portal'}
        </h1>
        <p style={{ color: '#64748B', fontSize: '15px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.55 }}>
          Private, isolated institutional analytics and circular kit for authorized Institution SPOCs of <strong>VAYUTHON 2026</strong>.
        </p>
        {portalData && <button type="button" className="btn-builder-white" onClick={signOut}>Sign out of SPOC portal</button>}
      </div>

      {!portalData && (
        <section className="spoc-signin" aria-label="Institution SPOC access">
          <div className="spoc-signin-intro">
            <span className="spoc-signin-eyebrow">// YOUR CAMPUS, CONNECTED</span>
            <h2>One place for your institution.</h2>
            <p>Your Institution SPOC (Single Point of Contact) can track student participation and manage campus communication.</p>
            <ul className="spoc-signin-benefits">
              <li><span aria-hidden="true">01</span><div><strong>Student roster</strong><p>View students eligible for college sharing.</p></div></li>
              <li><span aria-hidden="true">02</span><div><strong>CSV &amp; PDF exports</strong><p>Prepare participant lists for your institution.</p></div></li>
              <li><span aria-hidden="true">03</span><div><strong>Campus circulars</strong><p>Access editable OD drafts for institutional review.</p></div></li>
            </ul>
            <p className="spoc-signin-approval">Portal access is available after your college and Institution SPOC email are approved.</p>
          </div>

          <div className="spoc-signin-card">
            <span className="spoc-signin-eyebrow">// INSTITUTION ACCESS</span>
            <h2>Sign in as SPOC</h2>
            <p id="spoc-signin-help">Use your registered Institution SPOC email.</p>
            <form onSubmit={(event) => { event.preventDefault(); signIn(); }} aria-describedby="spoc-signin-help" aria-busy={loading}>
              <div className="spoc-signin-field">
                <label htmlFor="spoc-email">SPOC email <span aria-hidden="true">*</span></label>
                <input id="spoc-email" type="email" maxLength={150} autoComplete="username"
                  placeholder="spoc@college.ac.in" value={email} onChange={event => setEmail(event.target.value)} required />
              </div>
              <div className="spoc-signin-field">
                <div className="spoc-signin-field-heading">
                  <label htmlFor="spoc-password">Password <span aria-hidden="true">*</span></label>
                  <a href="/login?mode=forgot">Forgot password?</a>
                </div>
                <div className="spoc-password-control">
                  <input id="spoc-password" type={showPassword ? 'text' : 'password'} maxLength={100} minLength={6}
                    autoComplete="current-password" placeholder="Enter your password" value={password}
                    onChange={event => setPassword(event.target.value)} required />
                  <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
              {errorMsg && <div className="spoc-signin-error" role="alert">{errorMsg}</div>}
              <button type="submit" disabled={loading} className="btn-builder-orange spoc-signin-submit">
                {loading ? 'Signing in…' : 'Sign in to SPOC portal →'}
              </button>
            </form>
            <p className="spoc-signin-account">Your Institution SPOC account is created by an administrator. Contact the organizing team for access.</p>
            <div className="spoc-signin-footer">
              <span>College not onboarded yet?</span>
              <a href="/partner-colleges">Register your institution →</a>
            </div>
          </div>
        </section>
      )}

      {/* Dashboard View */}
      {portalData && portalData.college && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <section className="faculty-roster" style={{ background: '#fff', padding: '20px', border: '2px solid #0B0F19', borderRadius: '12px' }}>
            <h2>Student Roster — {portalData.college.name}</h2>
            <p>Confirmed students who consented to college sharing. Minors are excluded.</p>
            {portalData.roster?.length > 0 && (
              <p><strong>{portalData.roster.length} students</strong> · {portalData.roster.filter((student: any) => !student.attendanceConfirmed).length} awaiting attendance confirmation</p>
            )}
            <div className="roster-export-actions" style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
              <button onClick={exportCsv} disabled={!portalData.roster?.length}>Export CSV</button>
              <button onClick={() => window.print()} disabled={!portalData.roster?.length}>Print / Save PDF</button>
            </div>
            {!!portalData.roster?.length && (
              <label style={{ display: 'block', marginBottom: 12 }}>
                <input type="checkbox" checked={pendingAttendanceOnly} onChange={event => setPendingAttendanceOnly(event.target.checked)} />
                {' '}Show students awaiting attendance confirmation
              </label>
            )}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', textAlign: 'left' }}>
                <thead><tr>{['Student', 'Degree', 'Graduation', 'Team', 'Verification', 'Attendance'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{portalData.roster?.filter((student: any) => !pendingAttendanceOnly || !student.attendanceConfirmed).map((p: any, i: number) => <tr key={i}>
                  <td>{p.name}</td><td>{p.degree || '—'}</td><td>{p.graduationYear || '—'}</td><td>{p.teamId}</td><td>{p.verificationStatus}</td><td>{p.attendanceConfirmed ? 'Confirmed' : 'Pending'}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {pendingAttendanceOnly && portalData.roster?.length > 0 && portalData.roster.every((student: any) => student.attendanceConfirmed) && (
              <p>Attendance is confirmed for everyone on this roster.</p>
            )}
            {!portalData.roster?.length && <p>No students are currently eligible for college sharing.</p>}
          </section>
          {/* Top College Profile Bar */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '16px',
              padding: '24px',
              boxShadow: '6px 6px 0 #0B0F19',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              {portalData.college.logo_url ? (
                <img
                  src={portalData.college.logo_url}
                  alt={portalData.college.name}
                  style={{
                    width: '64px',
                    height: '64px',
                    objectFit: 'contain',
                    background: '#FFFFFF',
                    borderRadius: '10px',
                    border: '1.5px solid #CBD5E1',
                    padding: '4px',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '10px',
                    background: '#0B0F19',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '28px',
                    fontWeight: 800,
                  }}
                >
                  🏛️
                </div>
              )}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '10px',
                      fontWeight: 800,
                      color: '#059669',
                      background: '#ECFDF5',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      textTransform: 'uppercase',
                    }}
                  >
                    PARTNER STATUS: {portalData.college.partner_status?.toUpperCase() || 'CONFIRMED'}
                  </span>
                  {portalData.college.circularIssued && (
                    <span
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '10px',
                        fontWeight: 800,
                        color: '#4338CA',
                        background: '#EEF2FF',
                        padding: '2px 8px',
                        borderRadius: '4px',
                      }}
                    >
                      ✓ OD CIRCULAR ISSUED
                    </span>
                  )}
                </div>
                <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#0B0F19', margin: '0 0 4px' }}>
                  {portalData.college.name}
                </h2>
                <div style={{ fontSize: '13px', color: '#64748B' }}>
                  SPOC: <strong>{portalData.college.coordinatorName || 'Institution SPOC'}</strong> &bull; Principal: <strong>{portalData.college.principalName || 'Principal'}</strong>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPortalData(null);
                setActiveToken(null);
              }}
              style={{
                background: '#F1F5F9',
                border: '1px solid #CBD5E1',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer',
                color: '#475569',
              }}
            >
              Sign Out
            </button>
          </div>

          {/* Key Metrics Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div style={{ background: '#ECFDF5', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                VERIFIED BUILDERS
              </div>
              <div style={{ fontSize: '32px', fontWeight: 900, color: '#0B0F19', margin: '6px 0 2px' }}>
                {portalData.metrics?.verified_builders || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#047857' }}>Individually verified via OTP</div>
            </div>

            <div style={{ background: '#EEF2FF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#3730A3', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                INNOVATION SQUADS
              </div>
              <div style={{ fontSize: '32px', fontWeight: 900, color: '#0B0F19', margin: '6px 0 2px' }}>
                {portalData.metrics?.total_teams || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#4338CA' }}>Active hacker teams registered</div>
            </div>

            <div style={{ background: '#FFF1EB', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#9A3412', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                INSTITUTIONAL POINTS
              </div>
              <div style={{ fontSize: '32px', fontWeight: 900, color: '#0B0F19', margin: '6px 0 2px' }}>
                {portalData.metrics?.score || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#C2410C' }}>Points toward institutional awards</div>
            </div>
          </div>

          {/* Milestone Target Card */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '14px',
              padding: '22px 24px',
              boxShadow: '4px 4px 0 #0B0F19',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                  🎯 Campus Milestone Target: {portalData.metrics?.verified_builders || 0} / {portalData.college.milestone_target || 25} Verified Builders
                </h3>
                <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px' }}>
                  Achieving your milestone ensures your college receives the Official Partner Plaque at the Grand Finale.
                </div>
              </div>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: 800, color: '#FF5500' }}>
                {portalData.metrics?.milestone_progress_pct || 0}% ACHIEVED
              </span>
            </div>
            <div style={{ width: '100%', height: '14px', background: '#F1F5F9', borderRadius: '9999px', overflow: 'hidden', border: '1px solid #CBD5E1' }}>
              <div
                style={{
                  width: `${Math.min(100, portalData.metrics?.milestone_progress_pct || 0)}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #FF5500 0%, #EA580C 100%)',
                  borderRadius: '9999px',
                  transition: 'width 0.5s ease',
                }}
              ></div>
            </div>
          </div>

          {/* Theme Distribution & Eligible Awards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
            {/* Theme Breakdown */}
            <div
              style={{
                background: '#FFFFFF',
                border: '2px solid #0B0F19',
                borderRadius: '14px',
                padding: '22px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}
            >
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>💡</span> Registered Themes Distribution
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {Object.entries(portalData.theme_breakdown || {}).length === 0 ? (
                  <div style={{ color: '#64748B', fontSize: '13px' }}>No registrations recorded yet.</div>
                ) : (
                  Object.entries(portalData.theme_breakdown || {}).map(([theme, count]) => (
                    <div key={theme} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#F8FAFC', borderRadius: '6px', fontSize: '13px' }}>
                      <span style={{ color: '#334155', fontWeight: 600 }}>{theme}</span>
                      <strong style={{ color: '#0B0F19', fontFamily: "'JetBrains Mono', monospace" }}>{count as number}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Eligible Awards */}
            <div
              style={{
                background: '#FFFFFF',
                border: '2px solid #0B0F19',
                borderRadius: '14px',
                padding: '22px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}
            >
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>🏆</span> Eligible Award Accolades
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {portalData.eligible_awards && portalData.eligible_awards.length > 0 ? (
                  portalData.eligible_awards.map((aw: any, idx: number) => (
                    <div key={idx} style={{ background: aw.status === 'leading' ? '#FEF3C7' : '#F8FAFC', border: `1.5px solid ${aw.status === 'leading' ? '#F59E0B' : '#E2E8F0'}`, borderRadius: '8px', padding: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <strong style={{ fontSize: '13.5px', color: '#0B0F19' }}>{aw.name}</strong>
                        <span style={{ fontSize: '10px', fontWeight: 800, color: aw.status === 'leading' ? '#92400E' : '#475569', background: aw.status === 'leading' ? '#FDE68A' : '#E2E8F0', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase' }}>
                          {aw.status === 'leading' ? '★ CURRENT LEADER' : 'ELIGIBLE'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#475569' }}>{aw.description}</div>
                    </div>
                  ))
                ) : (
                  <div style={{ color: '#64748B', fontSize: '13px' }}>
                    Institutional awards will calculate automatically as students verify registrations.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Circular & Promotional Kit Section */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '16px',
              padding: '26px',
              boxShadow: '6px 6px 0 #0B0F19',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
              <div>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500', textTransform: 'uppercase' }}>
                  // INSTITUTIONAL ACTION KIT
                </span>
                <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 4px' }}>
                  Official On-Duty (OD) Circular & Campus Kit
                </h3>
                <p style={{ margin: 0, fontSize: '13.5px', color: '#64748B' }}>
                  Printable circular draft for institutional approval, WhatsApp announcement broadcasts, and student notice board templates.
                </p>
              </div>

              {/* Status Toggle Button */}
              <button
                type="button"
                onClick={handleToggleCircular}
                disabled={updatingStatus}
                style={{
                  background: portalData.college.circularIssued ? '#ECFDF5' : '#FFF1EB',
                  border: `2px solid ${portalData.college.circularIssued ? '#059669' : '#FF5500'}`,
                  borderRadius: '8px',
                  padding: '10px 16px',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  color: portalData.college.circularIssued ? '#065F46' : '#9A3412',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>{portalData.college.circularIssued ? '✓' : '📢'}</span>
                <span>
                  {portalData.college.circularIssued ? 'Circular Marked as Released' : 'Mark Circular as Released'}
                </span>
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
              {/* Circular Draft */}
              <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h4 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                      📜 OD Circular Draft — Review Before Issuing
                    </h4>
                    <span style={{ fontSize: '11px', color: '#64748B' }}>
                      Customized institutional approval draft for your campus leadership
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <a
                      href={`data:text/plain;charset=utf-8,${encodeURIComponent(portalData.circularKit?.circular_draft || '')}`}
                      download="vayuthon-od-circular-draft.txt"
                      className="btn-builder-white"
                      style={{
                        padding: '4px 10px',
                        fontSize: '11px',
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontWeight: 700,
                      }}
                    >
                      📥 Download Draft
                    </a>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(portalData.circularKit?.circular_draft || '', 'circular')}
                      style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      {copyStatus === 'circular' ? '✓ Copied' : '📋 Copy Draft'}
                    </button>
                  </div>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={portalData.circularKit?.circular_draft || ''}
                  style={{ width: '100%', fontSize: '12px', fontFamily: 'monospace', padding: '10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155' }}
                />
              </div>

              {/* WhatsApp Broadcast */}
              <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <strong style={{ fontSize: '13px', color: '#0B0F19' }}>💬 WhatsApp Broadcast Message:</strong>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(portalData.circularKit?.whatsapp_message || '', 'whatsapp')}
                    style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {copyStatus === 'whatsapp' ? '✓ Copied' : '📋 Copy Message'}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={portalData.circularKit?.whatsapp_message || ''}
                  style={{ width: '100%', fontSize: '12px', fontFamily: 'monospace', padding: '10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155' }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
