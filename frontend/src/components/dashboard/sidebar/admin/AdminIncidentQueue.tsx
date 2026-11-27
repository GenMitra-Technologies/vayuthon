import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';

type Incident = {
  id: string;
  title: string;
  severity: string;
  zone?: string;
  description?: string;
  status: string;
};

export default function AdminIncidentQueue({ apiBase, token }: { apiBase: string; token: string }) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [openOnly, setOpenOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-operations`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.incidents)) {
        throw new Error(result.error || 'Unable to load coordinator incidents.');
      }
      if (!signal?.aborted) setIncidents(result.incidents);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : 'Unable to load coordinator incidents.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const updateStatus = async (id: string, status: string) => {
    setSaving(true);
    setUpdateError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-incidents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to update incident.');
      await load();
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Unable to update incident.');
    } finally {
      setSaving(false);
    }
  };

  const visibleIncidents = openOnly ? incidents.filter((incident) => incident.status !== 'resolved') : incidents;

  return (
    <section className="dashboard-panel" aria-labelledby="incident-queue-heading">
      <div className="admin-workspace-toolbar">
        <h3 className="dashboard-panel-title" id="incident-queue-heading">Incident queue</h3>
        <button type="button" className="btn-builder-white" disabled={loading || saving} onClick={() => void load()}>
          {loadError ? 'Try again' : 'Refresh incidents'}
        </button>
      </div>
      <label><input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)} /> Open incidents only</label>
      {loading && <DashboardLoader>Loading incidents…</DashboardLoader>}
      {loadError && <p role="alert">{loadError}</p>}
      {updateError && <p role="alert">{updateError}</p>}
      {!loading && !loadError && (
        <div className="dashboard-list">
          {visibleIncidents.map((incident) => (
            <article className="dashboard-list-card" key={incident.id}>
              <div className="dashboard-list-card-copy">
                <strong>{incident.title}</strong>
                <span>{incident.severity.toUpperCase()} · {incident.zone || 'No zone'}</span>
                <p>{incident.description}</p>
              </div>
              <label className="dashboard-field">
                <span>Status</span>
                <select className="dashboard-control" aria-label={`Status for ${incident.title}`} value={incident.status} disabled={saving} onChange={(event) => void updateStatus(incident.id, event.target.value)}>
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
            </article>
          ))}
          {visibleIncidents.length === 0 && <p className="dashboard-empty">{openOnly ? 'No open incidents.' : 'No incidents reported.'}</p>}
        </div>
      )}
    </section>
  );
}
