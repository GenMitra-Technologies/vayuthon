import ListPagination, { useListPagination } from '../../../ListPagination';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ReportContent, ReportJuryEvaluation, reportArtifactUrl, reportFields, roundNames } from '../ProjectReport';
import type { ReportNotes, ReportProject } from '../ProjectReport';
import './admin-project-reports.css';
import ModalPortal from '../../ModalPortal';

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
  report: { status: ReportStatus; notes: Partial<ReportNotes>; revision: number; feedback_judge_id?: string; judge_feedback_submitted?: boolean };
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
  const [reviewTab, setReviewTab] = useState<'feedback' | 'evidence' | 'preview'>('feedback');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const reviewOpener = useRef<HTMLButtonElement>(null);
  const reviewBody = useRef<HTMLDivElement>(null);
  const reviewPanel = useRef<HTMLElement>(null);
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

  function open(row: SquadRow, opener: HTMLButtonElement) {
    reviewOpener.current = opener;
    setConfirmDiscard(false);
    void run(async () => {
      const data = await request<ReportDetail>({ action: 'detail', teamId: row.id });
      setEditor(row, data);
      setReviewTab(data.report.status === 'draft' ? 'feedback' : 'preview');
    });
  }

  function showReviewTab(tab: typeof reviewTab) {
    setReviewTab(tab);
    if (reviewBody.current) reviewBody.current.scrollTop = 0;
    if (reviewPanel.current) reviewPanel.current.scrollTop = 0;
  }

  function closeReview(discard = false) {
    if (busy) return;
    const dirty = reason.trim() || reportFields.some(([field]) => notes[field] !== (detail?.report.notes[field] ?? ''));
    if (dirty && !discard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    setEditor(null, null);
    setError('');
    setMessage('');
    requestAnimationFrame(() => reviewOpener.current?.focus({ preventScroll: true }));
  }

  function change(action: string) {
    if (!selected || !detail) return;
    void run(async () => {
      const includesNotes = action === 'save' || action === 'correct' ||
        (action === 'approve' && detail.report.judge_feedback_submitted === undefined);
      await request({
        action, teamId: selected.id, revision: detail.report.revision,
        notes: includesNotes ? notes : undefined,
        reason: action === 'correct' ? reason : undefined,
      });
      const [updated, data] = await Promise.all([
        request<ReportList>(),
        request<ReportDetail>({ action: 'detail', teamId: selected.id }),
      ]);
      setList(updated);
      setEditor(updated.squads.find(row => row.id === selected.id) || null, data);
      if (action === 'approve' || action === 'correct') showReviewTab('preview');
      if (action === 'reopen') showReviewTab('feedback');
      setMessage(action === 'notify' ? 'Lead notification queued.' : 'Report updated.');
    });
  }

  function publishBatch() {
    if (!list?.canPublish) return;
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
  const legacyDraft = status === 'draft' && detail?.report.judge_feedback_submitted === undefined;
  const canEditDraft = status === 'draft' && (legacyDraft || detail?.report.judge_feedback_submitted === true);
  const feedbackComplete = reportFields.every(([field]) => Boolean(notes[field].trim()));
  const feedbackChanged = reportFields.some(([field]) => notes[field] !== (detail?.report.notes[field] ?? ''));
  const published = rows.filter(row => row.status === 'published');
  const artifacts = Object.entries(detail?.project?.artifacts ?? {}).map(([label, value]) => {
    const url = reportArtifactUrl(value);
    return { label, url, host: url ? new URL(url).hostname : null };
  });
  const judgeComments = detail?.comments.filter(comment => reportFields.some(([field]) => comment[field]?.trim())) ?? [];

  const query = search.trim().toLowerCase();
  const visibleRows = rows.filter(row => {
    const matchesStatus = filter === 'all' || row.status === filter ||
      (filter === 'awaiting' && row.status === 'published' && !row.notifiedAt);
    return matchesStatus && `${row.name} ${row.title}`.toLowerCase().includes(query);
  });

  const pages = useListPagination(visibleRows, JSON.stringify([query, filter]));

  return <section className="dashboard-panel admin-project-reports">
    <header className="admin-project-reports-header">
      <h3 className="admin-project-reports-title">Project reports</h3>
      <div className="admin-project-reports-actions">
        <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void run(async () => {
          setList(await request<ReportList>({ action: 'generate' }));
          setMessage('Drafts generated and judges assigned where submitted scorecards are available.');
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
    </>}
    {!selected && error && <p className="admin-project-reports-notice admin-project-reports-error" role="alert">{error}</p>}
    {!selected && message && <p className="admin-project-reports-notice" role="status">{message}</p>}
    {list && (
      <section className="admin-project-reports-queue" aria-label="Report queue" aria-busy={busy && !selected}>
        {!list.canPublish && <div className="admin-project-reports-publication">
          <div>
            <strong>Report publication is locked</strong>
            <p>Publish official results and release judge feedback to unlock publishing.</p>
          </div>
          <a href="#admin/deliberation">Final Judging &amp; Results →</a>
        </div>}
        <div className="admin-project-reports-toolbar">
          <div className="admin-project-reports-filters">
            <label>Search reports
              <input type="search" className="dashboard-control" placeholder="Squad or project name" value={search}
                onChange={event => setSearch(event.target.value)} />
            </label>
            <label>Status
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
          {list.canPublish && (
            <div className="admin-project-reports-batch">
              <button type="button" className="btn-builder-orange" disabled={busy || !batch.size} onClick={publishBatch}>
                Publish selected ({batch.size})
              </button>
              {batch.size > 0 && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setBatch(new Set())}>Clear selection</button>}
            </div>
          )}
        </div>
        {visibleRows.length === 0 && <p className="admin-project-reports-notice">
          {rows.length ? 'No reports match your search and filter.' : 'No submitted or evaluated projects are available yet.'}
        </p>}
        <ListPagination label="Project reports" pagination={pages} disabled={busy} />
        <ul aria-label="Squad report status" className="admin-project-reports-list">
          {pages.items.map(row => (
            <li key={row.id} className="admin-project-reports-row" data-current={selected?.id === row.id} data-selected={list.canPublish && batch.has(row.id)}>
              <div className="admin-project-reports-identity">
                <strong>{row.name}</strong>
                <span>{row.title}</span>
              </div>
              <div className="admin-project-reports-row-status">
                <span className="admin-project-reports-status" data-status={row.status}>{statusLabels[row.status]}</span>
                {row.status === 'published' && <span>{emailLabels[row.notificationStatus]}</span>}
              </div>
              <div className="admin-project-reports-row-actions">
                {list.canPublish && row.status === 'approved' && <label>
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
                  aria-haspopup="dialog" onClick={event => open(row, event.currentTarget)}>Review</button>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    )}
    {selected && detail && <ModalPortal isOpen onClose={() => closeReview()} maxWidth="900px" labelledBy="project-report-review-title">
      <section className="admin-project-reports-editor" ref={reviewPanel} aria-busy={busy}>
        <header className="admin-project-reports-header">
          <div>
            <h3 id="project-report-review-title" data-dialog-initial-focus tabIndex={-1}>{selected.name} report</h3>
            <span className="admin-project-reports-status" data-status={status}>{statusLabels[detail.report.status]}</span>
          </div>
          <button type="button" className="btn-builder-white" disabled={busy} onClick={() => closeReview()}>Close review</button>
        </header>
        <div className="admin-project-reports-review-nav" role="group" aria-label="Review sections">
          {(status === 'draft' || correcting) && <button type="button" aria-pressed={reviewTab === 'feedback'} onClick={() => showReviewTab('feedback')}>Feedback</button>}
          <button type="button" aria-pressed={reviewTab === 'evidence'} onClick={() => showReviewTab('evidence')}>Project evidence</button>
          <button type="button" aria-pressed={reviewTab === 'preview'} onClick={() => showReviewTab('preview')}>Squad preview</button>
        </div>
        <div className="admin-project-reports-review-body" ref={reviewBody}>
          {reviewTab === 'evidence' && <div className="admin-project-reports-evidence">
            {detail.project ? <>
              <div className="admin-project-reports-evidence-grid">
                <section className="admin-project-reports-evidence-card" aria-labelledby="report-evidence-submission">
                  <h4 id="report-evidence-submission">Submission</h4>
                  <p className="admin-project-reports-evidence-title">{detail.project.title}</p>
                  <p className="project-report-text">{detail.project.summary}</p>
                  {detail.project.resultsSummary && <>
                    <h5>Reported results</h5>
                    <p className="project-report-text">{detail.project.resultsSummary}</p>
                  </>}
                </section>
                <section className="admin-project-reports-evidence-card" aria-labelledby="report-evidence-artifacts">
                  <h4 id="report-evidence-artifacts">Submitted artifacts</h4>
                  {artifacts.length === 0 ? <p>No artifact links were submitted.</p> : (
                    <ul className="admin-project-reports-artifact-list">
                      {artifacts.map(({ label, url, host }) => (
                        <li key={label}>
                          {url ? <a href={url} target="_blank" rel="noreferrer">
                            <span><strong>{label}</strong><small>{host}</small></span>
                            <span aria-hidden="true">↗</span>
                          </a> : <div><strong>{label}</strong><small>Link unavailable</small></div>}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
              <div className="admin-project-reports-evidence-card">
                <ReportJuryEvaluation rounds={detail.project.rounds} floorMinReviews={detail.project.floorMinReviews} showScorecardCounts />
              </div>
            </> : <p>Project submission unavailable.</p>}
            <section className="admin-project-reports-evidence-card" aria-labelledby="report-evidence-comments">
              <h4 id="report-evidence-comments">Submitted judge comments ({judgeComments.length})</h4>
              {judgeComments.length === 0 ? <p>No submitted judge comments are available.</p> :
                judgeComments.map((comment, index) => <details key={index}>
                  <summary>{roundNames[comment.round] ?? 'Evaluation'} · Scorecard {index + 1}</summary>
                  <dl className="admin-project-reports-judge-comments">
                    {reportFields.map(([field, label]) => comment[field]?.trim() && <div key={field}>
                      <dt>{label}</dt><dd className="project-report-text">{comment[field]}</dd>
                    </div>)}
                  </dl>
                </details>)}
            </section>
          </div>}
          {reviewTab === 'feedback' && status === 'draft' && !canEditDraft && <section className="admin-project-reports-evidence-card">
            <h4>Judge feedback</h4>
            <p>{detail.report.feedback_judge_id
              ? 'Waiting for the assigned judge to submit feedback.'
              : detail.comments.length
                ? 'No judge assigned. Close this review and select Generate drafts to assign a judge from the submitted scorecards.'
                : 'No judge assigned. Generate drafts once a judge has submitted a scorecard.'}</p>
          </section>}
          {reviewTab === 'feedback' && (canEditDraft || correcting) && <fieldset className="admin-project-reports-feedback">
            <legend>{canEditDraft && !legacyDraft ? 'Edit submitted feedback' : 'Feedback for the squad'}</legend>
            {reportFields.map(([field, label]) => (
              <div className="dashboard-field" key={field}>
                <div className="admin-project-reports-field-heading">
                  <label htmlFor={`report-${field}`}>{label}</label>
                  <span>{notes[field].length}/700</span>
                </div>
                <p id={`report-${field}-guidance`}>{feedbackGuidance[field]}</p>
                <textarea id={`report-${field}`} aria-describedby={`report-${field}-guidance`}
                  className="dashboard-control" rows={3} maxLength={700} value={notes[field]} disabled={busy}
                  onChange={event => setNotes(current => ({ ...current, [field]: event.target.value }))} />
              </div>
            ))}
          </fieldset>}
          {reviewTab === 'preview' && (detail.project
            ? <ReportContent project={detail.project} notes={status === 'draft' && !canEditDraft ? undefined : notes} />
            : <p>Project submission unavailable.</p>)}
          {reviewTab === 'feedback' && correcting && <label className="dashboard-field">Correction reason
            <input className="dashboard-control" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
          </label>}
        </div>
        {error && <p className="admin-project-reports-notice admin-project-reports-error" role="alert">{error}</p>}
        {message && <p className="admin-project-reports-review-status" role="status">{message}</p>}
        {confirmDiscard ? <div className="admin-project-reports-actions admin-project-reports-editor-actions">
          <strong>Discard unsaved changes?</strong>
          <button type="button" className="btn-builder-white" onClick={() => setConfirmDiscard(false)}>Keep editing</button>
          <button type="button" className="btn-builder-orange" onClick={() => closeReview(true)}>Discard changes</button>
        </div> : <div className="admin-project-reports-actions admin-project-reports-editor-actions">
          {status === 'draft' && <>
            {canEditDraft && <button type="button" className="btn-builder-white" disabled={busy || !feedbackComplete || !feedbackChanged}
              onClick={() => change('save')}>Save edits</button>}
            <button type="button" className="btn-builder-orange" disabled={busy || !detail.project || !canEditDraft || !feedbackComplete || feedbackChanged} onClick={() => change('approve')}>Approve</button>
          </>}
          {status === 'approved' && <>
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => change('reopen')}>Reopen draft</button>
            <button type="button" className="btn-builder-orange" disabled={busy || !list?.canPublish} onClick={() => change('publish')}>Publish report</button>
          </>}
          {status === 'published' && (correcting
            ? <button type="button" className="btn-builder-orange" disabled={busy || reason.trim().length < 5} onClick={() => change('correct')}>Save correction</button>
            : <button type="button" className="btn-builder-white" disabled={busy} onClick={() => { setCorrecting(true); showReviewTab('feedback'); }}>Correct feedback</button>
          )}
          {status === 'published' && ['failed', 'missing'].includes(selected.notificationStatus) && list?.canPublish && !correcting &&
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => change('notify')}>Queue lead email</button>
          }
        </div>}
      </section>
    </ModalPortal>}
  </section>;
}
