import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { TeamData } from '../types';

export default function PaymentWorkspace({ team }: { team: TeamData | null }) {
  const [qr, setQr] = useState('');
  useEffect(() => { if (team?.id) QRCode.toDataURL(`team:${team.id}`, { width: 180, margin: 1 }).then(setQr).catch(() => setQr('')); }, [team?.id]);
  if (!team) return <div className="dash-card"><h2 className="dash-panel-title">No payment record</h2><p className="dash-subtitle">Payment details are available after a squad is registered.</p></div>;
  if (!('payment' in team)) return <div className="dash-card dash-workspace-loading"><span className="dash-loading-mark">•••</span><p>Loading payment status…</p></div>;
  const payment = team.payment;
  const isOnSiteCollection = payment?.provider === 'cash_on_site';
  const isPaid = payment?.status === 'success';
  return <section className="dash-card"><p className="dash-eyebrow">// REGISTRATION PAYMENT</p><h2 className="dash-panel-title">Payment status</h2>{payment ? <><div className="dash-detail-grid"><Detail label="Status" value={payment.status} /><Detail label="Amount" value={`₹${payment.amount}`} /><Detail label="Provider" value={payment.provider} /><Detail label="Receipt" value={payment.receipt} /></div><div style={{ marginTop: 18, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>{isOnSiteCollection && qr && <img src={qr} width="108" height="108" alt="Squad payment collection QR" style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: 8, padding: 5 }}/>}<p className="dash-subtitle" style={{ maxWidth: 460 }}>{isOnSiteCollection ? 'At the onboarding desk, show this QR so staff can find your squad and record cash or UPI collection.' : isPaid ? 'Your online payment has been verified. Your event check-in pass will become available according to event operations.' : 'Online payment is still pending. Complete secure gateway checkout before your squad is confirmed or a check-in pass is issued.'}</p></div></> : <p className="dash-subtitle">No payment has been recorded for this squad.</p>}</section>;
}
function Detail({ label, value }: { label: string; value?: string }) { return <div><span>{label}</span><strong>{value || '—'}</strong></div>; }
