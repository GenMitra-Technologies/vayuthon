import { useCallback, useEffect, useState } from 'react';
import ModalPortal from '../ModalPortal';
import { ReportContent, reportFields, roundNames } from './ProjectReport';
import type { ReportNotes, ReportProject } from './ProjectReport';
import './admin/admin-project-reports.css';

type Assignment = { id: string; name: string; title: string; status: string; submitted: boolean };
type Detail = {
  project: ReportProject;
  report: { revision: number; status: string; notes: Partial<ReportNotes> };
  comments: Array<Partial<ReportNotes> & { round: string }>;
  hasOtherReviewers: boolean;
};

const emptyNotes: ReportNotes = { strengths: '', improvements: '', nextSteps: '' };

export default function JudgeProjectReports({ apiBase, token }: { apiBase: string; token: string }) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [listStatus, setListStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [listAttempt, setListAttempt] = useState(0);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [notes, setNotes] = useState<ReportNotes>(emptyNotes);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const request = useCallback(async <T,>(body?: object, signal?: AbortSignal): Promise<T> => {
    const response = await fetch(`${apiBase}/api/judge/project-reports`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load project report assignments.');
    return data;
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    setListStatus('loading');
    setError('');
    void request<{ reports: Assignment[] }>(undefined, controller.signal)
      .then(data => {
        if (!Array.isArray(data.reports)) throw new Error('Could not load project report assignments.');
        if (!controller.signal.aborted) {
          setAssignments(data.reports);
          setListStatus('ready');
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Could not load project reports.');
          setListStatus('error');
        }
      });
    return () => controller.abort();
  }, [request, listAttempt]);

  async function open(assignment: Assignment) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const report = await request<Detail>({ action: 'detail', teamId: assignment.id });
      setNotes({ ...emptyNotes, ...report.report.notes });
      setDetail(report);
      setConfirmDiscard(false);
      setSelected(assignment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the report.');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!selected || !detail || busy) return;
    setBusy(true);
    setError('');
    try {
      await request({ action: 'submit', teamId: selected.id, revision: detail.report.revision, notes });
      setAssignments(current => current.map(row => row.id === selected.id ? { ...row, submitted: true } : row));
      setSelected(null);
      setMessage('Feedback submitted for organizer review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setBusy(false);
    }
  }

  function close(discard = false) {
    if (busy) return;
    if (!discard && reportFields.some(([field]) => notes[field] !== (detail?.report.notes[field] ?? ''))) {
      setConfirmDiscard(true);
      return;
    }
    setSelected(null);
    setError('');
  }

  return <section className="dashboard-panel admin-project-reports">
    <h2 className="dashboard-panel-title">Project report feedback</h2>
    {!selected && error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {listStatus === 'loading' && <p role="status">Loading project report assignments…</p>}
    {listStatus === 'error' && <button type="button" className="btn-builder-white" onClick={() => setListAttempt((attempt) => attempt + 1)}>Retry project report assignments</button>}
    {listStatus === 'ready' && (assignments.length === 0 ? <p>No project reports are assigned to you.</p> :
      <ul className="admin-project-reports-list" aria-label="Assigned project reports">
        {assignments.map(assignment => <li className="admin-project-reports-row" key={assignment.id}>
          <div className="admin-project-reports-identity">
            <strong>{assignment.name}</strong>
            <span>{assignment.title}</span>
            <span>{assignment.status === 'draft' ? assignment.submitted ? 'Submitted to organizers' : 'Feedback required' : assignment.status === 'approved' ? 'Approved' : 'Published'}</span>
          </div>
          <button type="button" className="btn-builder-white" disabled={busy} aria-haspopup="dialog" onClick={() => void open(assignment)}>
            {assignment.status === 'draft' ? 'Review feedback' : 'View report'}
          </button>
        </li>)}
      </ul>)}
    {selected && detail && <ModalPortal isOpen onClose={() => close()} labelledBy="judge-project-report-title" maxWidth="820px">
      <section className="admin-project-reports-editor">
        <header className="admin-project-reports-header">
          <h3 id="judge-project-report-title" tabIndex={-1} data-dialog-initial-focus>{selected.name} report</h3>
          <button type="button" className="btn-builder-white" disabled={busy} onClick={() => close()}>Close review</button>
        </header>
        <div className="admin-project-reports-review-body">
          {detail.report.status === 'draft' ? <>
            <p>{detail.hasOtherReviewers
              ? 'Your scorecard starts the draft. Review the other submitted comments and consolidate them into feedback for the squad.'
              : 'Your scorecard starts the draft. Review and refine the feedback before submitting it to the organizers.'}</p>
            <details>
              <summary>Project and submitted scorecards</summary>
              <ReportContent project={detail.project} />
              {detail.comments.map((comment, index) => (
                <div key={index}>
                  <h4>{roundNames[comment.round]} · Scorecard {index + 1}</h4>
                  {reportFields.map(([field, label]) => comment[field]?.trim() && (
                    <p key={field}><strong>{label}</strong> {comment[field]}</p>
                  ))}
                </div>
              ))}
            </details>
            <fieldset className="admin-project-reports-feedback">
              <legend>Feedback for the squad</legend>
              {reportFields.map(([field, label]) => <label className="dashboard-field" key={field}>
                {label}
                <textarea className="dashboard-control" rows={3} maxLength={700} disabled={busy} value={notes[field]}
                  onChange={event => setNotes(current => ({ ...current, [field]: event.target.value }))} />
              </label>)}
            </fieldset>
          </> : <ReportContent project={detail.project} notes={notes} />}
          {error && <p role="alert">{error}</p>}
        </div>
        {confirmDiscard ? <footer className="admin-project-reports-actions admin-project-reports-editor-actions">
          <strong>Discard unsaved changes?</strong>
          <button type="button" className="btn-builder-white" onClick={() => setConfirmDiscard(false)}>Keep editing</button>
          <button type="button" className="btn-builder-orange" onClick={() => close(true)}>Discard changes</button>
        </footer> : detail.report.status === 'draft' && <footer className="admin-project-reports-actions admin-project-reports-editor-actions">
          <button type="button" className="btn-builder-orange" disabled={busy || reportFields.some(([field]) => !notes[field].trim())}
            onClick={() => void submit()}>{busy ? 'Submitting…' : 'Submit feedback'}</button>
        </footer>}
      </section>
    </ModalPortal>}
  </section>;
}
