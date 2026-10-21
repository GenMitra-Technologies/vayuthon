import React, { useCallback, useEffect, useState } from 'react';

type Visitor = { id: string; fullName: string; phone?: string; email?: string; organization?: string; purpose?: string; fee: number; paymentStatus: string; paymentMethod?: string; paymentReference?: string; checkedInAt: string };
type Summary = { totalVisitors: number; paidVisitors: number; cashAmount: number; upiAmount: number; totalCollected: number };
const emptySummary: Summary = { totalVisitors: 0, paidVisitors: 0, cashAmount: 0, upiAmount: 0, totalCollected: 0 };
const money = (value: number) => `₹${value.toLocaleString('en-IN')}`;

export default function AdminVisitorPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [summary, setSummary] = useState<Summary>(emptySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/visitors`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load visitor register.');
      setVisitors(data.visitors || []); setSummary(data.summary || emptySummary);
    } catch (err: any) { setError(err.message || 'Unable to load visitor register.'); }
    finally { setLoading(false); }
  }, [apiBase, token]);

  useEffect(() => { load(); }, [load]);

  return <section className="dashboard-panel" style={{ display: 'grid', gap: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><div className="dashboard-eyebrow">// ADMISSION AUDIT</div><h2 className="dashboard-panel-title">Visitor register & collections</h2><p className="dashboard-panel-copy">All entries recorded by onboarder desks, including cash and UPI totals.</p></div><button className="btn-builder-outline" type="button" onClick={load} disabled={loading}>Refresh</button></div>
    <div className="dashboard-stats-grid"><div className="dashboard-stat"><span>Visitors</span><strong>{summary.totalVisitors}</strong></div><div className="dashboard-stat"><span>Paid entries</span><strong>{summary.paidVisitors}</strong></div><div className="dashboard-stat"><span>Cash collected</span><strong>{money(summary.cashAmount)}</strong></div><div className="dashboard-stat"><span>UPI collected</span><strong>{money(summary.upiAmount)}</strong></div><div className="dashboard-stat"><span>Total collected</span><strong>{money(summary.totalCollected)}</strong></div></div>
    {error && <p className="dashboard-panel-copy" role="alert">{error}</p>}
    <div className="dashboard-table-wrap"><table className="dashboard-table"><thead><tr><th>Visitor</th><th>Contact</th><th>Organisation / purpose</th><th>Payment</th><th>UTR / reference</th><th>Recorded</th></tr></thead><tbody>{loading ? <tr><td colSpan={6}>Loading visitor register…</td></tr> : visitors.length === 0 ? <tr><td colSpan={6}>No visitor entries yet.</td></tr> : visitors.map((visitor) => <tr key={visitor.id}><td><strong>{visitor.fullName}</strong></td><td>{visitor.phone || visitor.email || '—'}</td><td>{visitor.organization || '—'}{visitor.purpose && <><br /><small>{visitor.purpose}</small></>}</td><td>{visitor.paymentStatus === 'paid' ? `${money(visitor.fee)} · ${(visitor.paymentMethod || '').toUpperCase()}` : 'No fee required'}</td><td>{visitor.paymentReference || '—'}</td><td>{new Date(visitor.checkedInAt).toLocaleString()}</td></tr>)}</tbody></table></div>
  </section>;
}
