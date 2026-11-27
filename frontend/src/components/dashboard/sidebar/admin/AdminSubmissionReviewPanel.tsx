import DashboardLoader from '../../DashboardLoader';
import AdminProjectReports from './AdminProjectReports';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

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

type SubmissionFilter = 'all' | 'submitted' | 'missing';

function toIstDateTimeLocal(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).reduce<Record<string, string>>((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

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
  const [filter, setFilter] = useState<SubmissionFilter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingDeadline, setSavingDeadline] = useState(false);
  const [savingDocumentationWindow, setSavingDocumentationWindow] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${apiBase}/api/admin/submissions`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not load submissions.');
      setSquads(Array.isArray(data.squads) ? data.squads : []);
      setSavedStartAt(data.submissionStartAt || null);
      setSavedDeadline(data.submissionDeadline || null);
      setStartAt(toIstDateTimeLocal(data.submissionStartAt));
      setDeadline(toIstDateTimeLocal(data.submissionDeadline));
      setSavedDocumentationStartAt(data.documentationSubmissionStartAt || null);
      setSavedDocumentationDeadline(data.documentationSubmissionDeadline || null);
      setDocumentationStartAt(toIstDateTimeLocal(data.documentationSubmissionStartAt));
      setDocumentationDeadline(toIstDateTimeLocal(data.documentationSubmissionDeadline));
    } catch (error: any) {
      setNotice({ type: 'error', text: error.message || 'Could not load submissions.' });
    } finally { setLoading(false); }
  }, [apiBase, token]);

  useEffect(() => { if (activeView !== 'reports') void load(); }, [activeView, load]);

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

  const saveDeadline = async (event: React.FormEvent) => {
    event.preventDefault();
    if (startAt && deadline && new Date(startAt).getTime() >= new Date(deadline).getTime()) {
      setNotice({ type: 'error', text: 'The end time must be later than the start time.' });
      return;
    }
    setSavingDeadline(true);
    setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ submission_open_at: startAt || null, submission_deadline: deadline || null }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not save the deadline.');
      setNotice({ type: 'success', text: startAt || deadline ? 'Submission window saved.' : 'Submission window cleared. Squads cannot submit until a new window opens.' });
      await load();
    } catch (error: any) {
      setNotice({ type: 'error', text: error.message || 'Could not save the deadline.' });
    } finally { setSavingDeadline(false); }
  };

  const removeDeadline = async () => {
    setSavingDeadline(true);
    setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ submission_open_at: null, submission_deadline: null }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not remove the deadline.');
      setStartAt('');
      setDeadline('');
      setSavedStartAt(null);
      setSavedDeadline(null);
      setNotice({ type: 'success', text: 'Submission window cleared. Squads cannot submit until a new window opens.' });
    } catch (error: any) {
      setNotice({ type: 'error', text: error.message || 'Could not remove the deadline.' });
    } finally { setSavingDeadline(false); }
  };

  const saveDocumentationWindow = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!documentationStartAt || !documentationDeadline) {
      setNotice({ type: 'error', text: 'Set both documentation window start and end times.' });
      return;
    }
    if (new Date(documentationStartAt).getTime() >= new Date(documentationDeadline).getTime()) {
      setNotice({ type: 'error', text: 'The documentation window end must be later than its start.' });
      return;
    }
    setSavingDocumentationWindow(true); setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ documentation_submission_open_at: documentationStartAt, documentation_submission_deadline: documentationDeadline }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not save the documentation window.');
      setNotice({ type: 'success', text: 'Phase 1 documentation window saved.' });
      await load();
    } catch (error: any) { setNotice({ type: 'error', text: error.message || 'Could not save the documentation window.' }); }
    finally { setSavingDocumentationWindow(false); }
  };

  const removeDocumentationWindow = async () => {
    setSavingDocumentationWindow(true); setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ documentation_submission_open_at: null, documentation_submission_deadline: null }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not clear the documentation window.');
      setDocumentationStartAt(''); setDocumentationDeadline(''); setSavedDocumentationStartAt(null); setSavedDocumentationDeadline(null);
      setNotice({ type: 'success', text: 'Phase 1 documentation window cleared.' });
    } catch (error: any) { setNotice({ type: 'error', text: error.message || 'Could not clear the documentation window.' }); }
    finally { setSavingDocumentationWindow(false); }
  };

  const filterButton = (value: SubmissionFilter, label: string, count: number) => (
    <button key={value} type="button" className="btn-builder-white" aria-pressed={filter === value} onClick={() => setFilter(value)} style={{ borderColor: filter === value ? '#F97316' : '#CBD5E1', background: filter === value ? '#FFF1EB' : '#FFFFFF', fontWeight: 800, padding: '6px 8px', fontSize: 10.5 }}>
      {label} <span style={{ color: '#64748B', marginLeft: 4 }}>{count}</span>
    </button>
  );

  return <section className="dashboard-workspace admin-submission-content" aria-busy={activeView !== 'reports' && loading} style={{ gap: 10 }}>
    <div role="group" aria-label="Project submissions views" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
    {activeView === 'reports' ? <AdminProjectReports apiBase={apiBase} token={token} /> : activeView === 'settings' ? (
      <>
        <div className="dashboard-panel" style={{ padding: 16, borderRadius: 11, boxShadow: '2px 2px 0 #0B0F19' }}>
          <div className="dashboard-eyebrow">// PHASE 1 · DOCUMENTATION LINK</div>
          <h3 className="dashboard-panel-title" style={{ fontSize: 18, margin: '3px 0 4px' }}>Schedule project documentation</h3>
          <p className="dashboard-panel-copy" style={{ fontSize: 12, lineHeight: 1.4 }}>Squads submit one documentation URL during this window. It is separate from Phase 2 project links.</p>
          <form onSubmit={saveDocumentationWindow} style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}><span>Start · IST</span><input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required value={documentationStartAt} max={documentationDeadline || undefined} onChange={event => setDocumentationStartAt(event.target.value)} /></label>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}><span>End · IST</span><input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required value={documentationDeadline} min={documentationStartAt || undefined} onChange={event => setDocumentationDeadline(event.target.value)} /></label>
            <button type="submit" className="btn-builder-orange" style={{ padding: '8px 12px', fontSize: 12 }} disabled={savingDocumentationWindow}>{savingDocumentationWindow ? 'Saving…' : 'Save Phase 1 window'}</button>
            <button type="button" className="btn-builder-white" style={{ padding: '8px 12px', fontSize: 12 }} disabled={(!savedDocumentationStartAt && !savedDocumentationDeadline) || savingDocumentationWindow} onClick={() => void removeDocumentationWindow()}>Clear window</button>
          </form>
          <p style={{ margin: '7px 0 0', color: '#475569', fontSize: 11 }}><strong>Phase 1 window:</strong> {formatIst(savedDocumentationStartAt)} → {formatIst(savedDocumentationDeadline)}</p>
        </div>

        <div className="dashboard-panel" style={{ padding: 16, borderRadius: 11, boxShadow: '2px 2px 0 #0B0F19' }}>
          <div className="dashboard-eyebrow">// PHASE 2 · PROJECT LINKS</div>
          <h3 className="dashboard-panel-title" style={{ fontSize: 18, margin: '3px 0 4px' }}>Schedule project deliverables</h3>
          <p className="dashboard-panel-copy" style={{ fontSize: 12, lineHeight: 1.4 }}>Squads submit project summaries and the artifacts required for their registered path.</p>
          <form onSubmit={saveDeadline} style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}>
              <span>Start · IST</span>
              <input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required value={startAt} max={deadline || undefined} onChange={event => setStartAt(event.target.value)} />
            </label>
            <label className="dashboard-field" style={{ minWidth: 220, flex: '0 1 300px', gap: 4 }}>
              <span>End · IST</span>
              <input className="dashboard-control" style={{ minHeight: 36, padding: '6px 9px' }} type="datetime-local" required value={deadline} min={startAt || undefined} onChange={event => setDeadline(event.target.value)} />
            </label>
            <button type="submit" className="btn-builder-orange" style={{ padding: '8px 12px', fontSize: 12 }} disabled={savingDeadline}>{savingDeadline ? 'Saving…' : 'Save window'}</button>
            <button type="button" className="btn-builder-white" style={{ padding: '8px 12px', fontSize: 12 }} disabled={(!savedStartAt && !savedDeadline) || savingDeadline} onClick={() => void removeDeadline()}>Clear window</button>
          </form>
          <p style={{ margin: '7px 0 0', color: '#475569', fontSize: 11 }}><strong>Current window:</strong> {formatIst(savedStartAt)} → {formatIst(savedDeadline)}</p>
        </div>
      </>
    ) : (
      <div className="dashboard-panel" style={{ padding: 16, borderRadius: 11, boxShadow: '2px 2px 0 #0B0F19' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <div><div className="dashboard-eyebrow">// PRIVATE ADMIN REVIEW</div><h3 className="dashboard-panel-title" style={{ fontSize: 18, margin: '3px 0 0' }}>All project submissions</h3></div>
          <button type="button" className="btn-builder-white" style={{ padding: '7px 10px', fontSize: 11 }} onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh list'}</button>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          {filterButton('all', 'All squads', squads.length)}
          {filterButton('submitted', 'Phase 2 links submitted', submittedCount)}
          {filterButton('missing', 'Phase 2 links missing', Math.max(0, squads.length - submittedCount))}
          <input aria-label="Search submissions" className="dashboard-control" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search squad, builder, or project" style={{ flex: '1 1 220px', maxWidth: 360, minHeight: 34, padding: '6px 9px' }} />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, color: '#475569', fontSize: 11 }}>
          <span><strong>Phase 1 documentation:</strong> {documentationSubmittedCount} submitted · {Math.max(0, squads.length - documentationSubmittedCount)} missing</span>
          <span aria-hidden="true">•</span>
          <span><strong>Phase 2 project links:</strong> {submittedCount} submitted · {Math.max(0, squads.length - submittedCount)} missing</span>
        </div>
        {loading ? <DashboardLoader>Loading squad submissions…</DashboardLoader> : visibleSquads.length === 0 ? <p className="dashboard-empty">No squads match this view.</p> : (
          <div style={{ display: 'grid', gap: 7 }}>
            {visibleSquads.map(squad => {
              const submission = squad.submission;
              const links = [['Repository', submission?.github_url], ['Source archive', submission?.source_archive_url], ['Project evidence', submission?.evidence_url], ['Live demo', submission?.live_demo_url], ['Demo video', submission?.demo_video_url], ['Pitch deck', submission?.pitch_deck_url]] as const;
              const documentationHref = safeUrl(squad.documentationSubmission?.documentation_url);
              return <article key={squad.id} style={{ border: '1px solid #CBD5E1', borderRadius: 8, padding: '9px 11px', background: '#FFFFFF' }}>
                <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div><strong style={{ fontSize: 13 }}>{squad.team_name}</strong><div style={{ color: '#64748B', fontSize: 10.5, marginTop: 2 }}>{squad.table_number ? `Table ${squad.table_number} · ` : ''}{squad.solution_medium || 'Open innovation'} · Captain: {squad.captain_name || '—'}{squad.captain_email ? ` (${squad.captain_email})` : ''}</div></div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}><span style={{ borderRadius: 999, padding: '3px 7px', background: squad.documentationSubmission ? '#ECFDF5' : '#FFF7ED', color: squad.documentationSubmission ? '#047857' : '#C2410C', fontSize: 9, fontWeight: 800 }}>PHASE 1 {squad.documentationSubmission ? 'SUBMITTED' : 'MISSING'}</span><span style={{ borderRadius: 999, padding: '3px 7px', background: submission ? '#ECFDF5' : '#FFF7ED', color: submission ? '#047857' : '#C2410C', fontSize: 9, fontWeight: 800 }}>PHASE 2 {submission ? 'SUBMITTED' : 'MISSING'}</span></div>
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
