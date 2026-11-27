import { useCallback, useEffect, useState } from 'react';
import { ReportContent, reportArtifactUrl, reportFields, roundNames } from '../ProjectReport';
import type { ReportNotes, ReportProject } from '../ProjectReport';

type ReportStatus = 'missing' | 'draft' | 'approved' | 'published';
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

  return <section className="dashboard-panel" style={{ padding: 16 }}>
    <h3>Project reports</h3>
    <p>{rows.filter(row => row.notifiedAt).length} of {rows.length} squad leads notified</p>
    {list && !list.canPublish && <p>Reports can be published after official results and judge feedback are released.</p>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void run(async () => {
        setList(await request<ReportList>({ action: 'generate' }));
        setMessage('Drafts are available for all eligible submissions.');
      })}>Generate drafts</button>
      <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void run(async () => {
        const updated = await request<ReportList>();
        setList(updated);
        if (selected) setSelected(updated.squads.find(row => row.id === selected.id) || null);
        setBatch(new Set());
      })}>Refresh list</button>
      <button type="button" className="btn-builder-orange" disabled={busy || !list?.canPublish || !batch.size} onClick={publishBatch}>
        Publish selected ({batch.size})
      </button>
      <label>Show <select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All submissions</option>
        <option value="missing">Missing draft</option>
        <option value="draft">Draft</option>
        <option value="approved">Approved</option>
        <option value="published">Published</option>
        <option value="awaiting">Awaiting notification</option>
      </select></label>
    </div>
    {error && <p role="alert" style={{ whiteSpace: 'pre-wrap' }}>{error}</p>}
    {message && <p role="status">{message}</p>}
    {busy && <p role="status">Working…</p>}
    <ul aria-label="Squad report status">
      {rows.filter(row => filter === 'all' || row.status === filter || (filter === 'awaiting' && row.status === 'published' && !row.notifiedAt)).map(row => (
        <li key={row.id} style={{ marginBlock: 6 }}>
          {row.status === 'approved' && <input type="checkbox" aria-label={`Select ${row.name} for publication`} disabled={busy}
            checked={batch.has(row.id)} onChange={event => {
              const checked = event.target.checked;
              setBatch(current => {
                const next = new Set(current);
                if (checked) next.add(row.id);
                else next.delete(row.id);
                return next;
              });
            }} />}
          {' '}{row.name} · {row.title} · {row.status === 'missing' ? 'Missing draft' : row.status}
          {row.notificationStatus === 'sent' && ' · Lead email sent'}
          {row.notificationStatus === 'queued' && ' · Lead email queued'}
          {row.notificationStatus === 'failed' && ' · Lead email failed'}
          {row.status === 'published' && row.notificationStatus === 'missing' && ' · Lead email unavailable'}
          {row.status !== 'missing' && <> <button type="button" className="btn-builder-white" disabled={busy} onClick={() => open(row)}>Review</button></>}
        </li>
      ))}
    </ul>
    {selected && detail && <section aria-label={`Review report for ${selected.name}`}>
      <h3>{selected.name} report</h3>
      {detail.project ? <ReportContent project={detail.project} notes={!correcting && status !== 'draft' ? { ...emptyNotes, ...detail.report.notes } : undefined} /> : <p>Project submission unavailable.</p>}
      {detail.project && Object.values(detail.project.artifacts).some(url => !reportArtifactUrl(url)) && <p>At least one submitted artifact has an incomplete or unsupported URL.</p>}
      <details>
        <summary>Submitted judge comments ({detail.comments.length})</summary>
        {detail.comments.map((comment, index) => <div key={index}>
          <h4>{roundNames[comment.round]}</h4>
          {reportFields.map(([field, label]) => comment[field] && <p key={field}>{label}: {comment[field]}</p>)}
        </div>)}
      </details>
      {status === 'draft' && <p>Open the submitted artifacts and use the available evidence to write specific feedback. Include two strengths, two priority improvements and up to three next steps.</p>}
      {(status === 'draft' || correcting) && reportFields.map(([field, label]) => (
        <label className="dashboard-field" key={field}>{label}
          <textarea className="dashboard-control" rows={3} maxLength={700} value={notes[field]} disabled={busy}
            onChange={event => setNotes(current => ({ ...current, [field]: event.target.value }))} />
        </label>
      ))}
      {correcting && <label className="dashboard-field">Correction reason
        <input className="dashboard-control" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
      </label>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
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
  </section>;
}
