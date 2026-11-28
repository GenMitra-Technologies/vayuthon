import { clearFacultySessionReference, isFacultySessionReference, readFacultySessionReference, requestBrowserSignIn } from '../../utils/browser-session';
import { resolveApiBase } from '../../utils/api-base';
import { useCallback, useEffect, useState } from 'react';
import DashboardLoader from '../dashboard/DashboardLoader';
import DashboardTable from '../dashboard/DashboardTable';
import { useDashboardHash } from '../dashboard/use-dashboard-hash';
import '../dashboard/dashboard.css';
import './college-portal.css';

const portalViews = [
  { hash: '#spoc-overview', label: 'Overview' },
  { hash: '#spoc-roster', label: 'Student Roster' },
  { hash: '#spoc-circular', label: 'Circular Kit' },
] as const;

interface RosterStudent {
  name: string;
  degree: string;
  graduationYear: string | number;
  teamId: string;
  verificationStatus: string;
  attendanceConfirmed: boolean;
}

interface PortalData {
  college: {
    name: string;
    logoUrl: string | null;
    partnerStatus: string;
    coordinatorName: string | null;
    principalName: string | null;
    circularIssued: boolean;
  };
  metrics: {
    verifiedParticipants: number;
    registeredTeams: number;
    ideaSubmissions: number;
    confirmedAttendances: number;
    milestoneTarget: number;
    milestoneProgressPercent: number;
  };
  roster: RosterStudent[];
  themeBreakdown: Record<string, number>;
  leadingAwards: { categoryId: string; categoryName: string; description: string }[];
  publishedAwards: { categoryId: string; categoryName: string; note?: string | null }[];
  circularKit: { circular_draft: string; whatsapp_message: string };
}

function portalSignInError(error: unknown) {
  return error instanceof Error && error.name === 'Error'
    ? error.message
    : 'Failed to connect to SPOC portal server.';
}

export default function CollegePrivatePortal() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [portalData, setPortalData] = useState<PortalData | null>(null);
  const [circularError, setCircularError] = useState<string | null>(null);
  const [pendingAttendanceOnly, setPendingAttendanceOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(() => Boolean(readFacultySessionReference()));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const hash = useDashboardHash();
  const activeView = portalViews.find(view => view.hash === hash) ?? portalViews[0];
  const apiBase = resolveApiBase();

  useEffect(() => {
    const reference = activeToken;
    if (!reference) return;
    const controller = new AbortController();
    const verify = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch(`${apiBase}/api/auth/me`, {
          headers: { Authorization: `Bearer ${reference}` },
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!controller.signal.aborted && response.status === 401) {
          clearPortalAccess(reference, 'Your SPOC session expired. Sign in again.');
        }
      } catch {}
    };
    document.addEventListener('visibilitychange', verify);
    const interval = window.setInterval(verify, 60000);
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', verify);
      window.clearInterval(interval);
    };
  }, [activeToken, apiBase]);

  const loadPortal = useCallback(async (reference: string, signal?: AbortSignal) => {
    const response = await fetch(`${apiBase}/api/colleges/portal`, {
      headers: { Authorization: `Bearer ${reference}` },
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    });
    if (signal?.aborted) return;
    if (response.status === 401 || response.status === 403) clearFacultySessionReference(reference);
    if (response.status === 401) throw new Error('Your SPOC session expired. Sign in again.');
    const data = await response.json();
    if (signal?.aborted) return;
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Access denied. Check that your SPOC email has been approved.');
    }
    setPortalData(data);
    setActiveToken(reference);
  }, [apiBase]);

  useEffect(() => {
    const reference = readFacultySessionReference();
    if (!reference) {
      setRestoring(false);
      return;
    }
    const controller = new AbortController();
    void loadPortal(reference, controller.signal)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setErrorMsg(portalSignInError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setRestoring(false);
      });
    return () => controller.abort();
  }, [loadPortal]);

  const signIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const { response, data, reference } = await requestBrowserSignIn(apiBase, '/api/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      }, 'faculty');
      if (!response.ok || !data.success || !reference || !isFacultySessionReference(reference)) {
        throw new Error(data.error || 'Sign in failed');
      }
      setPassword('');
      await loadPortal(reference);
    } catch (error) { setErrorMsg(portalSignInError(error)); }
    finally { setLoading(false); }
  };

  const exportCsv = () => {
    if (!portalData) return;
    const rows = [['Student', 'Degree', 'Graduation year', 'Team', 'Verification', 'Attendance'],
      ...portalData.roster.map(p => [p.name, p.degree, p.graduationYear, p.teamId, p.verificationStatus, p.attendanceConfirmed ? 'Confirmed' : 'Pending'])];
    const csv = rows.map(row => row.map((value: unknown) => {
      let cell = String(value ?? '');
      if (/^[\s]*[=+@-]/.test(cell)) cell = "'" + cell;
      return '"' + cell.replace(/"/g, '""') + '"';
    }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'student-roster.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function clearPortalAccess(reference: string, message: string | null = null) {
    clearFacultySessionReference(reference);
    setPortalData(null);
    setActiveToken(null);
    setPendingAttendanceOnly(false);
    setCircularError(null);
    setCopyStatus(null);
    setErrorMsg(message);
  }

  async function signOut() {
    const accessToken = activeToken;
    if (!accessToken) return;
    clearPortalAccess(accessToken);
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
    setCircularError(null);
    try {
      const current = Boolean(portalData.college?.circularIssued);
      const res = await fetch(`${apiBase}/api/colleges/portal/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${activeToken}` },
        body: JSON.stringify({ circularIssued: !current }),
      });
      if (res.status === 401) {
        clearPortalAccess(activeToken, 'Your SPOC session expired. Sign in again.');
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not update circular status.');
      setPortalData(previous => previous && ({
        ...previous,
        college: { ...previous.college, circularIssued: !current },
      }));
    } catch (error) {
      setCircularError(error instanceof Error ? error.message : 'Could not update circular status.');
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

  if (restoring) return <DashboardLoader>Opening your workspace…</DashboardLoader>;

  if (!portalData) {
    return (
      <div className="spoc-signin-page">
        <header className="spoc-signin-header">
          <h1>Institution SPOC Portal</h1>
          <p>
            Private, isolated institutional analytics and circular kit for authorized Institution SPOCs of <strong>VAYUTHON 2026</strong>.
          </p>
        </header>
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
            <form onSubmit={(event) => { event.preventDefault(); void signIn(); }} aria-describedby="spoc-signin-help" aria-busy={loading}>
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
      </div>
    );
  }

  const { college, metrics, roster, themeBreakdown, leadingAwards, publishedAwards, circularKit } = portalData;
  const pendingCount = roster.filter(student => !student.attendanceConfirmed).length;
  const visibleRoster = pendingAttendanceOnly ? roster.filter(student => !student.attendanceConfirmed) : roster;

  return (
    <div className="dash-container spoc-workspace">
      <aside className="dash-sidebar spoc-sidebar">
        <div className="spoc-identity">
          {college.logoUrl
            ? <img className="spoc-logo" src={college.logoUrl} alt="" />
            : <div className="spoc-logo spoc-logo-placeholder" aria-hidden="true">🏛️</div>}
          <div>
            <h1>{college.name}</h1>
            <div className="spoc-badges">
              <span className="spoc-badge spoc-badge-success">{college.partnerStatus}</span>
              {college.circularIssued && <span className="spoc-badge spoc-badge-indigo">OD circular issued</span>}
            </div>
          </div>
        </div>
        <nav className="dash-nav-list" aria-label="Institution dashboard">
          {portalViews.map(view => (
            <button key={view.hash} type="button"
              className={`dashboard-nav-btn${activeView === view ? ' active' : ''}`}
              aria-current={activeView === view ? 'page' : undefined}
              aria-controls="spoc-content"
              onClick={() => { window.location.hash = view.hash; }}>
              {view.label}
            </button>
          ))}
        </nav>
        <div className="spoc-sidebar-footer">
          <button type="button" className="dash-logout-btn" onClick={signOut}>Sign out</button>
        </div>
      </aside>

      <div className="dash-main-area spoc-main">
        <div id="spoc-content">
          {activeView.hash === '#spoc-overview' && (
            <section className="spoc-panel" aria-labelledby="spoc-overview-title">
              <header className="spoc-view-header">
                <h2 id="spoc-overview-title" className="dash-panel-title">Overview</h2>
                {(college.coordinatorName || college.principalName) && (
                  <p className="dash-subtitle">
                    {college.coordinatorName && <span>SPOC: {college.coordinatorName}</span>}
                    {college.coordinatorName && college.principalName && ' · '}
                    {college.principalName && <span>Principal: {college.principalName}</span>}
                  </p>
                )}
              </header>
              <dl className="spoc-metrics">
                {[
                  ['Verified builders', metrics.verifiedParticipants, 'green'],
                  ['Innovation squads', metrics.registeredTeams, 'indigo'],
                  ['Idea submissions', metrics.ideaSubmissions, 'orange'],
                  ['Confirmed attendances', metrics.confirmedAttendances, 'green'],
                ].map(([label, value, tone]) => <div className={`dash-card spoc-card spoc-metric spoc-metric--${tone}`} key={label}>
                  <dt>{label}</dt><dd>{value}</dd>
                </div>)}
              </dl>
              <section className="dash-card spoc-card">
                <div className="spoc-row">
                  <h3 className="spoc-card-title" id="spoc-milestone">Campus milestone</h3>
                  <strong className="spoc-milestone-value">{metrics.milestoneProgressPercent}% achieved</strong>
                </div>
                <p className="dash-subtitle">{metrics.verifiedParticipants} of {metrics.milestoneTarget} verified participants</p>
                <progress aria-labelledby="spoc-milestone" value={metrics.milestoneProgressPercent} max={100} />
              </section>
              <div className="spoc-grid">
                <section className="dash-card spoc-card">
                  <h3 className="spoc-card-title">Registered themes</h3>
                  {Object.keys(themeBreakdown).length ? (
                    <dl className="spoc-list">
                      {Object.entries(themeBreakdown).map(([theme, count]) => <div className="spoc-row" key={theme}>
                        <dt>{theme}</dt><dd><strong>{count}</strong></dd>
                      </div>)}
                    </dl>
                  ) : <p className="dash-subtitle">No registrations recorded yet.</p>}
                </section>
                <section className="dash-card spoc-card">
                  <h3 className="spoc-card-title">Institutional awards</h3>
                  {!leadingAwards.length && !publishedAwards.length && <p className="dash-subtitle">No awards to display yet.</p>}
                  {(leadingAwards.length > 0 || publishedAwards.length > 0) && <ul className="spoc-list">
                    {publishedAwards.map(award => <li key={`published-${award.categoryId}`}>
                      <div className="spoc-row"><strong>{award.categoryName}</strong><span className="spoc-badge spoc-badge-success">Awarded</span></div>
                      {award.note && <p className="dash-subtitle">{award.note}</p>}
                    </li>)}
                    {leadingAwards.map(award => <li className="spoc-leading-award" key={`leading-${award.categoryId}`}>
                      <div className="spoc-row"><strong>{award.categoryName}</strong><span className="spoc-badge">Current leader</span></div>
                      <p className="dash-subtitle">{award.description}</p>
                    </li>)}
                  </ul>}
                </section>
              </div>
            </section>
          )}

          {activeView.hash === '#spoc-roster' && (
            <section className="spoc-panel" aria-labelledby="spoc-roster-title">
              <header className="spoc-view-header">
                <h2 id="spoc-roster-title" className="dash-panel-title">Student Roster</h2>
                <p className="spoc-print-heading">{college.name}</p>
                <p className="dash-subtitle">Confirmed students who consented to college sharing. Minors are excluded.</p>
              </header>
              <div className="dash-card spoc-card faculty-roster">
                <div className="spoc-row spoc-roster-toolbar">
                  <span><strong>{roster.length} students</strong> · {pendingCount} awaiting attendance confirmation</span>
                  <div className="spoc-actions roster-export-actions">
                    <button type="button" className="btn-builder-white spoc-action" onClick={exportCsv} disabled={!roster.length}>Export CSV</button>
                    <button type="button" className="btn-builder-white spoc-action" onClick={() => window.print()} disabled={!visibleRoster.length}>Print / Save PDF</button>
                  </div>
                </div>
                {roster.length > 0 && <label className="spoc-roster-filter">
                  <input type="checkbox" checked={pendingAttendanceOnly} onChange={event => setPendingAttendanceOnly(event.target.checked)} />
                  Show students awaiting attendance confirmation
                </label>}
                {visibleRoster.length > 0 ? <DashboardTable label="Students eligible for college sharing" minWidth={650}>
                  <thead><tr>{['Student', 'Degree', 'Graduation', 'Team', 'Verification', 'Attendance'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                  <tbody>{visibleRoster.map((student, index) => <tr key={index}>
                    <th scope="row">{student.name}</th>
                    <td>{student.degree || '—'}</td><td>{student.graduationYear || '—'}</td><td>{student.teamId}</td>
                    <td>{student.verificationStatus}</td>
                    <td><span className={`spoc-badge${student.attendanceConfirmed ? ' spoc-badge-success' : ''}`}>
                      {student.attendanceConfirmed ? 'Confirmed' : 'Pending'}
                    </span></td>
                  </tr>)}</tbody>
                </DashboardTable> : (
                  <p className="spoc-empty">{roster.length ? 'Attendance is confirmed for everyone on this roster.' : 'No students are currently eligible for college sharing.'}</p>
                )}
              </div>
            </section>
          )}

          {activeView.hash === '#spoc-circular' && (
            <section className="spoc-panel" aria-labelledby="spoc-circular-title">
              <header className="spoc-view-header">
                <h2 id="spoc-circular-title" className="dash-panel-title">On-Duty Circular &amp; Campus Kit</h2>
                <p className="dash-subtitle">Review the circular for institutional approval and share the event announcement with students.</p>
              </header>
              <div className="dash-card spoc-card spoc-panel">
                <div className="spoc-row spoc-circular-toolbar">
                  <p role="status">
                    <span className={`spoc-badge${college.circularIssued ? ' spoc-badge-success' : ''}`}>
                      {college.circularIssued ? 'Circular released' : 'Circular pending release'}
                    </span>
                  </p>
                  <button type="button" className="btn-builder-white spoc-action" onClick={handleToggleCircular} disabled={updatingStatus}>
                    {college.circularIssued ? 'Mark as not released' : 'Mark as released'}
                  </button>
                </div>
                {circularError && <p className="spoc-error" role="alert">{circularError}</p>}
                <div className="spoc-grid">
                  <section className="spoc-template">
                    <h3 className="spoc-card-title"><label htmlFor="spoc-od-draft">OD circular draft</label></h3>
                    <textarea id="spoc-od-draft" readOnly rows={10} value={circularKit.circular_draft} />
                    <div className="spoc-actions">
                      <a className="btn-builder-white spoc-action" download="vayuthon-od-circular-draft.txt"
                        href={`data:text/plain;charset=utf-8,${encodeURIComponent(circularKit.circular_draft)}`}>Download draft</a>
                      <button type="button" className="btn-builder-white spoc-action"
                        onClick={() => copyToClipboard(circularKit.circular_draft, 'circular')}>
                        {copyStatus === 'circular' ? 'Copied' : 'Copy draft'}
                      </button>
                    </div>
                  </section>
                  <section className="spoc-template">
                    <h3 className="spoc-card-title"><label htmlFor="spoc-whatsapp">WhatsApp broadcast</label></h3>
                    <textarea id="spoc-whatsapp" readOnly rows={10} value={circularKit.whatsapp_message} />
                    <div className="spoc-actions">
                      <button type="button" className="btn-builder-white spoc-action"
                        onClick={() => copyToClipboard(circularKit.whatsapp_message, 'whatsapp')}>
                        {copyStatus === 'whatsapp' ? 'Copied' : 'Copy message'}
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
