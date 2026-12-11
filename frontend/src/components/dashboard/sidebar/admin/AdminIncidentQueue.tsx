import ListPagination, { useListPagination } from '../../../ListPagination';
import DashboardLoader from '../../DashboardLoader';
import { useEffect, useRef, useState } from 'react';

type IncidentStatus = 'open' | 'in_progress' | 'resolved';
type Incident = {
  id: string;
  title: string;
  severity: string;
  zone?: string;
  description?: string;
  status: IncidentStatus;
};

function isStatus(value: unknown): value is IncidentStatus {
  return value === 'open' || value === 'in_progress' || value === 'resolved';
}

function isIncident(value: unknown): value is Incident {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && !!row.id && typeof row.title === 'string' &&
    typeof row.severity === 'string' && isStatus(row.status) &&
    (row.zone == null || typeof row.zone === 'string') &&
    (row.description == null || typeof row.description === 'string');
}

export default function AdminIncidentQueue({ apiBase, token }: { apiBase: string; token: string }) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [openOnly, setOpenOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [saving, setSaving] = useState(false);

  const [saved, setSaved] = useState('');
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const active = useRef<AbortController | null>(null);

  async function load(afterSave = false) {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setLoading(true);
    setLoadError('');
    if (!afterSave) setUpdateError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-operations`, {
        signal: request.signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true || !Array.isArray(result.incidents) ||
        !result.incidents.every(isIncident)) throw new Error('Unable to load coordinator incidents.');
      if (active.current === request) {
        setIncidents(result.incidents);
        setHasSnapshot(true);
      }
    } catch {
      if (active.current === request) setLoadError('Couldn’t refresh incidents. Retry before changing another status.');
    } finally {
      clearTimeout(timeout);
      if (active.current === request) {
        active.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    setHasSnapshot(false);
    setIncidents([]);
    setSaved('');
    setSaving(false);
    void load();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [apiBase, token]);

  async function updateStatus(id: string, status: string) {
    if (active.current || loading || loadError || !hasSnapshot || !isStatus(status) ||
      !incidents.some(row => row.id === id && row.status !== status)) return;
    const request = new AbortController();
    active.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setSaving(true);
    setUpdateError('');
    setSaved('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coordinator-incidents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        signal: request.signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok || result?.success !== true || !isIncident(result.incident) ||
        result.incident.id !== id || result.incident.status !== status) throw new Error('Unconfirmed incident update');
      if (active.current !== request) return;
      setIncidents(rows => rows.map(row => row.id === id ? result.incident : row));
      setSaved('Incident status saved.');
    } catch {
      if (active.current === request) {
        setUpdateError('Couldn’t confirm the incident update. Check its current status before retrying.');
      }
    } finally {
      clearTimeout(timeout);
      if (active.current === request) {
        active.current = null;
        setSaving(false);
        void load(true);
      }
    }
  }

  const visibleIncidents = openOnly ? incidents.filter((incident) => incident.status !== 'resolved') : incidents;
  const pages = useListPagination(visibleIncidents, String(openOnly));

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
      {saved && <p role="status">{saved}</p>}
      {loadError && <p role="alert">{loadError}</p>}
      {updateError && <p role="alert">{updateError}</p>}
      {hasSnapshot && (
        <div className="dashboard-list">
          <ListPagination label="Incidents" pagination={pages} disabled={loading || Boolean(saving)} />
          {pages.items.map((incident) => (
            <article className="dashboard-list-card" key={incident.id}>
              <div className="dashboard-list-card-copy">
                <strong>{incident.title}</strong>
                <span>{incident.severity.toUpperCase()} · {incident.zone || 'No zone'}</span>
                <p>{incident.description}</p>
              </div>
              <label className="dashboard-field">
                <span>Status</span>
                <select className="dashboard-control" aria-label={`Status for ${incident.title}`} value={incident.status} disabled={saving || loading || Boolean(loadError)} onChange={(event) => void updateStatus(incident.id, event.target.value)}>
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
            </article>
          ))}
          {!loading && !loadError && visibleIncidents.length === 0 && <p className="dashboard-empty">{openOnly ? 'No open incidents.' : 'No incidents reported.'}</p>}
        </div>
      )}
    </section>
  );
}
