import DashboardLoader from '../DashboardLoader';
import React, { useCallback, useEffect, useState } from 'react';

type Overview = {
  squads: { total: number; confirmed: number; pending: number };
  visitors: { total: number; paid: number };
  collections: { cash: number; upi: number };
  recentSquads: Array<{ public_id: string; team_name: string; status: string; created_at: string }>;
  recentVisitors: Array<{ public_id: string; full_name: string; payment_status: string; checked_in_at: string }>;
};

const empty: Overview = { squads: { total: 0, confirmed: 0, pending: 0 }, visitors: { total: 0, paid: 0 }, collections: { cash: 0, upi: 0 }, recentSquads: [], recentVisitors: [] };
const money = (amount: number) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

export default function OnboarderOverview({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`${apiBase}/api/onboarder/overview`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load overview.');
      setOverview(data.overview || empty);
    } catch (err: any) { setError(err.message || 'Unable to load overview.'); } finally { setLoading(false); }
  }, [apiBase, token]);
  useEffect(() => { load(); }, [load]);
  const totalCollected = Number(overview?.collections.cash || 0) + Number(overview?.collections.upi || 0);
  return <section className="dashboard-panel"><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start', flexWrap: 'wrap' }}><div><div className="dashboard-eyebrow">// ONBOARDER OVERVIEW</div><h1 className="dashboard-panel-title">Desk snapshot</h1><p className="dashboard-panel-copy">A compact, live operational summary. It loads totals and only the five most recent squads and visitors.</p></div><button className="btn-builder-white" type="button" onClick={load} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button></div>{error && <p className="dashboard-panel-copy" role="alert" style={{ color: '#B91C1C' }}>{error}</p>}{!overview && loading && <DashboardLoader>Loading desk overview…</DashboardLoader>}{overview && <><div className="visitor-stat-grid" style={{ marginTop: 18 }}><article><span>Squads</span><strong>{overview.squads.total}</strong><small>{overview.squads.confirmed} confirmed · {overview.squads.pending} pending</small></article><article><span>Visitors</span><strong>{overview.visitors.total}</strong><small>{overview.visitors.paid} paid admissions</small></article><article><span>Cash collected</span><strong>{money(overview.collections.cash)}</strong><small>Visitor admissions</small></article><article className="visitor-stat-total"><span>Total collected</span><strong>{money(totalCollected)}</strong><small>Cash + UPI visitor fees</small></article></div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, marginTop: 20 }}><div><strong style={{ fontSize: 13 }}>Recent squads</strong><div style={{ marginTop: 8, display: 'grid', gap: 7 }}>{overview.recentSquads.length ? overview.recentSquads.map((squad) => <div key={squad.public_id} style={{ border: '1px solid #E2E8F0', borderRadius: 8, padding: '8px 10px' }}><strong style={{ display: 'block', fontSize: 12 }}>{squad.team_name}</strong><small style={{ color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>{squad.public_id} · {squad.status.replace('_', ' ')}</small></div>) : <p className="dashboard-panel-copy">No squads yet.</p>}</div></div><div><strong style={{ fontSize: 13 }}>Recent visitors</strong><div style={{ marginTop: 8, display: 'grid', gap: 7 }}>{overview.recentVisitors.length ? overview.recentVisitors.map((visitor) => <div key={visitor.public_id} style={{ border: '1px solid #E2E8F0', borderRadius: 8, padding: '8px 10px' }}><strong style={{ display: 'block', fontSize: 12 }}>{visitor.full_name}</strong><small style={{ color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>{visitor.public_id} · {visitor.payment_status.replace('_', ' ')}</small></div>) : <p className="dashboard-panel-copy">No visitors yet.</p>}</div></div></div></>}</section>;
}
