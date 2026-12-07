import DashboardLoader from '../DashboardLoader';
import ActionDialog from '../ActionDialog';
import React, { useEffect, useRef, useState } from 'react';

type View = 'overview' | 'tasks' | 'incidents';
const taskTypes: Record<string, string> = { zone: 'Zone management', shift: 'Shift coverage', session: 'Session logistics', volunteers: 'Volunteer coordination', resources: 'Resources', announcements: 'Announcements' };

const shiftFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric', month: 'short', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const shiftTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : `${shiftFormatter.format(date)} IST`;
};

export default function CoordinatorDesk({ apiBase, token, view }: { apiBase: string; token: string | null; view: View }) {
  const [data, setData] = useState<any>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [incident, setIncident] = useState({ title: '', description: '', zone: '', severity: 'medium' });
  const [reportOpen, setReportOpen] = useState(false);
  const [reportError, setReportError] = useState('');
  const read = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const scope = useRef(0);
  const endpoint = view === 'overview' ? 'overview' : view === 'tasks' ? 'assignments' : 'incidents';

  const load = async () => {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setLoading(true);
    setLoadError('');
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      if (!token) throw new Error('Sign in again to load coordinator operations.');
      const response = await fetch(`${apiBase}/api/coordinator/${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) throw new Error(result?.error || 'Unable to load operations.');
      if ((view !== 'incidents' && !Array.isArray(result.assignments))
        || (view !== 'tasks' && !Array.isArray(result.incidents))
        || (view === 'overview' && !['squads', 'builders', 'verifiedVisitors'].every(key => Number.isFinite(result.counts?.[key])))) {
        throw new Error('Coordinator operations returned incomplete data.');
      }
      if (read.current === controller) setData(result);
    } catch (err) {
      if (read.current === controller) {
        setLoadError(controller.signal.aborted ? 'The coordinator workspace took too long to load.'
          : err instanceof Error ? err.message : 'Unable to load operations.');
      }
    } finally {
      window.clearTimeout(timeout);
      if (read.current === controller) {
        read.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setData(null);
    setNotice('');
    setActionError('');
    void load();
    return () => { scope.current++; read.current?.abort(); read.current = null; };
  }, [apiBase, token, endpoint]);

  const updateTask = async (id: string, status: string) => {
    if (!token || writing.current || loading || loadError) return;
    const from = scope.current;
    writing.current = true;
    setSaving(true);
    setNotice('');
    setActionError('');
    try {
      const response = await fetch(`${apiBase}/api/coordinator/assignments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) throw new Error(result?.error || 'Unable to update task.');
      if (scope.current !== from) return;
      setData((current: any) => ({
        ...current,
        assignments: current.assignments.map((task: any) => task.id === id ? { ...task, status: result.assignment?.status ?? status } : task),
      }));
      setNotice('Task status saved.');
      await load();
    } catch (err) {
      if (scope.current === from) setActionError(err instanceof Error ? err.message : 'Unable to update task.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  const reportIncident = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || writing.current || loading || loadError) return;
    const from = scope.current;
    writing.current = true;
    setSaving(true);
    setNotice('');
    setReportError('');
    try {
      const response = await fetch(`${apiBase}/api/coordinator/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(incident),
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) throw new Error(result?.error || 'Unable to report incident.');
      if (scope.current !== from) return;
      if (result.incident?.id) {
        setData((current: any) => ({
          ...current, incidents: [result.incident, ...current.incidents.filter((item: any) => item.id !== result.incident.id)],
        }));
      }
      setIncident({ title: '', description: '', zone: '', severity: 'medium' });
      setReportOpen(false);
      setNotice('Incident reported.');
      await load();
    } catch (err) {
      if (scope.current === from) setReportError(err instanceof Error ? err.message : 'Unable to report incident.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  const recovery = loadError && (
    <>
      <p className="dashboard-alert" role="alert">{loadError}</p>
      <button className="btn-builder-white" type="button" disabled={loading || saving} onClick={load}>Retry loading</button>
    </>
  );
  if (!data) return (
    <section className="dashboard-panel">
      {recovery || <DashboardLoader>Loading coordinator operations…</DashboardLoader>}
    </section>
  );

  if (view === 'overview') {
    const outstanding = (data.assignments || []).filter((task: any) => task.status !== 'done');
    const assignment = outstanding.find((task: any) => task.status === 'in_progress') || outstanding[0];
    const incidents = (data.incidents || []).filter((item: any) => !['resolved', 'closed'].includes(item.status));

    return (
      <section className="dashboard-panel">
        <h1 className="dashboard-panel-title">Coordinator overview</h1>
        <div className="dashboard-list">
          <article className="dashboard-list-card">
            <div className="dashboard-list-card-copy">
              <strong>{assignment ? taskTypes[assignment.assignment_type] || assignment.assignment_type : 'No outstanding assignments'}</strong>
              {assignment && <p>{[assignment.zone, assignment.instructions].filter(Boolean).join(' · ')}</p>}
            </div>
            <a className="btn-builder-white" href="#coordinatorTasks">View tasks ({outstanding.length} outstanding)</a>
          </article>
          <article className="dashboard-list-card">
            <strong>Recent incidents</strong>
            <a className="btn-builder-white" href="#coordinatorIncidents">View incidents ({incidents.length} open)</a>
          </article>
        </div>
        <div className="visitor-stat-grid coordinator-stat-grid">
          <article><span>Squads</span><strong>{data.counts.squads}</strong></article>
          <article><span>Builders</span><strong>{data.counts.builders}</strong></article>
          <article><span>Verified visitors</span><strong>{data.counts.verifiedVisitors}</strong></article>
        </div>
      </section>
    );
  }
  if (view === 'tasks') return <section className="dashboard-panel"><div className="dashboard-eyebrow">// ASSIGNMENTS</div><h1 className="dashboard-panel-title">My operations tasks</h1><p className="dashboard-panel-copy">Only your assigned tasks are listed here.</p>{notice && <p role="status">{notice}</p>}{actionError && <p className="dashboard-alert" role="alert">{actionError}</p>}{recovery}<div className="dashboard-list">{data.assignments.length ? data.assignments.map((task: any) => <article className="dashboard-list-card" key={task.id}><div className="dashboard-list-card-copy"><strong>{taskTypes[task.assignment_type] || task.assignment_type}{task.zone ? ` · ${task.zone}` : ''}</strong><p>{task.instructions}</p>{task.shift_start && <span>{shiftTime(task.shift_start)} {task.shift_end ? `– ${shiftTime(task.shift_end)}` : ''}</span>}</div><label className="dashboard-field"><span>Task status</span><select className="dashboard-control" value={task.status} disabled={saving || loading || Boolean(loadError)} onChange={(event) => updateTask(task.id, event.target.value)}><option value="assigned">Assigned</option><option value="in_progress">In progress</option><option value="done">Done</option><option value="blocked">Blocked</option></select></label></article>) : <p className="dashboard-empty">No operations tasks have been assigned yet.</p>}</div></section>;
  const reporting = saving;

  return (
    <section className="dashboard-panel">
      <div className="admin-workspace-toolbar">
        <div>
          <h1 className="dashboard-panel-title">Incidents</h1>
          <p className="dashboard-panel-copy">Track incidents you reported or were assigned.</p>
        </div>
        <button className="btn-builder-orange" type="button" aria-haspopup="dialog" disabled={reporting || loading || Boolean(loadError)}
          onClick={() => { setReportError(''); setReportOpen(true); }}>
          Report incident
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {recovery}
      <div className="dashboard-list">
        {data.incidents?.length ? data.incidents.map((item: any) => (
          <article className="dashboard-list-card" key={item.id}>
            <div className="dashboard-list-card-copy">
              <strong>{item.title}</strong>
              <span>{item.severity.toUpperCase()} · {item.zone || 'No zone'} · {item.status.replace('_', ' ')}</span>
              <p>{item.description}</p>
            </div>
          </article>
        )) : <p className="dashboard-empty">No incidents reported by or assigned to you.</p>}
      </div>

      {reportOpen && (
        <ActionDialog title="Report an incident" busy={reporting} onClose={() => setReportOpen(false)}>
          {reportError && <p className="dashboard-alert" role="alert">{reportError}</p>}
          <form className="dashboard-form" onSubmit={reportIncident}>
            <div className="dashboard-form-grid">
              <label className="dashboard-field">
                <span>Incident title</span>
                <input className="dashboard-control" data-dialog-initial-focus required minLength={3} maxLength={160} placeholder="e.g. Power issue at registration"
                  disabled={reporting} value={incident.title} onChange={(event) => setIncident({ ...incident, title: event.target.value })} />
              </label>
              <label className="dashboard-field">
                <span>Zone or location <em>Optional</em></span>
                <input className="dashboard-control" maxLength={120} placeholder="e.g. Registration desk"
                  disabled={reporting} value={incident.zone} onChange={(event) => setIncident({ ...incident, zone: event.target.value })} />
              </label>
              <label className="dashboard-field">
                <span>Severity</span>
                <select className="dashboard-control" disabled={reporting} value={incident.severity} onChange={(event) => setIncident({ ...incident, severity: event.target.value })}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </label>
              <label className="dashboard-field dashboard-field-wide">
                <span>What happened?</span>
                <textarea className="dashboard-control dashboard-textarea" required minLength={3} maxLength={2000}
                  placeholder="Describe what happened and the help needed." disabled={reporting} value={incident.description}
                  onChange={(event) => setIncident({ ...incident, description: event.target.value })} />
              </label>
            </div>
            <div className="dashboard-form-actions">
              <button className="btn-builder-white" type="button" disabled={reporting} onClick={() => setReportOpen(false)}>Cancel</button>
              <button className="btn-builder-orange" type="submit" disabled={reporting || loading || Boolean(loadError)}>{reporting ? 'Reporting…' : 'Report incident'}</button>
            </div>
          </form>
        </ActionDialog>
      )}
    </section>
  );
}
