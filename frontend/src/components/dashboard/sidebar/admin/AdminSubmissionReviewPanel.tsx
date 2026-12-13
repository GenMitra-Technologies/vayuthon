import { getSubmissionWindow } from '../../submission-window';
import ListPagination, { useListPagination } from '../../../ListPagination';
import DashboardLoader from '../../DashboardLoader';
import AdminProjectReports from './AdminProjectReports';
import { parseIstDateTimeLocal, toIstDateTimeLocal } from './ist-date-time';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type SubmissionRow = {
  id: string;
  team_name: string;
  problem_statement_title?: string | null;
  solution_medium?: string | null;
  status: string;
  table_number?: string | null;
  captain_name?: string | null;
  captain_email?: string | null;
  participants?: Array<{ name: string; email: string; is_captain?: boolean }>;
  documentationSubmission?: { documentation_url?: string | null; submitted_at?: string | null; updated_at?: string | null; status?: string | null } | null;
  submission?: {
    title?: string | null;
    summary?: string | null;
    github_url?: string | null;
    demo_video_url?: string | null;
    source_archive_url?: string | null;
    evidence_url?: string | null;
    results_summary?: string | null;
    live_demo_url?: string | null;
    pitch_deck_url?: string | null;
    tech_stack?: string[] | null;
    submitted_at?: string | null;
    updated_at?: string | null;
    status?: string | null;
  } | null;
};

type WindowStatus = ReturnType<typeof getSubmissionWindow>;

const outstandingLabel = (status: WindowStatus) =>
  status === 'Closed' ? 'Missing' : status === 'Open' ? 'Awaiting submission' : status === 'Upcoming' ? 'Not open yet' : 'Not scheduled';

function SubmissionBadge({ phase, submitted, status }: { phase: number; submitted: boolean; status: WindowStatus }) {
  const overdue = !submitted && status === 'Closed';
  return <span style={{
    borderRadius: 999, padding: '3px 7px',
    background: submitted ? '#ECFDF5' : overdue ? '#FFF7ED' : '#F1F5F9',
    color: submitted ? '#047857' : overdue ? '#9A3412' : '#475569',
    fontSize: 9, fontWeight: 800,
  }}>PHASE {phase} {submitted ? 'SUBMITTED' : outstandingLabel(status).toUpperCase()}</span>;
}

function PhaseSummary({ label, start, deadline, status, submitted, total }: {
  label: string; start: string | null; deadline: string | null; status: WindowStatus; submitted: number; total: number;
}) {
  const outstanding = total - submitted;
  const waiting = status === 'Closed' ? 'missing' : status === 'Open' ? 'awaiting submission' : 'not submitted';
  return <div style={{ flex: '1 1 240px', minWidth: 0, border: '1px solid #CBD5E1', borderRadius: 8, padding: '8px 10px', background: '#F8FAFC' }}>
    <div><strong>{label}</strong> · {status}</div>
    {start && deadline && <div>{formatIst(start)} → {formatIst(deadline)}</div>}
    <div>{submitted} submitted · {outstanding} {waiting}</div>
  </div>;
}

type SubmissionFilter = 'all' | 'submitted' | 'missing';

const isSavedInstant = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && Number.isFinite(Date.parse(value)));

function formatIst(value?: string | null) {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Invalid deadline';
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(date) + ' IST';
}

function safeUrl(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
}

export default function AdminSubmissionReviewPanel({ apiBase, token, selectedTab }: { apiBase: string; token: string; selectedTab?: string | null }) {
  const activeView = selectedTab === 'settings' || selectedTab === 'reports' ? selectedTab : 'submissions';
  const [squads, setSquads] = useState<SubmissionRow[]>([]);
  const [startAt, setStartAt] = useState('');
  const [deadline, setDeadline] = useState('');
  const [savedStartAt, setSavedStartAt] = useState<string | null>(null);
  const [savedDeadline, setSavedDeadline] = useState<string | null>(null);
  const [documentationStartAt, setDocumentationStartAt] = useState('');
  const [documentationDeadline, setDocumentationDeadline] = useState('');
  const [savedDocumentationStartAt, setSavedDocumentationStartAt] = useState<string | null>(null);
  const [savedDocumentationDeadline, setSavedDocumentationDeadline] = useState<string | null>(null);
  const [eventStatus, setEventStatus] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [filter, setFilter] = useState<SubmissionFilter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState(false);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const phaseOneDirty = useRef(false);
  const phaseTwoDirty = useRef(false);
  const [savingDeadline, setSavingDeadline] = useState(false);
  const [savingDocumentationWindow, setSavingDocumentationWindow] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (read.current || write.current) return;
    const request = new AbortController();
    read.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setLoading(true);
    setReadError(false);
    try {
      const response = await fetch(`${apiBase}/api/admin/submissions`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: request.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.squads) ||
        ![data.submissionStartAt, data.submissionDeadline, data.documentationSubmissionStartAt,
          data.documentationSubmissionDeadline].every(isSavedInstant)) throw new Error('Unavailable');
      if (read.current !== request) return;
      setSquads(data.squads);
      setEventStatus(typeof data.eventStatus === 'string' ? data.eventStatus : '');
      setNow(Date.now());
      setSavedStartAt(data.submissionStartAt);
      setSavedDeadline(data.submissionDeadline);
      setSavedDocumentationStartAt(data.documentationSubmissionStartAt);
      setSavedDocumentationDeadline(data.documentationSubmissionDeadline);
      if (!phaseTwoDirty.current) {
        setStartAt(toIstDateTimeLocal(data.submissionStartAt));
        setDeadline(toIstDateTimeLocal(data.submissionDeadline));
      }
      if (!phaseOneDirty.current) {
        setDocumentationStartAt(toIstDateTimeLocal(data.documentationSubmissionStartAt));
        setDocumentationDeadline(toIstDateTimeLocal(data.documentationSubmissionDeadline));
      }
      setHasSnapshot(true);
    } catch {
      if (read.current === request) setReadError(true);
    } finally {
      clearTimeout(timeout);
      if (read.current === request) {
        read.current = null;
        setLoading(false);
      }
    }
  }, [apiBase, token]);

  useEffect(() => {
    setHasSnapshot(false);
    setSavingDeadline(false);
    setSavingDocumentationWindow(false);
    setNotice(null);
    phaseOneDirty.current = false;
    phaseTwoDirty.current = false;
    return () => {
      read.current?.abort();
      read.current = null;
      write.current?.abort();
      write.current = null;
    };
  }, [apiBase, token]);

  useEffect(() => { if (activeView !== 'reports') void load(); }, [activeView, load]);
  const submissionsEnded = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(eventStatus);
  useEffect(() => {
    if (activeView !== 'submissions' || !hasSnapshot || readError || submissionsEnded) return;
    let timer: number | undefined;
    const boundaries = [savedDocumentationStartAt, savedDocumentationDeadline, savedStartAt, savedDeadline]
      .map(value => Date.parse(value || '')).filter(Number.isFinite).sort((a, b) => a - b);
    const syncClock = () => {
      window.clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      const next = boundaries.find(value => value > current);
      if (next !== undefined) timer = window.setTimeout(syncClock, Math.min(next - current, 2_147_483_647));
    };
    syncClock();
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [activeView, hasSnapshot, readError, submissionsEnded, savedDocumentationStartAt, savedDocumentationDeadline, savedStartAt, savedDeadline]);

  const documentationStatus = getSubmissionWindow(savedDocumentationStartAt, savedDocumentationDeadline, now, submissionsEnded);
  const projectStatus = getSubmissionWindow(savedStartAt, savedDeadline, now, submissionsEnded);
  const writesDisabled = !hasSnapshot || loading || readError || savingDeadline || savingDocumentationWindow;

  const submittedCount = squads.filter(squad => Boolean(squad.submission)).length;
  const documentationSubmittedCount = squads.filter(squad => Boolean(squad.documentationSubmission)).length;
  const visibleSquads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return squads.filter(squad => {
      const hasSubmission = Boolean(squad.submission);
      if (filter === 'submitted' && !hasSubmission) return false;
      if (filter === 'missing' && hasSubmission) return false;
      if (!query) return true;
      const fields = [squad.team_name, squad.captain_name, squad.captain_email, squad.problem_statement_title, squad.submission?.title, squad.submission?.summary, squad.documentationSubmission?.documentation_url, ...(squad.participants || []).map(person => `${person.name} ${person.email}`)];
      return fields.some(value => String(value || '').toLowerCase().includes(query));
    });
  }, [squads, filter, search]);

  const pages = useListPagination(visibleSquads, JSON.stringify([filter, search]));

  const writeWindow = async (phase: 1 | 2, clear = false) => {
    if (writesDisabled || write.current || read.current) return;
    const phaseOne = phase === 1;
    const startValue = clear ? null : phaseOne ? documentationStartAt : startAt;
    const endValue = clear ? null : phaseOne ? documentationDeadline : deadline;
    const expectedStart = startValue ? parseIstDateTimeLocal(startValue) : null;
    const expectedEnd = endValue ? parseIstDateTimeLocal(endValue) : null;
    if (!clear && (!expectedStart || !expectedEnd || expectedStart >= expectedEnd)) {
      setNotice({ type: 'error', text: 'Set valid start and end times, with the end later than the start.' });
      return;
    }
    const startKey = phaseOne ? 'documentation_submission_open_at' : 'submission_open_at';
    const endKey = phaseOne ? 'documentation_submission_deadline' : 'submission_deadline';
    const setBusy = phaseOne ? setSavingDocumentationWindow : setSavingDeadline;
    const request = new AbortController();
    write.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    let retryRead = false;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH', signal: request.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ [startKey]: startValue, [endKey]: endValue }),
      });
      const data = await response.json();
      const savedStart: unknown = data?.config?.[startKey];
      const savedEnd: unknown = data?.config?.[endKey];
      if (write.current !== request) return;
      const matches = (actual: unknown, expected: string | null): actual is string | null =>
        isSavedInstant(actual) && (expected === null ? actual === null : actual !== null && Date.parse(actual) === Date.parse(expected));
      if (!response.ok || data?.success !== true ||
        !matches(savedStart, expectedStart) || !matches(savedEnd, expectedEnd)) {
        throw new Error('Unconfirmed submission settings');
      }
      if (phaseOne) {
        phaseOneDirty.current = false;
        setSavedDocumentationStartAt(savedStart);
        setSavedDocumentationDeadline(savedEnd);
        setDocumentationStartAt(toIstDateTimeLocal(savedStart));
        setDocumentationDeadline(toIstDateTimeLocal(savedEnd));
      } else {
        phaseTwoDirty.current = false;
        setSavedStartAt(savedStart);
        setSavedDeadline(savedEnd);
        setStartAt(toIstDateTimeLocal(savedStart));
        setDeadline(toIstDateTimeLocal(savedEnd));
      }
      setNotice({ type: 'success', text: phaseOne
        ? (clear ? 'Phase 1 documentation window cleared.' : 'Phase 1 documentation window saved.')
        : (clear ? 'Submission window cleared. Squads cannot submit until a new window opens.' : 'Submission window saved.') });
    } catch {
      if (write.current === request) {
        setNotice({ type: 'error', text: 'Couldn’t confirm the window change. Check the saved times before trying again.' });
        retryRead = true;
      }
    } finally {
      clearTimeout(timeout);
      if (write.current === request) {
        write.current = null;
        setBusy(false);
        if (retryRead) void load();
      }
    }
  };

  const filterButton = (value: SubmissionFilter, label: string, count: number) => (
    <button key={value} type="button" className="btn-builder-white" aria-pressed={filter === value} onClick={() => setFilter(value)} style={{ borderColor: filter === value ? '#F97316' : '#CBD5E1', background: filter === value ? '#FFF1EB' : '#FFFFFF', fontWeight: 800, padding: '6px 8px', fontSize: 10.5 }}>
      {label} <span style={{ color: '#64748B', marginLeft: 4 }}>{count}</span>
    </button>
  );

  return <section className="dashboard-workspace admin-submission-content" aria-busy={activeView !== 'reports' && loading} style={{ gap: 10 }}>
    <div className="admin-submission-view-tabs" role="group" aria-label="Project submissions views">
      <button
        type="button"
        className={activeView === 'submissions' ? 'btn-builder-orange' : 'btn-builder-white'}
        aria-pressed={activeView === 'submissions'}
        onClick={() => { window.location.hash = 'admin/submissions'; }}
      >
        Submissions
      </button>
      <button
        type="button"
        className={activeView === 'settings' ? 'btn-builder-orange' : 'btn-builder-white'}
        aria-pressed={activeView === 'settings'}
        onClick={() => { window.location.hash = 'admin/submissions?tab=settings'; }}
      >
        Submission windows
      </button>
      <a className={activeView === 'reports' ? 'btn-builder-orange' : 'btn-builder-white'}
        aria-current={activeView === 'reports' ? 'page' : undefined}
        href="#admin/submissions?tab=reports">Project reports</a>
    </div>
    {activeView !== 'reports' && notice && (
      <p
        className={notice.type === 'error' ? 'dash-alert-error' : 'dash-alert-success'}
        role={notice.type === 'error' ? 'alert' : 'status'}
        style={{ margin: 0 }}
      >
        {notice.text}
      </p>
    )}
    {activeView !== 'reports' && readError && (
      <div role="alert">
        <p>Couldn’t load submission settings and the squad list.</p>
        <button type="button" className="btn-builder-white" onClick={() => void load()}>Retry submissions</button>
      </div>
    )}
    {activeView === 'reports' ? <AdminProjectReports apiBase={apiBase} token={token} /> : activeView === 'settings' ? (
      <>
        <div className="dashboard-panel" style={{ padding: 16, borderRadius: 11, boxShadow: '2px 2px 0 #0B0F19' }}>
          <div className="dashboard-eyebrow">// PHASE 1 · DOCUMENTATION LINK</div>
          <h3 className="dashboard-panel-title" style={{ fontSize: 18, margin: '3px 0 4px' }}>Schedule project documentation</h3>
          <p className="dashboard-panel-copy" style={{ fontSize: 12, lineHeight: 1.4 }}>Squads submit one documentation URL during this window. It is separate from Phase 2 project links.</p>
          <form onSubmit={event => { event.preventDefault(); void writeWindow(1); }} style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}><span>Start · IST</span><input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required disabled={writesDisabled} value={documentationStartAt} max={documentationDeadline || undefined} onChange={event => { phaseOneDirty.current = true; setDocumentationStartAt(event.target.value); }} /></label>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}><span>End · IST</span><input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required disabled={writesDisabled} value={documentationDeadline} min={documentationStartAt || undefined} onChange={event => { phaseOneDirty.current = true; setDocumentationDeadline(event.target.value); }} /></label>
            <button type="submit" className="btn-builder-orange" style={{ padding: '8px 12px', fontSize: 12 }} disabled={writesDisabled}>{savingDocumentationWindow ? 'Saving…' : 'Save Phase 1 window'}</button>
            <button type="button" className="btn-builder-white" style={{ padding: '8px 12px', fontSize: 12 }} disabled={(!savedDocumentationStartAt && !savedDocumentationDeadline) || writesDisabled} onClick={() => void writeWindow(1, true)}>Clear window</button>
          </form>
          <p style={{ margin: '7px 0 0', color: '#475569', fontSize: 11 }}><strong>Phase 1 window:</strong> {hasSnapshot ? `${formatIst(savedDocumentationStartAt)} → ${formatIst(savedDocumentationDeadline)}` : 'Unavailable'}</p>
        </div>

        <div className="dashboard-panel" style={{ padding: 16, borderRadius: 11, boxShadow: '2px 2px 0 #0B0F19' }}>
          <div className="dashboard-eyebrow">// PHASE 2 · PROJECT LINKS</div>
          <h3 className="dashboard-panel-title" style={{ fontSize: 18, margin: '3px 0 4px' }}>Schedule project deliverables</h3>
          <p className="dashboard-panel-copy" style={{ fontSize: 12, lineHeight: 1.4 }}>Squads submit project summaries and the artifacts required for their registered path.</p>
          <form onSubmit={event => { event.preventDefault(); void writeWindow(2); }} style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}>
              <span>Start · IST</span>
              <input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required disabled={writesDisabled} value={startAt} max={deadline || undefined} onChange={event => { phaseTwoDirty.current = true; setStartAt(event.target.value); }} />
            </label>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}>
              <span>End · IST</span>
              <input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required disabled={writesDisabled} value={deadline} min={startAt || undefined} onChange={event => { phaseTwoDirty.current = true; setDeadline(event.target.value); }} />
            </label>
            <button type="submit" className="btn-builder-orange" style={{ padding: '8px 12px', fontSize: 12 }} disabled={writesDisabled}>{savingDeadline ? 'Saving…' : 'Save window'}</button>
            <button type="button" className="btn-builder-white" style={{ padding: '8px 12px', fontSize: 12 }} disabled={(!savedStartAt && !savedDeadline) || writesDisabled} onClick={() => void writeWindow(2, true)}>Clear window</button>
          </form>
          <p style={{ margin: '7px 0 0', color: '#475569', fontSize: 11 }}><strong>Current window:</strong> {hasSnapshot ? `${formatIst(savedStartAt)} → ${formatIst(savedDeadline)}` : 'Unavailable'}</p>
        </div>
      </>
    ) : (
      <div className="dashboard-panel" style={{ padding: 16, borderRadius: 11, boxShadow: '2px 2px 0 #0B0F19' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <div><div className="dashboard-eyebrow">// PRIVATE ADMIN REVIEW</div><h3 className="dashboard-panel-title" style={{ fontSize: 18, margin: '3px 0 0' }}>All project submissions</h3></div>
          <button type="button" className="btn-builder-white" style={{ padding: '7px 10px', fontSize: 11 }} onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh list'}</button>
        </div>
        {hasSnapshot && !readError && <>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          {filterButton('all', 'All squads', squads.length)}
          {filterButton('submitted', 'Phase 2 links submitted', submittedCount)}
          {filterButton('missing', projectStatus === 'Closed' ? 'Phase 2 links missing' : 'Phase 2 links not submitted', squads.length - submittedCount)}
          <input aria-label="Search submissions" className="dashboard-control" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search squad, builder, or project" style={{ flex: '1 1 220px', maxWidth: 360, minHeight: 34, padding: '6px 9px' }} />
        </div>
        <div aria-label="Submission schedule" role="group" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, color: '#475569', fontSize: 11 }}>
          <PhaseSummary label="Phase 1 documentation" start={savedDocumentationStartAt} deadline={savedDocumentationDeadline} status={documentationStatus} submitted={documentationSubmittedCount} total={squads.length} />
          <PhaseSummary label="Phase 2 project links" start={savedStartAt} deadline={savedDeadline} status={projectStatus} submitted={submittedCount} total={squads.length} />
        </div>
        </>}
        {loading ? <DashboardLoader>Loading squad submissions…</DashboardLoader> : readError || !hasSnapshot ? null : visibleSquads.length === 0 ? <p className="dashboard-empty">No squads match this view.</p> : (
          <div style={{ display: 'grid', gap: 7 }}>
            <ListPagination label="Project submissions" pagination={pages} />
            {pages.items.map(squad => {
              const submission = squad.submission;
              const links = [['Repository', submission?.github_url], ['Source archive', submission?.source_archive_url], ['Project evidence', submission?.evidence_url], ['Live demo', submission?.live_demo_url], ['Demo video', submission?.demo_video_url], ['Pitch deck', submission?.pitch_deck_url]] as const;
              const documentationHref = safeUrl(squad.documentationSubmission?.documentation_url);
              return <article key={squad.id} style={{ border: '1px solid #CBD5E1', borderRadius: 8, padding: '9px 11px', background: '#FFFFFF' }}>
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div><strong style={{ fontSize: 13 }}>{squad.team_name}</strong><div style={{ color: '#64748B', fontSize: 10.5, marginTop: 2 }}>{squad.table_number ? `Table ${squad.table_number} · ` : ''}{squad.solution_medium || 'Open innovation'} · Captain: {squad.captain_name || '—'}{squad.captain_email ? ` (${squad.captain_email})` : ''}</div></div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    <SubmissionBadge phase={1} submitted={Boolean(squad.documentationSubmission)} status={documentationStatus} />
                    <SubmissionBadge phase={2} submitted={Boolean(submission)} status={projectStatus} />
                  </div>
                </header>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 7, fontSize: 10.5 }}><strong style={{ color: '#475569' }}>Project documentation:</strong>{documentationHref ? <><a href={documentationHref} target="_blank" rel="noopener noreferrer" className="btn-builder-white" style={{ fontSize: 10, padding: '4px 7px' }}>Open documentation ↗</a><span style={{ color: '#64748B' }}>Submitted {formatIst(squad.documentationSubmission?.submitted_at)}</span></> : <span style={{ color: '#C2410C' }}>Not submitted</span>}</div>
                {submission ? <div style={{ marginTop: 7, borderTop: '1px solid #E2E8F0', paddingTop: 7 }}>
                  <h4 style={{ margin: '0 0 5px', fontSize: 13, color: '#0B0F19' }}>{submission.title || 'Untitled project'}</h4>
                  <details style={{ marginBottom: 6 }}><summary style={{ color: '#475569', fontSize: 10.5, cursor: 'pointer' }}>Project summary</summary><p style={{ margin: '5px 0 0', color: '#475569', fontSize: 11, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{submission.summary || 'No project summary provided.'}</p></details>
                  {submission.results_summary && <details><summary>Results summary</summary><p style={{ whiteSpace: 'pre-wrap' }}>{submission.results_summary}</p></details>}
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>{links.map(([label, rawUrl]) => { const href = safeUrl(rawUrl); return href ? <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="btn-builder-white" style={{ fontSize: 10, padding: '4px 7px' }}>{label} ↗</a> : null; })}</div>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 6, color: '#64748B', fontSize: 10 }}>
                    {!!submission.tech_stack?.length && <span><strong>Tech:</strong> {submission.tech_stack.join(', ')}</span>}
                    {!!squad.participants?.length && <span><strong>Squad:</strong> {squad.participants.map(person => person.name).join(', ')}</span>}
                    <span>Updated {formatIst(submission.updated_at || submission.submitted_at)}</span>
                  </div>
                </div> : <p style={{ margin: '6px 0 0', color: '#64748B', fontSize: 11 }}>{squad.problem_statement_title || 'This squad has not submitted deliverables yet.'}</p>}
              </article>;
            })}
          </div>
        )}
      </div>
    )}
  </section>;
}
