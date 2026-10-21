import React, { useCallback, useEffect, useState } from 'react';

type Visitor = { id: string; fullName: string; phone?: string; organization?: string; fee: number; paymentStatus: string; paymentMethod?: 'cash' | 'upi'; paymentReference?: string; checkedInAt: string };
type Summary = { totalVisitors: number; paidVisitors: number; cashAmount: number; upiAmount: number; totalCollected: number };
const emptySummary: Summary = { totalVisitors: 0, paidVisitors: 0, cashAmount: 0, upiAmount: 0, totalCollected: 0 };
const money = (value: number) => `₹${value.toLocaleString('en-IN')}`;

export default function VisitorDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', organization: '', purpose: '', paymentMethod: 'cash', paymentReference: '' });
  const [message, setMessage] = useState('');
  const [payment, setPayment] = useState({ required: false, fee: 0, mode: 'both' });
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [summary, setSummary] = useState<Summary>(emptySummary);
  const [loading, setLoading] = useState(true);

  const loadVisitors = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/visitors`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load visitor register.');
      setVisitors(data.visitors || []);
      setSummary(data.summary || emptySummary);
    } catch (error: any) {
      setMessage(error.message || 'Unable to load visitor register.');
    } finally {
      setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    fetch(`${apiBase}/api/config`).then((response) => response.json()).then((data) => setPayment({ required: Boolean(data.config?.visitorPaymentRequired), fee: Number(data.config?.visitorFee || 0), mode: data.config?.visitorPaymentMode || 'both' })).catch(() => {});
    loadVisitors();
  }, [apiBase, loadVisitors]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage('');
    const response = await fetch(`${apiBase}/api/onboarder/visitors`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(form) });
    const data = await response.json();
    setMessage(data.success ? 'Visitor entry and payment recorded.' : data.error || 'Unable to record visitor.');
    if (data.success) {
      setForm({ fullName: '', phone: '', email: '', organization: '', purpose: '', paymentMethod: payment.mode === 'upi' ? 'upi' : 'cash', paymentReference: '' });
      loadVisitors();
    }
  };

  return <div style={{ display: 'grid', gap: 16 }}>
    <form className="dashboard-panel" onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
      <div className="dashboard-eyebrow">// VISITOR ADMISSION</div><h1 className="dashboard-panel-title">Record a visitor</h1><p className="dashboard-panel-copy">Register visitor details and collect the configured admission fee at this desk.</p>
      {([['fullName', 'Full name'], ['phone', 'Phone'], ['email', 'Email'], ['organization', 'Organization'], ['purpose', 'Purpose of visit']] as const).map(([key, label]) => <label className="form-label" key={key}>{label}<input required={key === 'fullName'} className="form-input" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}
      {payment.required && <><p className="dashboard-panel-copy">Visitor fee: {money(payment.fee)}</p><label className="form-label">Payment method<select className="form-input" value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}>{payment.mode !== 'upi' && <option value="cash">Cash</option>}{payment.mode !== 'cash' && <option value="upi">UPI</option>}</select></label>{form.paymentMethod === 'upi' && <label className="form-label">UTR number<input required minLength={6} className="form-input" value={form.paymentReference} onChange={(event) => setForm({ ...form, paymentReference: event.target.value })} /></label>}</>}
      <button className="btn-builder-orange" type="submit" style={{ justifySelf: 'start', border: 'none', cursor: 'pointer' }}>Save visitor</button>{message && <p className="dashboard-panel-copy" role="status">{message}</p>}
    </form>
    <section className="dashboard-panel" style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><div><div className="dashboard-eyebrow">// VISITOR REGISTER</div><h2 className="dashboard-panel-title">Today’s collection</h2></div><button className="btn-builder-outline" type="button" onClick={loadVisitors} disabled={loading}>Refresh</button></div>
      <div className="dashboard-stats-grid"><div className="dashboard-stat"><span>Visitors</span><strong>{summary.totalVisitors}</strong></div><div className="dashboard-stat"><span>Cash received</span><strong>{money(summary.cashAmount)}</strong></div><div className="dashboard-stat"><span>UPI received</span><strong>{money(summary.upiAmount)}</strong></div><div className="dashboard-stat"><span>Total collected</span><strong>{money(summary.totalCollected)}</strong></div></div>
      <div className="dashboard-table-wrap"><table className="dashboard-table"><thead><tr><th>Visitor</th><th>Organisation</th><th>Payment</th><th>Reference</th><th>Recorded</th></tr></thead><tbody>{loading ? <tr><td colSpan={5}>Loading visitor register…</td></tr> : visitors.length === 0 ? <tr><td colSpan={5}>No visitors have been recorded yet.</td></tr> : visitors.map((visitor) => <tr key={visitor.id}><td><strong>{visitor.fullName}</strong><br /><small>{visitor.phone || 'No phone recorded'}</small></td><td>{visitor.organization || '—'}</td><td>{visitor.paymentStatus === 'paid' ? `${money(visitor.fee)} · ${(visitor.paymentMethod || '').toUpperCase()}` : 'No fee required'}</td><td>{visitor.paymentReference || '—'}</td><td>{new Date(visitor.checkedInAt).toLocaleString()}</td></tr>)}</tbody></table></div>
    </section>
  </div>;
}
