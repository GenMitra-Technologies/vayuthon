import DashboardLoader from '../DashboardLoader';
import { useEffect, useRef, useState } from 'react';

const resources = [
  ['schedule', 'Schedule'],
  ['prizes', 'Prizes'],
  ['sponsors', 'Sponsors'],
  ['rules', 'Rules'],
  ['announcements', 'Announcements'],
] as const;

type Resource = (typeof resources)[number][0];

const labelFor = (resource: string, item: any) => {
  if (resource === 'schedule') return `${item.time_slot || 'TBA'} · ${item.title}`;
  if (resource === 'prizes') return item.rank_or_title;
  if (resource === 'sponsors') return item.name;
  if (resource === 'rules') return item.title;
  return item.message;
};

export default function CoordinatorContentDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [resource, setResource] = useState<Resource>('announcements');
  const [result, setResult] = useState<{ resource: Resource; items: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const read = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const scope = useRef(0);
  const items = result?.resource === resource ? result.items : null;

  const load = async () => {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setLoading(true);
    setError('');
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      if (!token) throw new Error('Sign in again to load event content.');
      const response = await fetch(`${apiBase}/api/coordinator/content/${resource}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      const payload = await response.json();
      if (!response.ok || payload?.success !== true || !Array.isArray(payload.items)) {
        throw new Error(payload?.error || 'Unable to load content.');
      }
      if (read.current === controller) setResult({ resource, items: payload.items });
    } catch (err) {
      if (read.current === controller) {
        setError(controller.signal.aborted ? 'Event content took too long to load.'
          : err instanceof Error ? err.message : 'Unable to load content.');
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
    setResult(null);
    setNotice('');
    void load();
    return () => { scope.current++; read.current?.abort(); read.current = null; };
  }, [apiBase, token, resource]);

  const selectResource = (key: Resource) => {
    if (writing.current || resource === key) return;
    read.current?.abort();
    read.current = null;
    setError('');
    setNotice('');
    setResource(key);
  };

  const setPublished = async (item: any) => {
    if (!token || writing.current || loading || error || !items) return;
    const from = scope.current;
    writing.current = true;
    setSaving(true);
    setNotice('');
    try {
      const response = await fetch(`${apiBase}/api/coordinator/content/${resource}/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isActive: !item.is_active }),
      });
      const payload = await response.json();
      if (!response.ok || payload?.success !== true || typeof payload.item?.is_active !== 'boolean') {
        throw new Error(payload?.error || 'Unable to verify publication status.');
      }
      if (scope.current !== from) return;
      setResult({ resource, items: items.map(entry => entry.id === item.id ? { ...entry, is_active: payload.item.is_active } : entry) });
      setNotice(payload.item.is_active ? 'Item published.' : 'Item unpublished.');
    } catch (err) {
      if (scope.current === from) setError(err instanceof Error ? err.message : 'Unable to update publication status.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return <section className="dashboard-panel">
    <div className="dashboard-eyebrow">// CONTENT WORKSTREAM</div>
    <h1 className="dashboard-panel-title">Publish event content</h1>
    <p className="dashboard-panel-copy">Review public content and publish or unpublish items. Content creation and copy changes remain under administrator review.</p>
    <div className="dashboard-tab-row coordinator-content-tabs" role="tablist" aria-label="Content categories">
      {resources.map(([key, label]) => <button key={key} type="button" className="btn-builder-white" role="tab" aria-selected={resource === key} disabled={saving} onClick={() => selectResource(key)}>{label}</button>)}
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <>
      <p className="dashboard-alert" role="alert">{error}</p>
      <button className="btn-builder-white" type="button" onClick={load}>Retry loading content</button>
    </>}
    <div className="dashboard-list">
      {error ? null : loading || !items ? <DashboardLoader>Loading {resource}…</DashboardLoader> : items.length ? items.map((item) => <article key={item.id} className="dashboard-list-card">
        <div className="dashboard-list-card-copy"><strong>{labelFor(resource, item)}</strong><span>Status: {item.is_active ? 'Published' : 'Hidden'}</span></div>
        <button className="btn-builder-white" type="button" disabled={saving} onClick={() => setPublished(item)}>{item.is_active ? 'Unpublish' : 'Publish'}</button>
      </article>) : <p className="dashboard-empty">No {resource} items.</p>}
    </div>
  </section>;
}
