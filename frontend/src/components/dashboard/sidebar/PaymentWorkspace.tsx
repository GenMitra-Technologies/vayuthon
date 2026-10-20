import type { TeamData } from '../types';

export default function PaymentWorkspace({ team }: { team: TeamData | null }) {
  if (!team) return <div className="dash-card"><h2 className="dash-panel-title">No payment record</h2><p className="dash-subtitle">Payment details are available after a squad is registered.</p></div>;
  if (!('payment' in team)) return <div className="dash-card dash-workspace-loading"><span className="dash-loading-mark">•••</span><p>Loading payment status…</p></div>;
  const payment = team.payment;
  return <section className="dash-card"><p className="dash-eyebrow">// REGISTRATION PAYMENT</p><h2 className="dash-panel-title">Payment status</h2>{payment ? <div className="dash-detail-grid"><Detail label="Status" value={payment.status} /><Detail label="Amount" value={`₹${payment.amount}`} /><Detail label="Provider" value={payment.provider} /><Detail label="Receipt" value={payment.receipt} /></div> : <p className="dash-subtitle">No payment has been recorded for this squad.</p>}</section>;
}
function Detail({ label, value }: { label: string; value?: string }) { return <div><span>{label}</span><strong>{value || '—'}</strong></div>; }
