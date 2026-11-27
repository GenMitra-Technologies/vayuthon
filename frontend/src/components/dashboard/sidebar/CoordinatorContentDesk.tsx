import DashboardLoader from '../DashboardLoader';
import React, { useEffect, useState } from 'react';

const resources = [
  ['schedule', 'Schedule'],
  ['prizes', 'Prizes'],
  ['sponsors', 'Sponsors'],
  ['rules', 'Rules'],
  ['announcements', 'Announcements'],
] as const;

const labelFor = (resource: string, item: any) => {
  if (resource === 'schedule') return `${item.time_slot || 'TBA'} · ${item.title}`;
  if (resource === 'prizes') return item.rank_or_title;
  if (resource === 'sponsors') return item.name;
  if (resource === 'rules') return item.title;
  return item.message;
};

export default function CoordinatorContentDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [resource, setResource] = useState<(typeof resources)[number][0]>('announcements');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${apiBase}/api/coordinator/content/${resource}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error);
      setItems(result.items || []);
    } catch (err: any) {
      setError(err.message || 'Unable to load content.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [apiBase, token, resource]);

  const setPublished = async (item: any) => {
    setSaving(item.id);
    try {
      const response = await fetch(`${apiBase}/api/coordinator/content/${resource}/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isActive: !item.is_active }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error);
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, is_active: result.item.is_active } : entry));
    } catch (err: any) {
      setError(err.message || 'Unable to update publication status.');
    } finally {
      setSaving(null);
    }
  };

  return <section className="dashboard-panel">
    <div className="dashboard-eyebrow">// CONTENT WORKSTREAM</div>
    <h1 className="dashboard-panel-title">Publish event content</h1>
    <p className="dashboard-panel-copy">Review public content and publish or unpublish items. Content creation and copy changes remain under administrator review.</p>
    <div className="dashboard-tab-row coordinator-content-tabs" role="tablist" aria-label="Content categories">
      {resources.map(([key, label]) => <button key={key} type="button" className="btn-builder-white" role="tab" aria-selected={resource === key} onClick={() => setResource(key)}>{label}</button>)}
    </div>
    {error && <p className="dashboard-alert">{error}</p>}
    <div className="dashboard-list">
      {loading ? <DashboardLoader>Loading {resource}…</DashboardLoader> : items.length ? items.map((item) => <article key={item.id} className="dashboard-list-card">
        <div className="dashboard-list-card-copy"><strong>{labelFor(resource, item)}</strong><span>Status: {item.is_active ? 'Published' : 'Hidden'}</span></div>
        <button className="btn-builder-white" type="button" disabled={saving === item.id} onClick={() => setPublished(item)}>{item.is_active ? 'Unpublish' : 'Publish'}</button>
      </article>) : <p className="dashboard-empty">No {resource} items.</p>}
    </div>
  </section>;
}
