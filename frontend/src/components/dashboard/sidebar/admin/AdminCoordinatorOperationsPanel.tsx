import { parseIstDateTimeLocal } from './ist-date-time';
import DashboardLoader from '../../DashboardLoader';
import ConfirmActionDialog from '../../ConfirmActionDialog';
import React, { useCallback, useEffect, useRef, useState } from 'react';

type Tab = 'tasks' | 'assign' | 'assigned';
const taskLabels: Record<string, string> = { zone: 'Zone management', shift: 'Shift coverage', session: 'Session logistics', volunteers: 'Volunteer coordination', resources: 'Resources', announcements: 'Announcements' };

export default function AdminCoordinatorOperationsPanel({ apiBase, token, refreshVersion = 0 }: { apiBase: string; token: string; refreshVersion?: number }) {
  const [tab, setTab] = useState<Tab>('tasks');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const read = useRef<AbortController | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<{ id: string; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [form, setForm] = useState({ assignmentType: 'zone', zone: '', instructions: '', shiftStart: '', shiftEnd: '' });
  const load = useCallback(async () => {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setLoading(true);
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-operations`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true) throw new Error(result?.error || 'Unable to load coordinator tasks.');
      if (!Array.isArray(result.assignments) || !Array.isArray(result.coordinators) ||
        result.assignments.some((row: any) => typeof row?.id !== 'string' || typeof row.status !== 'string') ||
        result.coordinators.some((row: any) => typeof row?.id !== 'string')) {
        throw new Error('The server returned incomplete coordinator tasks.');
      }
      if (read.current === controller) {
        setData(result);
        setLoadError('');
      }
    } catch (err: unknown) {
      if (read.current === controller) {
        setLoadError(err instanceof Error && err.message ? err.message : 'Unable to load coordinator tasks.');
      }
    } finally {
      if (read.current === controller) {
        read.current = null;
        setLoading(false);
      }
    }
  }, [apiBase, token]);
  useEffect(() => { setData(null); setLoadError(''); setError(''); setNotice(''); }, [apiBase, token]);
  useEffect(() => {
    void load();
    return () => {
      const previous = read.current;
      read.current = null;
      previous?.abort();
    };
  }, [load, refreshVersion]);
  const writesDisabled = loading || Boolean(loadError) || !data || saving !== null;
  const request = async (path: string, method: string, body?: unknown) => { const response = await fetch(`${apiBase}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }); const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error); return result; };
  const create = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (writesDisabled) return;
    setError('');
    setNotice('');
    const shiftStart = form.shiftStart ? parseIstDateTimeLocal(form.shiftStart) : null;
    const shiftEnd = form.shiftEnd ? parseIstDateTimeLocal(form.shiftEnd) : null;
    if ((form.shiftStart && !shiftStart) || (form.shiftEnd && !shiftEnd)) {
      setError('Enter valid shift times in IST.');
      return;
    }
    if (shiftStart && shiftEnd && shiftEnd <= shiftStart) {
      setError('Shift end must be after shift start.');
      return;
    }
    setSaving('create');
    try {
      await request('/api/admin/coordinator-assignments', 'POST', { ...form, shiftStart, shiftEnd });
      setForm({ assignmentType: 'zone', zone: '', instructions: '', shiftStart: '', shiftEnd: '' });
      setNotice('Operations task created.');
      await load();
    } catch (err: any) {
      setError(err.message || 'Unable to create task.');
    } finally {
      setSaving(null);
    }
  };
  const setAssignee = async (id: string, coordinatorId: string) => {
    if (writesDisabled) return;
    setSaving(id);
    setError('');
    setNotice('');
    try {
      await request(`/api/admin/coordinator-assignments/${id}`, 'PATCH', { coordinatorId });
      setNotice('Assignment saved.');
      await load();
    } catch (err: any) {
      setError(err.message || 'Unable to update task assignment.');
    } finally {
      setSaving(null);
    }
  };
  const deleteTask = async () => {
    if (!taskToDelete || saving) return;
    if (writesDisabled) { setDeleteError('Reload coordinator tasks before deleting.'); return; }
    setDeleteError('');
    setError('');
    setNotice('');
    setSaving(taskToDelete.id);
    try {
      await request(`/api/admin/coordinator-assignments/${taskToDelete.id}`, 'DELETE');
      setTaskToDelete(null);
      setNotice('Operations task deleted.');
      await load();
    } catch (error) {
      setDeleteError(error instanceof Error && error.message ? error.message : 'Unable to delete task.');
    } finally {
      setSaving(null);
    }
  };
  if (loading && !data) return <DashboardLoader>Loading coordinator tasks…</DashboardLoader>;

  const tasks = data?.assignments || []; const coordinators = data?.coordinators || []; const operationCoordinators = coordinators.filter((item: any) => item.can_manage_operations !== false);
  const taskCard = (task: any) => <article className="dashboard-list-card" key={task.id}><div className="dashboard-list-card-copy"><strong>{taskLabels[task.assignment_type] || task.assignment_type}</strong><span>{task.zone || 'No location specified'}</span><p>{task.instructions}</p></div><label className="dashboard-field"><span>Assigned coordinator</span><select className="dashboard-control" value={task.coordinator_id || ''} disabled={writesDisabled} onChange={(event) => setAssignee(task.id, event.target.value)}><option value="">Unassigned task queue</option>{operationCoordinators.map((coordinator: any) => <option key={coordinator.id} value={coordinator.id}>{coordinator.fullName || coordinator.email || "Coordinator"}</option>)}</select></label><div className="dashboard-card-actions"><span className="dashboard-status-pill">{task.status.replace('_', ' ')}</span>{task.coordinator_id && <button className="btn-builder-white" type="button" disabled={writesDisabled} onClick={() => setAssignee(task.id, '')}>Unassign</button>}<button className="dashboard-danger-button" type="button" disabled={writesDisabled} aria-haspopup="dialog" onClick={() => { setDeleteError(''); setTaskToDelete({ id: task.id, label: taskLabels[task.assignment_type] || task.assignment_type }); }}>Delete</button></div></article>;
  return <div className="dashboard-workspace"><div className="dashboard-tab-row" role="tablist" aria-label="Coordinator administration">{([['tasks', 'Tasks'], ['assign', 'Assign tasks'], ['assigned', 'Assigned tasks']] as const).map(([key, label]) => <button className="btn-builder-white" type="button" role="tab" aria-selected={tab === key} key={key} onClick={() => setTab(key)}>{label}</button>)}</div>{error && <p className="dashboard-alert" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loadError && <div>
      <p className="dashboard-alert" role="alert">{loadError}{data ? ' Showing the last loaded tasks.' : ''}</p>
      <button className="btn-builder-white" type="button" disabled={loading || saving !== null} onClick={() => void load()}>Retry loading tasks</button>
    </div>}
    {tab === 'tasks' && <section className="dashboard-panel"><div className="dashboard-eyebrow">// TASK CREATION</div><h1 className="dashboard-panel-title">Create an operations task</h1><p className="dashboard-panel-copy">New tasks enter the unassigned queue. Assign one when a coordinator is ready to take ownership.</p><form className="dashboard-form" onSubmit={create}><div className="dashboard-form-grid"><label className="dashboard-field"><span>Task category</span><select className="dashboard-control" value={form.assignmentType} onChange={(event) => setForm({ ...form, assignmentType: event.target.value })}>{Object.entries(taskLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="dashboard-field"><span>Zone or location <em>Optional</em></span><input className="dashboard-control" maxLength={120} placeholder="e.g. Main stage" value={form.zone} onChange={(event) => setForm({ ...form, zone: event.target.value })} /></label><label className="dashboard-field dashboard-field-wide"><span>Task instructions</span><textarea className="dashboard-control dashboard-textarea" required minLength={3} maxLength={1500} placeholder="Describe the required outcome, timing, and hand-off details." value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} /></label><label className="dashboard-field"><span>Shift starts (IST) <em>Optional</em></span><input className="dashboard-control" type="datetime-local" value={form.shiftStart} onChange={(event) => setForm({ ...form, shiftStart: event.target.value })} /></label><label className="dashboard-field"><span>Shift ends (IST) <em>Optional</em></span><input className="dashboard-control" type="datetime-local" min={form.shiftStart || undefined} value={form.shiftEnd} onChange={(event) => setForm({ ...form, shiftEnd: event.target.value })} /></label></div><div className="dashboard-form-actions"><button type="submit" className="btn-builder-orange" disabled={writesDisabled}>{saving === 'create' ? 'Creating…' : 'Create task'}</button></div></form></section>}
    {tab === 'assign' && <section className="dashboard-panel"><div className="dashboard-eyebrow">// UNASSIGNED QUEUE</div><h1 className="dashboard-panel-title">Assign tasks</h1><p className="dashboard-panel-copy">Only Operations coordinators are available for task assignment.</p><div className="dashboard-list">{tasks.filter((task: any) => !task.coordinator_id).map(taskCard)}{data && !loading && !loadError && !tasks.some((task: any) => !task.coordinator_id) && <p className="dashboard-empty">No unassigned tasks.</p>}</div></section>}
    {tab === 'assigned' && <section className="dashboard-panel"><div className="dashboard-eyebrow">// ASSIGNED TASKS</div><h1 className="dashboard-panel-title">Coordinator work</h1><p className="dashboard-panel-copy">Reassign a task or return it to the unassigned queue.</p><div className="dashboard-list">{tasks.filter((task: any) => task.coordinator_id).map(taskCard)}{data && !loading && !loadError && !tasks.some((task: any) => task.coordinator_id) && <p className="dashboard-empty">No assigned tasks.</p>}</div></section>}
    {taskToDelete && (
      <ConfirmActionDialog
        title="Delete task?"
        description={`The ${taskToDelete.label} task will be permanently deleted.`}
        confirmLabel="Delete task"
        destructive
        busy={saving === taskToDelete.id}
        error={deleteError}
        onClose={() => setTaskToDelete(null)}
        onConfirm={() => void deleteTask()}
      />
    )}
  </div>;
}
