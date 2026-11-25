import ActionDialog from '../../ActionDialog';
import React, { useEffect, useState } from 'react';

type Tab = 'tasks' | 'assign' | 'assigned';
const taskLabels: Record<string, string> = { zone: 'Zone management', shift: 'Shift coverage', session: 'Session logistics', volunteers: 'Volunteer coordination', resources: 'Resources', announcements: 'Announcements' };

export default function AdminCoordinatorOperationsPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [tab, setTab] = useState<Tab>('tasks');
  const [data, setData] = useState<any>({ coordinators: [], assignments: [] });
  const [error, setError] = useState('');
  const [taskToDelete, setTaskToDelete] = useState<{ id: string; label: string } | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [form, setForm] = useState({ assignmentType: 'zone', zone: '', instructions: '', shiftStart: '', shiftEnd: '' });
  const load = async () => { setLoading(true); try { setError(''); const response = await fetch(`${apiBase}/api/admin/coordinator-operations`, { headers: { Authorization: `Bearer ${token}` } }); const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error); setData(result); } catch (err: any) { setError(err.message || 'Unable to load coordinator operations.'); } finally { setLoading(false); } };
  useEffect(() => { load(); }, [apiBase, token]);
  const request = async (path: string, method: string, body?: unknown) => { const response = await fetch(`${apiBase}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }); const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error); return result; };
  const create = async (event: React.FormEvent) => { event.preventDefault(); setError(''); if (form.shiftStart && form.shiftEnd && Date.parse(form.shiftEnd) <= Date.parse(form.shiftStart)) { setError('Shift end must be after shift start.'); return; } setSaving('create'); try { await request('/api/admin/coordinator-assignments', 'POST', { ...form, shiftStart: form.shiftStart || null, shiftEnd: form.shiftEnd || null }); setForm({ assignmentType: 'zone', zone: '', instructions: '', shiftStart: '', shiftEnd: '' }); await load(); } catch (err: any) { setError(err.message || 'Unable to create task.'); } finally { setSaving(null); } };
  const setAssignee = async (id: string, coordinatorId: string) => { setSaving(id); try { await request(`/api/admin/coordinator-assignments/${id}`, 'PATCH', { coordinatorId }); await load(); } catch (err: any) { setError(err.message || 'Unable to update task assignment.'); } finally { setSaving(null); } };
  const deleteTask = async () => {
    if (!taskToDelete || saving) return;
    setDeleteError('');
    setSaving(taskToDelete.id);
    try {
      await request(`/api/admin/coordinator-assignments/${taskToDelete.id}`, 'DELETE');
      setTaskToDelete(null);
      await load();
    } catch (error) {
      setDeleteError(error instanceof Error && error.message ? error.message : 'Unable to delete task.');
    } finally {
      setSaving(null);
    }
  };
  const tasks = data.assignments || []; const coordinators = data.coordinators || []; const operationCoordinators = coordinators.filter((item: any) => item.can_manage_operations !== false);
  const taskCard = (task: any) => <article className="dashboard-list-card" key={task.id}><div className="dashboard-list-card-copy"><strong>{taskLabels[task.assignment_type] || task.assignment_type}</strong><span>{task.zone || 'No location specified'}</span><p>{task.instructions}</p></div><label className="dashboard-field"><span>Assigned coordinator</span><select className="dashboard-control" value={task.coordinator_id || ''} disabled={saving === task.id} onChange={(event) => setAssignee(task.id, event.target.value)}><option value="">Unassigned task queue</option>{operationCoordinators.map((coordinator: any) => <option key={coordinator.id} value={coordinator.id}>{coordinator.fullName}</option>)}</select></label><div className="dashboard-card-actions"><span className="dashboard-status-pill">{task.status.replace('_', ' ')}</span>{task.coordinator_id && <button className="btn-builder-white" type="button" disabled={saving === task.id} onClick={() => setAssignee(task.id, '')}>Unassign</button>}<button className="dashboard-danger-button" type="button" disabled={saving !== null} aria-haspopup="dialog" onClick={() => { setDeleteError(''); setTaskToDelete({ id: task.id, label: taskLabels[task.assignment_type] || task.assignment_type }); }}>Delete</button></div></article>;
  return <div className="dashboard-workspace"><div><button className="btn-builder-white" type="button" disabled={loading || saving !== null} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh tasks'}</button></div><div className="dashboard-tab-row" role="tablist" aria-label="Coordinator administration">{([['tasks', 'Tasks'], ['assign', 'Assign tasks'], ['assigned', 'Assigned tasks']] as const).map(([key, label]) => <button className="btn-builder-white" type="button" role="tab" aria-selected={tab === key} key={key} onClick={() => setTab(key)}>{label}</button>)}</div>{error && <p className="dashboard-alert" role="alert">{error}</p>}
    {tab === 'tasks' && <section className="dashboard-panel"><div className="dashboard-eyebrow">// TASK CREATION</div><h1 className="dashboard-panel-title">Create an operations task</h1><p className="dashboard-panel-copy">New tasks enter the unassigned queue. Assign one when a coordinator is ready to take ownership.</p><form className="dashboard-form" onSubmit={create}><div className="dashboard-form-grid"><label className="dashboard-field"><span>Task category</span><select className="dashboard-control" value={form.assignmentType} onChange={(event) => setForm({ ...form, assignmentType: event.target.value })}>{Object.entries(taskLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="dashboard-field"><span>Zone or location <em>Optional</em></span><input className="dashboard-control" maxLength={120} placeholder="e.g. Main stage" value={form.zone} onChange={(event) => setForm({ ...form, zone: event.target.value })} /></label><label className="dashboard-field dashboard-field-wide"><span>Task instructions</span><textarea className="dashboard-control dashboard-textarea" required minLength={3} maxLength={1500} placeholder="Describe the required outcome, timing, and hand-off details." value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} /></label><label className="dashboard-field"><span>Shift starts <em>Optional</em></span><input className="dashboard-control" type="datetime-local" value={form.shiftStart} onChange={(event) => setForm({ ...form, shiftStart: event.target.value })} /></label><label className="dashboard-field"><span>Shift ends <em>Optional</em></span><input className="dashboard-control" type="datetime-local" min={form.shiftStart || undefined} value={form.shiftEnd} onChange={(event) => setForm({ ...form, shiftEnd: event.target.value })} /></label></div><div className="dashboard-form-actions"><button type="submit" className="btn-builder-orange" disabled={saving === 'create'}>{saving === 'create' ? 'Creating…' : 'Create task'}</button></div></form></section>}
    {tab === 'assign' && <section className="dashboard-panel"><div className="dashboard-eyebrow">// UNASSIGNED QUEUE</div><h1 className="dashboard-panel-title">Assign tasks</h1><p className="dashboard-panel-copy">Only Operations coordinators are available for task assignment.</p><div className="dashboard-list">{tasks.filter((task: any) => !task.coordinator_id).map(taskCard)}{!tasks.some((task: any) => !task.coordinator_id) && <p className="dashboard-empty">No unassigned tasks.</p>}</div></section>}
    {tab === 'assigned' && <section className="dashboard-panel"><div className="dashboard-eyebrow">// ASSIGNED TASKS</div><h1 className="dashboard-panel-title">Coordinator work</h1><p className="dashboard-panel-copy">Reassign a task or return it to the unassigned queue.</p><div className="dashboard-list">{tasks.filter((task: any) => task.coordinator_id).map(taskCard)}{!tasks.some((task: any) => task.coordinator_id) && <p className="dashboard-empty">No assigned tasks.</p>}</div></section>}
    {taskToDelete && (
      <ActionDialog
        title="Delete task?"
        description={<>The <strong>{taskToDelete.label}</strong> task will be permanently deleted.</>}
        maxWidth="440px"
        busy={saving === taskToDelete.id}
        onClose={() => setTaskToDelete(null)}
      >
        {deleteError && <p className="dashboard-alert" role="alert">{deleteError}</p>}
        <div className="dashboard-form-actions">
          <button type="button" className="btn-builder-white" data-dialog-initial-focus disabled={saving === taskToDelete.id}
            onClick={() => setTaskToDelete(null)}>Cancel</button>
          <button type="button" className="dashboard-danger-button" disabled={saving === taskToDelete.id}
            onClick={() => void deleteTask()}>{saving === taskToDelete.id ? 'Deleting…' : 'Delete task'}</button>
        </div>
      </ActionDialog>
    )}
  </div>;
}
