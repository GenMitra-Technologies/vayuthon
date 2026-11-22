import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatEventTime } from '../submission-window';
import type { TeamData } from '../types';
import { getCashfreeMode, loadCashfreeCheckout } from '../../../utils/cashfree';
import { openRazorpayCheckout } from '../../../utils/razorpay';

interface PaymentReceipt {
  receiptNumber: string;
  issuedAt: string;
  teamName: string;
  payment: { amount: number; currency: string; transactionRef: string };
  issuer: { organization: string };
}

export default function PaymentWorkspace({ team, apiBase, onPaymentUpdated }: { team: TeamData | null; apiBase: string; onPaymentUpdated?: () => Promise<'confirmed' | 'pending'> }) {
  const [qr, setQr] = useState('');
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [showGatewayPicker, setShowGatewayPicker] = useState(false);
  const [loadingGateways, setLoadingGateways] = useState(false);
  const [gatewayOptions, setGatewayOptions] = useState<Array<'razorpay' | 'cashfree'>>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  useEffect(() => { if (team?.id) QRCode.toDataURL(`team:${team.id}`, { width: 180, margin: 1 }).then(setQr).catch(() => setQr('')); }, [team?.id]);
  if (!team) return <div className="dash-card"><h2 className="dash-panel-title">No payment record</h2><p className="dash-subtitle">Payment details are available after a squad is registered.</p></div>;
  if (!('payment' in team)) return <div className="dash-card dash-workspace-loading"><span className="dash-loading-mark">•••</span><p>Loading payment status…</p></div>;
  const payment = team.payment;
  const isOnSiteCollection = payment?.provider === 'cash_on_site';
  const isPaid = payment?.status === 'success';
  const isConfirmed = team.status === 'confirmed' || team.status === 'checked_in';
  const canRetry = !isConfirmed && (payment?.provider === 'cashfree' || payment?.provider === 'razorpay') && !isPaid;

  const openReceipt = async () => {
    if (receipt) {
      setReceipt(null);
      return;
    }

    setReceiptLoading(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('vayuthon_token');
      if (!token) throw new Error('Your session has expired. Please sign in again.');
      const response = await fetch(`${apiBase}/api/squad/receipt`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.receipt) throw new Error(data.error || 'Could not open your payment receipt.');
      setReceipt(data.receipt);
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not open your payment receipt.' });
    } finally {
      setReceiptLoading(false);
    }
  };

  const checkStatus = async () => {
    if (checkingStatus || retrying || !onPaymentUpdated) return;
    setCheckingStatus(true);
    setMessage(null);
    try {
      const status = await onPaymentUpdated();
      setMessage(status === 'confirmed'
        ? { type: 'success', text: 'Your team registration is confirmed.' }
        : { type: 'info', text: 'Payment confirmation is still pending.' });
    } catch {
      setMessage({ type: 'error', text: 'Could not refresh payment status. Try again.' });
    } finally {
      setCheckingStatus(false);
    }
  };

  const loadGatewayOptions = async () => {
    if (loadingGateways) return;
    if (showGatewayPicker) {
      setShowGatewayPicker(false);
      return;
    }
    setLoadingGateways(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('vayuthon_token');
      if (!token) throw new Error('Your session has expired. Please sign in again.');
      const response = await fetch(`${apiBase}/api/squad/payment/gateways`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load available gateways.');
      setGatewayOptions((data.gateways || []).filter((gateway: string) => gateway === 'razorpay' || gateway === 'cashfree'));
      setShowGatewayPicker(true);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Unable to load available gateways.' });
    } finally {
      setLoadingGateways(false);
    }
  };

  const retryPayment = async (requestedProvider?: 'razorpay' | 'cashfree') => {
    if (!payment || !canRetry || retrying || checkingStatus) return;
    setRetrying(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('vayuthon_token');
      if (!token) throw new Error('Your session has expired. Please sign in again.');

      const retryResponse = await fetch(`${apiBase}/api/squad/payment/retry`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(requestedProvider ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(requestedProvider ? { body: JSON.stringify({ provider: requestedProvider }) } : {}),
      });
      const retryData = await retryResponse.json();
      if (retryResponse.status === 409 && await onPaymentUpdated?.().catch(() => null) === 'confirmed') {
        setMessage({ type: 'success', text: 'Your team registration is confirmed.' });
        return;
      }
      if (!retryResponse.ok || !retryData.success) throw new Error(retryData.error || 'Unable to restart payment.');

      if (retryData.status === 'confirmed') {
        setMessage({ type: 'success', text: 'Payment was already completed and your squad is now confirmed.' });
        await onPaymentUpdated?.().catch(() => {});
        return;
      }

      const orderId = retryData.payment?.orderId;
      const provider = retryData.payment?.provider;
      setShowGatewayPicker(false);
      if (!orderId) throw new Error('The gateway did not return a usable payment order.');
      let paymentId: string | undefined;
      let signature: string | undefined;

      const isSimulated = orderId.startsWith('cf_sim_') || orderId.startsWith('order_sim_') || Boolean(retryData.payment?.paymentSessionId?.startsWith('session_sim_'));

      if (isSimulated) {
        paymentId = `sim_pay_${orderId}`;
        signature = `sim_sig_${orderId}`;
      } else if (provider === 'razorpay') {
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
      await onPaymentUpdated?.().catch(() => {});
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Unable to retry payment.' });
    } finally {
      setRetrying(false);
    }
  };

  return (
    <section className="dash-card">
      <p className="dash-eyebrow">// REGISTRATION PAYMENT</p>
      <h2 className="dash-panel-title">Payment status</h2>
      {payment ? (
        <>
          <div className="dash-detail-grid">
            <Detail label="Status" value={formatPaymentStatus(payment.status)} />
            <Detail label="Amount" value={`₹${payment.amount}`} />
            <Detail label="Provider" value={payment.provider === 'cashfree' ? 'Cashfree' : payment.provider === 'razorpay' ? 'Razorpay' : 'On-site collection'} />
            <Detail label="Receipt" value={payment.receipt} />
          </div>
          <div className="payment-workspace-body">
            {isOnSiteCollection && !isPaid && !isConfirmed && qr && (
              <img className="payment-collection-qr" src={qr} width="108" height="108" alt="Squad payment collection QR" />
            )}
            <div className="payment-workspace-copy">
              <p className="dash-subtitle">
                {isPaid || isConfirmed
                  ? 'Your registration is confirmed. Open your entry pass from the team overview when it is available.'
                  : isOnSiteCollection
                  ? 'At the onboarding desk, show this QR so staff can find your squad and record cash or UPI collection.'
                  : 'Online payment is still pending. Complete secure gateway checkout before your squad is confirmed or a check-in pass is issued.'}
              </p>
              {canRetry && (
                <div className="payment-workspace-actions">
                  <button type="button" className="btn-builder-orange" onClick={() => retryPayment()} disabled={retrying || checkingStatus}>
                    {retrying ? 'Opening secure checkout…' : payment.status === 'failed' ? 'Pay again →' : 'Continue payment →'}
                  </button>
                  <span>Secure checkout via {payment.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'}</span>
                  <button type="button" className="payment-change-gateway" onClick={loadGatewayOptions} disabled={retrying || checkingStatus || loadingGateways}>
                    {loadingGateways ? 'Loading gateways…' : showGatewayPicker ? 'Cancel change' : 'Change gateway'}
                  </button>
                </div>
              )}
              {canRetry && showGatewayPicker && (
                <div className="payment-gateway-picker">
                  <strong>Choose another gateway</strong>
                  <p>Your existing attempt stays in payment history. Only complete payment once.</p>
                  <div>
                    {gatewayOptions.filter((gateway) => gateway !== payment.provider).map((gateway) => (
                      <button key={gateway} type="button" onClick={() => retryPayment(gateway)} disabled={retrying || checkingStatus}>
                        Pay with {gateway === 'razorpay' ? 'Razorpay' : 'Cashfree'} →
                      </button>
                    ))}
                    {gatewayOptions.filter((gateway) => gateway !== payment.provider).length === 0 && <span>No other gateway is currently enabled.</span>}
                  </div>
                </div>
              )}
              {!isPaid && !isConfirmed && onPaymentUpdated && (
                <button type="button" className="btn-builder-white" onClick={checkStatus} disabled={checkingStatus || retrying}>
                  {checkingStatus ? 'Checking payment status…' : 'Check payment status'}
                </button>
              )}
              {isPaid && (
                <button type="button" className="btn-builder-white" onClick={openReceipt} disabled={receiptLoading} aria-expanded={Boolean(receipt)}>
                  {receiptLoading ? 'Loading receipt…' : receipt ? 'Hide receipt' : 'View receipt'}
                </button>
              )}
              {message && <p role="status" className={`payment-workspace-message is-${message.type}`}>{message.text}</p>}
            </div>
          </div>
          {receipt && (
            <section className="dash-card" aria-label="Payment receipt">
              <h3 className="dash-panel-title">Payment receipt</h3>
              <div className="dash-detail-grid">
                <Detail label="Receipt number" value={receipt.receiptNumber} />
                <Detail label="Issued by" value={receipt.issuer.organization} />
                <Detail label="Team" value={receipt.teamName} />
                <Detail label="Issued on" value={formatEventTime(receipt.issuedAt)} />
                <Detail label="Transaction reference" value={receipt.payment.transactionRef} />
                <Detail label="Amount paid" value={new Intl.NumberFormat('en-IN', { style: 'currency', currency: receipt.payment.currency }).format(receipt.payment.amount)} />
              </div>
            </section>
          )}
        </>
      ) : <p className="dash-subtitle">No payment has been recorded for this squad.</p>}
    </section>
  );
}
function Detail({ label, value }: { label: string; value?: string }) { return <div><span>{label}</span><strong>{value || '—'}</strong></div>; }
function formatPaymentStatus(status: string) {
  if (status === 'success') return 'Paid & verified';
  if (status === 'failed') return 'Payment failed';
  if (status === 'refunded') return 'Refunded';
  if (status === 'processing') return 'Processing';
  return 'Payment initiated';
}
