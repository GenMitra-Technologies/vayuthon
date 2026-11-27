import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';

type Workstream = 'operations' | 'content' | 'both';

interface Coordinator {
  id: string;
  fullName: string;
  email: string;
  can_manage_operations?: boolean;
  can_manage_content?: boolean;
}

function getWorkstream(coordinator: Coordinator): Workstream {
  if (!coordinator.can_manage_content) return 'operations';
  return coordinator.can_manage_operations ? 'both' : 'content';
}

export default function AdminCoordinatorWorkstreams({ apiBase, token }: { apiBase: string; token: string }) {
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-operations`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.coordinators)) {
        throw new Error(result.error || 'Unable to load coordinator workstreams.');
      }
      if (!signal?.aborted) setCoordinators(result.coordinators);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : 'Unable to load coordinator workstreams.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const update = async (coordinator: Coordinator, workstream: Workstream) => {
    if (savingId || loading) return;
    setSavingId(coordinator.id);
    setNotice(undefined);
    const canManageOperations = workstream !== 'content';
    const canManageContent = workstream !== 'operations';
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-capabilities/${encodeURIComponent(coordinator.id)}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ canManageOperations, canManageContent }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to update coordinator workstream.');
      setCoordinators((current) => current.map((item) => item.id === coordinator.id
        ? { ...item, can_manage_operations: canManageOperations, can_manage_content: canManageContent }
        : item));
      setNotice({ error: false, text: `Workstream updated for ${coordinator.fullName}.` });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : 'Unable to update coordinator workstream.' });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="dashboard-panel" aria-labelledby="coordinator-workstreams-title">
      <div className="admin-workspace-toolbar">
        <h3 className="dashboard-panel-title" id="coordinator-workstreams-title">Coordinator workstreams</h3>
        <button className="btn-builder-white" type="button" disabled={loading || savingId !== null} onClick={() => void load()}>
          {loadError ? 'Try again' : 'Refresh workstreams'}
        </button>
      </div>
      <p className="dashboard-panel-copy">Operations coordinators can receive tasks and manage incidents. Content coordinators can publish or hide event content.</p>
      {loading && <DashboardLoader>Loading coordinator workstreams…</DashboardLoader>}
      {loadError && <p role="alert">{loadError}</p>}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {!loading && !loadError && (
        <div className="dashboard-list">
          {coordinators.map((coordinator) => (
            <article className="dashboard-list-card" key={coordinator.id}>
              <div className="dashboard-list-card-copy">
                <strong>{coordinator.fullName}</strong>
                <span>{coordinator.email}</span>
              </div>
              <label className="dashboard-field">
                <span>{savingId === coordinator.id ? 'Saving…' : 'Workstream'}</span>
                <select className="dashboard-control" aria-label={`Workstream for ${coordinator.fullName}`} value={getWorkstream(coordinator)} disabled={savingId !== null} onChange={(event) => void update(coordinator, event.target.value as Workstream)}>
                  <option value="operations">Operations</option>
                  <option value="content">Content</option>
                  <option value="both">Operations + content</option>
                </select>
              </label>
            </article>
          ))}
          {coordinators.length === 0 && <p className="dashboard-empty">No coordinator accounts yet.</p>}
        </div>
      )}
    </section>
  );
}
