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
    <div className="dashboard-tab-row" style={{ display: 'flex', gap: 8, marginTop: 18 }}>
      {resources.map(([key, label]) => <button key={key} type="button" className="btn-builder-white" onClick={() => setResource(key)} style={{ border: resource === key ? '2px solid #0B0F19' : undefined }}>{label}</button>)}
    </div>
    {error && <p className="visitor-error" style={{ marginTop: 14 }}>{error}</p>}
    <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
      {loading ? <p className="dashboard-panel-copy">Loading {resource}…</p> : items.length ? items.map((item) => <article key={item.id} style={{ border: '1px solid #E2E8F0', borderRadius: 8, padding: 12, display: 'flex', gap: 12, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}><strong style={{ display: 'block' }}>{labelFor(resource, item)}</strong><small style={{ color: '#64748B' }}>Status: {item.is_active ? 'Published' : 'Hidden'}</small></div>
        <button className="btn-builder-white" type="button" disabled={saving === item.id} onClick={() => setPublished(item)}>{item.is_active ? 'Unpublish' : 'Publish'}</button>
      </article>) : <p className="dashboard-panel-copy">No {resource} items.</p>}
    </div>
  </section>;
}
