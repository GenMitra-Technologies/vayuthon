import { useCallback, useEffect, useRef, useState } from 'react';
import { ReportContent, reportArtifactUrl, reportFields, roundNames } from '../ProjectReport';
import type { ReportNotes, ReportProject } from '../ProjectReport';
import './admin-project-reports.css';

type ReportStatus = 'missing' | 'draft' | 'approved' | 'published';
const statusLabels: Record<ReportStatus, string> = {
  missing: 'Missing draft', draft: 'Draft', approved: 'Approved', published: 'Published',
};
const emailLabels = { missing: 'Lead email unavailable', queued: 'Lead email queued', failed: 'Lead email failed', sent: 'Lead email sent' };

type SquadRow = {
  id: string;
  name: string;
  title: string;
  status: ReportStatus;
  revision: number | null;
  notifiedAt: string | null;
  notificationStatus: 'missing' | 'queued' | 'failed' | 'sent';
};
type ReportList = { canPublish: boolean; squads: SquadRow[] };
type ReportDetail = {
  report: { status: ReportStatus; notes: Partial<ReportNotes>; revision: number };
  project: ReportProject | null;
  comments: Array<{ round: string; strengths: string | null; improvements: string | null; nextSteps: string | null }>;
};

const emptyNotes: ReportNotes = { strengths: '', improvements: '', nextSteps: '' };
const feedbackGuidance: ReportNotes = {
  strengths: 'Name two specific strengths supported by the demo, submission, or judge observations.',
  improvements: 'Identify the two highest-priority improvements and explain why each matters.',
  nextSteps: 'Give up to three actions in order. Include a concrete success check for the first action.',
};

export default function AdminProjectReports({ apiBase, token }: { apiBase: string; token: string }) {
  const [list, setList] = useState<ReportList | null>(null);
  const [selected, setSelected] = useState<SquadRow | null>(null);
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [notes, setNotes] = useState(emptyNotes);
  const [reason, setReason] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const [batch, setBatch] = useState<Set<string>>(new Set());

  const request = useCallback(async <T,>(body?: Record<string, unknown>): Promise<T> => {
    const response = await fetch(`${apiBase}/api/admin/project-reports`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load project reports.');
    return result;
  }, [apiBase, token]);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update project reports.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void run(async () => {
      const result = await request<ReportList>();
      if (active) setList(result);
    });
    return () => { active = false; };
  }, [request, run]);

  function setEditor(row: SquadRow | null, data: ReportDetail | null) {
    setSelected(row);
    setDetail(data);
    setNotes({ ...emptyNotes, ...data?.report.notes });
    setCorrecting(false);
    setReason('');
  }

  function open(row: SquadRow) {
    void run(async () => {
      const data = await request<ReportDetail>({ action: 'detail', teamId: row.id });
      setEditor(row, data);
      requestAnimationFrame(() => reviewHeading.current?.focus());
    });
  }

  function change(action: string) {
    if (!selected || !detail) return;
    void run(async () => {
      await request({ action, teamId: selected.id, revision: detail.report.revision, notes, reason: action === 'correct' ? reason : undefined });
      const [updated, data] = await Promise.all([
        request<ReportList>(),
        request<ReportDetail>({ action: 'detail', teamId: selected.id }),
      ]);
      setList(updated);
      setEditor(updated.squads.find(row => row.id === selected.id) || null, data);
      setMessage(action === 'notify' ? 'Lead notification queued.' : 'Report updated.');
    });
  }

  function publishBatch() {
    const rows = list?.squads.filter(row => batch.has(row.id) && row.status === 'approved') || [];
    void run(async () => {
      const result = await request<{ publishedCount: number; failures: Array<{ teamId: string; error: string }> }>({
        action: 'publish_batch',
        batch: rows.map(row => ({ teamId: row.id, revision: row.revision })),
      });
      setList(await request<ReportList>());
      setBatch(new Set());
      setEditor(null, null);
      setMessage(`${result.publishedCount} of ${rows.length} selected reports published.`);
      if (result.failures.length) {
        const names = new Map(rows.map(row => [row.id, row.name]));
        setError(result.failures.map(failure => `${names.get(failure.teamId)}: ${failure.error}`).join('\n'));
      }
    });
  }

  const rows = list?.squads || [];
  const status = detail?.report.status;
  const published = rows.filter(row => row.status === 'published');
  const availableArtifacts = detail?.project ? Object.values(detail.project.artifacts) : [];
  const validArtifacts = availableArtifacts.filter(reportArtifactUrl).length;

  const query = search.trim().toLowerCase();
  const visibleRows = rows.filter(row => {
    const matchesStatus = filter === 'all' || row.status === filter ||
      (filter === 'awaiting' && row.status === 'published' && !row.notifiedAt);
    return matchesStatus && `${row.name} ${row.title}`.toLowerCase().includes(query);
  });

  return <section className="dashboard-panel admin-project-reports">
    <header className="admin-project-reports-header">
      <h3>Project reports</h3>
      <div className="admin-project-reports-actions">
        <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void run(async () => {
          setList(await request<ReportList>({ action: 'generate' }));
          setMessage('Drafts are available for all eligible submissions.');
        })}>Generate drafts</button>
        <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void run(async () => {
          const updated = await request<ReportList>();
          setList(updated);
          setBatch(new Set());
          if (selected) {
            const row = updated.squads.find(row => row.id === selected.id);
            if (!row || row.status === 'missing') setEditor(null, null);
            else if (row.revision !== detail?.report.revision) {
              setEditor(row, await request<ReportDetail>({ action: 'detail', teamId: row.id }));
              setMessage('The selected report changed. Its latest version is open.');
            } else setSelected(row);
          }
        })}>Refresh list</button>
      </div>
    </header>
    {list && <>
      <dl className="admin-project-reports-counts">
        <div><dt>Eligible submissions</dt><dd>{rows.length}</dd></div>
        <div><dt>Missing drafts</dt><dd>{rows.filter(row => row.status === 'missing').length}</dd></div>
        <div><dt>In review</dt><dd>{rows.filter(row => row.status === 'draft').length}</dd></div>
        <div><dt>Approved</dt><dd>{rows.filter(row => row.status === 'approved').length}</dd></div>
        <div><dt>Published</dt><dd>{published.length}</dd></div>
      </dl>
      {published.length > 0 && <p className="admin-project-reports-email">
        <strong>Lead emails</strong>
        <span>{published.filter(row => row.notificationStatus === 'sent').length} sent</span>
        <span>{published.filter(row => row.notificationStatus === 'queued').length} queued</span>
        <span>{published.filter(row => row.notificationStatus === 'failed').length} failed</span>
        <span>{published.filter(row => row.notificationStatus === 'missing').length} unavailable</span>
      </p>}
      {!list.canPublish && <p className="admin-project-reports-notice">Publish official results and release judge feedback to enable report publication.</p>}
    </>}
    {error && <p className="admin-project-reports-notice admin-project-reports-error" role="alert">{error}</p>}
    {message && <p className="admin-project-reports-notice" role="status">{message}</p>}
    {busy && <p role="status">Working…</p>}
    {list && <div className={selected && detail ? 'admin-project-reports-workspace has-editor' : 'admin-project-reports-workspace'}>
      <section className="admin-project-reports-queue" aria-label="Report queue">
        <div className="admin-project-reports-filters">
          <label>Search reports
            <input type="search" className="dashboard-control" placeholder="Squad or project name" value={search}
              onChange={event => setSearch(event.target.value)} />
          </label>
          <label>Show
            <select className="dashboard-control" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="all">All submissions</option>
              <option value="missing">Missing draft</option>
              <option value="draft">Draft</option>
              <option value="approved">Approved</option>
              <option value="published">Published</option>
              <option value="awaiting">Awaiting notification</option>
            </select>
          </label>
        </div>
        <div className="admin-project-reports-batch">
          <button type="button" className="btn-builder-orange" disabled={busy || !list.canPublish || !batch.size} onClick={publishBatch}>
            Publish selected ({batch.size})
          </button>
          {batch.size > 0 && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setBatch(new Set())}>Clear selection</button>}
        </div>
        {visibleRows.length === 0 && <p className="admin-project-reports-notice">
          {rows.length ? 'No reports match your search and filter.' : 'No submitted or evaluated projects are available yet.'}
        </p>}
        <ul aria-label="Squad report status" className="admin-project-reports-list">
          {visibleRows.map(row => (
            <li key={row.id} className="admin-project-reports-row" data-current={selected?.id === row.id}>
              <div className="admin-project-reports-identity">
                <strong>{row.name}</strong>
                <span>{row.title}</span>
                <div className="admin-project-reports-row-status">
                  <span className="admin-project-reports-status" data-status={row.status}>{statusLabels[row.status]}</span>
                  {row.status === 'published' && <span>{emailLabels[row.notificationStatus]}</span>}
                </div>
              </div>
              <div className="admin-project-reports-row-actions">
                {row.status === 'approved' && <label>
                  <input type="checkbox" aria-label={`Select ${row.name} for publication`} disabled={busy}
                    checked={batch.has(row.id)} onChange={event => {
                      const checked = event.target.checked;
                      setBatch(current => {
                        const next = new Set(current);
                        if (checked) next.add(row.id);
                        else next.delete(row.id);
                        return next;
                      });
                    }} /> Select
                </label>}
                {row.status !== 'missing' && <button type="button" className="btn-builder-white" disabled={busy}
                  aria-expanded={selected?.id === row.id} onClick={() => open(row)}>Review</button>}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {selected && detail && <section className="admin-project-reports-editor" aria-label={`Review report for ${selected.name}`}>
        <header className="admin-project-reports-header">
          <h3 ref={reviewHeading} tabIndex={-1}>{selected.name} report</h3>
          <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setEditor(null, null)}>Close review</button>
        </header>
        {detail.project ? <>
          <p>{validArtifacts} of {availableArtifacts.length} submitted artifact links have a supported URL. Open them to check access and relevance.</p>
          {detail.project.rounds.length === 0 && <p>Base feedback on the available submission evidence and describe any limitations that matter to the squad.</p>}
          <details open={status === 'draft' || correcting}>
            <summary>Project and jury scores</summary>
            <ReportContent project={detail.project} />
          </details>
        </> : <p>Project submission unavailable.</p>}
        <details>
          <summary>Submitted judge comments ({detail.comments.length})</summary>
          {detail.comments.length === 0 && <p>No submitted judge comments are available.</p>}
          {detail.comments.map((comment, index) => <div key={index}>
            <h4>{roundNames[comment.round]}</h4>
            {reportFields.map(([field, label]) => comment[field] && <p key={field}><strong>{label}</strong> {comment[field]}</p>)}
          </div>)}
        </details>
        {(status === 'draft' || correcting) && reportFields.map(([field, label]) => (
          <div className="dashboard-field" key={field}>
            <label htmlFor={`report-${field}`}>{label}</label>
            <p id={`report-${field}-guidance`}>{feedbackGuidance[field]}</p>
            <textarea id={`report-${field}`} aria-describedby={`report-${field}-guidance`}
              className="dashboard-control" rows={3} maxLength={700} value={notes[field]} disabled={busy}
              onChange={event => setNotes(current => ({ ...current, [field]: event.target.value }))} />
          </div>
        ))}
        {detail.project && <details open={status === 'approved' && !correcting}>
          <summary>Squad report preview</summary>
          <ReportContent project={detail.project} notes={notes} />
        </details>}
        {correcting && <label className="dashboard-field">Correction reason
          <input className="dashboard-control" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
        </label>}
        <div className="admin-project-reports-actions">
          {status === 'draft' && <>
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => change('save')}>Save draft</button>
            <button type="button" className="btn-builder-orange" disabled={busy || !detail.project || reportFields.some(([field]) => !notes[field].trim())} onClick={() => change('approve')}>Approve</button>
          </>}
          {status === 'approved' && <>
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => change('reopen')}>Reopen draft</button>
            <button type="button" className="btn-builder-orange" disabled={busy || !list?.canPublish} onClick={() => change('publish')}>Publish report</button>
          </>}
          {status === 'published' && (correcting
            ? <button type="button" className="btn-builder-orange" disabled={busy || reason.trim().length < 5} onClick={() => change('correct')}>Save correction</button>
            : <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setCorrecting(true)}>Correct feedback</button>
          )}
          {status === 'published' && ['failed', 'missing'].includes(selected.notificationStatus) && list?.canPublish && !correcting &&
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => change('notify')}>Queue lead email</button>
          }
        </div>
      </section>}
    </div>}
  </section>;
}
