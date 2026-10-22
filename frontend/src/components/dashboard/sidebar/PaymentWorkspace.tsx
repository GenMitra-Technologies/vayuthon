import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { TeamData } from '../types';
import { getCashfreeMode, loadCashfreeCheckout } from '../../../utils/cashfree';
import { openRazorpayCheckout } from '../../../utils/razorpay';

export default function PaymentWorkspace({ team, apiBase, onPaymentUpdated }: { team: TeamData | null; apiBase: string; onPaymentUpdated?: () => void | Promise<void> }) {
  const [qr, setQr] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  useEffect(() => { if (team?.id) QRCode.toDataURL(`team:${team.id}`, { width: 180, margin: 1 }).then(setQr).catch(() => setQr('')); }, [team?.id]);
  if (!team) return <div className="dash-card"><h2 className="dash-panel-title">No payment record</h2><p className="dash-subtitle">Payment details are available after a squad is registered.</p></div>;
  if (!('payment' in team)) return <div className="dash-card dash-workspace-loading"><span className="dash-loading-mark">•••</span><p>Loading payment status…</p></div>;
  const payment = team.payment;
  const isOnSiteCollection = payment?.provider === 'cash_on_site';
  const isPaid = payment?.status === 'success';
  const canRetry = (payment?.provider === 'cashfree' || payment?.provider === 'razorpay') && !isPaid;

  const retryPayment = async () => {
    if (!payment || !canRetry || retrying) return;
    setRetrying(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('vayuthon_token');
      if (!token) throw new Error('Your session has expired. Please sign in again.');

      const retryResponse = await fetch(`${apiBase}/api/squad/payment/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const retryData = await retryResponse.json();
      if (!retryResponse.ok || !retryData.success) throw new Error(retryData.error || 'Unable to restart payment.');

      if (retryData.status === 'confirmed') {
        setMessage({ type: 'success', text: 'Payment was already completed and your squad is now confirmed.' });
        await onPaymentUpdated?.();
        return;
      }

      const orderId = retryData.payment?.orderId;
      const provider = retryData.payment?.provider;
      if (!orderId) throw new Error('The gateway did not return a usable payment order.');
      let paymentId: string | undefined;
      let signature: string | undefined;

      if (provider === 'razorpay') {
        const checkoutKeyId = retryData.payment.checkoutKeyId;
        const amountSubunits = Number(retryData.payment.amountSubunits);
        if (!checkoutKeyId) throw new Error('Razorpay checkout is not configured. Contact event administration.');
        if (!Number.isInteger(amountSubunits) || amountSubunits <= 0) throw new Error('The Razorpay checkout amount is invalid.');
        const result = await openRazorpayCheckout({
          keyId: checkoutKeyId,
          orderId,
          amountSubunits,
          currency: retryData.payment.currency || 'INR',
          customer: retryData.payment.customer || team.captain,
        });
        if (!result) {
          setMessage({ type: 'info', text: 'Checkout was closed before payment completed. You can retry again.' });
          return;
        }
        if (result.razorpay_order_id !== orderId) throw new Error('Razorpay returned an unexpected order. Payment was not confirmed.');
        paymentId = result.razorpay_payment_id;
        signature = result.razorpay_signature;
      } else if (provider === 'cashfree') {
        const paymentSessionId = retryData.payment?.paymentSessionId;
        if (!paymentSessionId) throw new Error('Cashfree did not return a usable checkout session.');
        const Cashfree = await loadCashfreeCheckout();
        const checkoutResult = await Cashfree({ mode: getCashfreeMode() }).checkout({ paymentSessionId, redirectTarget: '_modal' });
        if (checkoutResult.error) throw new Error(checkoutResult.error.message || 'Cashfree checkout could not be opened.');
        if (!checkoutResult.paymentDetails) {
          setMessage({ type: 'info', text: 'Checkout was closed before payment completed. You can retry again.' });
          return;
        }
      } else {
        throw new Error('The selected online payment provider cannot be resumed.');
      }

      const verifyResponse = await fetch(`${apiBase}/api/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider, orderId, paymentId, signature }),
      });
      const verifyData = await verifyResponse.json();
      if (!verifyResponse.ok || !verifyData.success) {
        throw new Error(verifyData.error || 'Payment has not been confirmed yet. You can retry safely.');
      }

      setMessage({ type: 'success', text: 'Payment verified. Your squad registration is confirmed.' });
      await onPaymentUpdated?.();
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Unable to retry payment.' });
    } finally {
      setRetrying(false);
    }
  };

  return <section className="dash-card"><p className="dash-eyebrow">// REGISTRATION PAYMENT</p><h2 className="dash-panel-title">Payment status</h2>{payment ? <><div className="dash-detail-grid"><Detail label="Status" value={payment.status} /><Detail label="Amount" value={`₹${payment.amount}`} /><Detail label="Provider" value={payment.provider} /><Detail label="Receipt" value={payment.receipt} /></div><div style={{ marginTop: 18, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>{isOnSiteCollection && qr && <img src={qr} width="108" height="108" alt="Squad payment collection QR" style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: 8, padding: 5 }}/>}<div style={{ display: 'grid', gap: 12, maxWidth: 560 }}><p className="dash-subtitle" style={{ margin: 0 }}>{isOnSiteCollection ? 'At the onboarding desk, show this QR so staff can find your squad and record cash or UPI collection.' : isPaid ? 'Your online payment has been verified. Your event check-in pass will become available according to event operations.' : 'Online payment is still pending. Complete secure gateway checkout before your squad is confirmed or a check-in pass is issued.'}</p>{canRetry && <button type="button" className="btn-builder-primary" onClick={retryPayment} disabled={retrying} style={{ justifySelf: 'start' }}>{retrying ? 'Opening secure checkout…' : payment.status === 'failed' ? 'Pay again' : 'Continue payment'}</button>}{message && <p role="status" style={{ margin: 0, fontSize: 13, fontWeight: 700, color: message.type === 'success' ? '#047857' : message.type === 'error' ? '#B91C1C' : '#475569' }}>{message.text}</p>}</div></div></> : <p className="dash-subtitle">No payment has been recorded for this squad.</p>}</section>;
}
function Detail({ label, value }: { label: string; value?: string }) { return <div><span>{label}</span><strong>{value || '—'}</strong></div>; }
