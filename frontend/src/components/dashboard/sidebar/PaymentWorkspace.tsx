import DashboardLoader from '../DashboardLoader';
import { useEffect, useId, useState } from 'react';
import QRCode from 'qrcode';
import PaymentReceipt, { getInvoiceNumber, type PaymentReceiptData } from './PaymentReceipt';
import type { TeamData } from '../types';
import { getCashfreeMode, loadCashfreeCheckout } from '../../../utils/cashfree';
import { openRazorpayCheckout } from '../../../utils/razorpay';
import { getRegistrationPlan } from '../../../../../shared/registration-plans';

export default function PaymentWorkspace({ team, apiBase, loadFailed = false, onRetryLoad, onPaymentUpdated }: {
  team: TeamData | null;
  apiBase: string;
  loadFailed?: boolean;
  onRetryLoad?: () => void;
  onPaymentUpdated?: () => Promise<'confirmed' | 'pending'>;
}) {
  const planPickerId = useId();
  const [qr, setQr] = useState('');
  const [receipts, setReceipts] = useState<PaymentReceiptData[]>([]);
  const [receiptIndex, setReceiptIndex] = useState(0);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusConfirmedTeam, setStatusConfirmedTeam] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [showPlanPicker, setShowPlanPicker] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);
  const [cashfreeCancellationPending, setCashfreeCancellationPending] = useState(false);
  const [planRefreshNeeded, setPlanRefreshNeeded] = useState(false);
  const [showGatewayPicker, setShowGatewayPicker] = useState(false);
  const [loadingGateways, setLoadingGateways] = useState(false);
  const [gatewayOptions, setGatewayOptions] = useState<Array<'razorpay' | 'cashfree'>>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  useEffect(() => { if (team?.id) QRCode.toDataURL(`team:${team.id}`, { width: 180, margin: 1 }).then(setQr).catch(() => setQr('')); }, [team?.id]);
  useEffect(() => {
    if (team?.status === 'confirmed' || team?.status === 'checked_in') setStatusConfirmedTeam(null);
  }, [team?.id, team?.status]);
  if (!team) return <div className="dashboard-panel dashboard-workspace-panel"><h2 className="dashboard-panel-title">No payment record</h2><p className="dashboard-panel-copy">Payment details are available after a squad is registered.</p></div>;
  if (!('payment' in team)) {
    if (loadFailed) return (
      <section className="dashboard-panel dashboard-workspace-panel">
        <h2 className="dashboard-panel-title">Couldn’t load payment status</h2>
        <p role="alert">Retry the status check before attempting another payment.</p>
        <button type="button" className="btn-builder-orange" onClick={onRetryLoad}>Retry loading payment status</button>
      </section>
    );
    return <DashboardLoader>Loading payment status…</DashboardLoader>;
  }
  const deferredBalance = Math.max(0, Number(team.originalPrice || 0) - Number(team.couponDiscount || 0) - Number(team.amountPaid || 0));
  const isDeferredPayment = !team.payment && team.status === 'pending_payment' && deferredBalance > 0;
  const payment = team.payment ?? (isDeferredPayment ? {
    orderId: '', provider: 'deferred', amount: deferredBalance, status: 'created', receipt: '',
  } : null);
  const isOnSiteCollection = payment?.provider === 'cash_on_site';
  const isPaid = payment?.status === 'success';
  const receipt = receipts[receiptIndex];
  const hasReceipt = team.hasPaymentReceipt ?? (isPaid && Number(payment?.amount) > 0);
  const confirmedByStatusCheck = statusConfirmedTeam === team.id;
  const isConfirmed = team.status === 'confirmed' || team.status === 'checked_in' || confirmedByStatusCheck;
  const planOptions = team.planChangeOptions ?? [];
  const canChangePlan = !team.checkoutClosed && team.status === 'pending_payment' && !isPaid && !isConfirmed && planOptions.length > 0;
  const cancelsCheckout = team.planChangeCancelsCheckout === true;
  const selectedPlan = planOptions.find(plan => plan.id === selectedPlanId);
  const canRetry = !team.checkoutClosed && !cashfreeCancellationPending && !planRefreshNeeded && !isConfirmed && (isDeferredPayment || payment?.provider === 'cashfree' || payment?.provider === 'razorpay') && !isPaid;

  const savePlan = async () => {
    if (!canChangePlan || !selectedPlan || !team.registrationPlan || savingPlan || retrying || checkingStatus || !onPaymentUpdated) return;
    setSavingPlan(true);
    setMessage(null);
    try {
      const token = localStorage.getItem('vayuthon_token');
      if (!token) throw new Error('Your session has expired. Please sign in again.');
      setPlanRefreshNeeded(true);
      const response = await fetch(`${apiBase}/api/squad/payment/plan`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: selectedPlan.id, currentPlan: team.registrationPlan, expectedPrice: selectedPlan.price,
          ...(cancelsCheckout ? { cancelCheckout: true } : {}) }),
        signal: AbortSignal.timeout(cancelsCheckout ? 20000 : 12000),
      });
      const data = await response.json();
      if ((response.status === 202 && data.cancellationPending) || (cancelsCheckout && response.status >= 500)) {
        setCashfreeCancellationPending(true);
        setPlanRefreshNeeded(false);
        setMessage(response.status === 202
          ? { type: 'info', text: 'Cashfree is cancelling the old checkout. Check cancellation before paying.' }
          : { type: 'error', text: 'Could not confirm cancellation. Check cancellation before continuing.' });
        return;
      }
      setCashfreeCancellationPending(false);
      setShowPlanPicker(false);
      setSelectedPlanId('');
      const status = await onPaymentUpdated().catch(() => null);
      if (status) setPlanRefreshNeeded(false);
      if (status === 'confirmed') {
        setStatusConfirmedTeam(team.id);
        setMessage({ type: 'info', text: 'Payment is confirmed. Your registration plan is locked.' });
      } else if (!response.ok || !data.success) {
        setMessage({ type: 'error', text: data.error || 'Could not confirm the change. Check payment status before continuing.' });
      } else {
        setMessage(status
          ? { type: 'success', text: `Plan changed to ${selectedPlan.name}. No payment was taken.` }
          : { type: 'info', text: 'The plan was saved. Check payment status to see the updated amount before paying.' });
      }
    } catch (error) {
      if (cancelsCheckout && !(error instanceof Error && error.message === 'Your session has expired. Please sign in again.')) {
        setCashfreeCancellationPending(true);
        setPlanRefreshNeeded(false);
      } else {
        setShowPlanPicker(false);
        setSelectedPlanId('');
      }
      setMessage({ type: 'error', text: error instanceof Error && error.message === 'Your session has expired. Please sign in again.'
        ? error.message : 'Could not confirm the change. Check payment status before continuing.' });
    } finally {
      setSavingPlan(false);
    }
  };

  const openReceipt = async () => {
    if (receipt) {
      setReceipts([]);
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
      if (!response.ok || !data.receipt) throw new Error(data.error || 'Could not open your paid invoice.');
      setReceiptIndex(0);
      setReceipts(data.receipts ?? [data.receipt]);
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not open your paid invoice.' });
    } finally {
      setReceiptLoading(false);
    }
  };

  const checkStatus = async () => {
    if (checkingStatus || retrying || savingPlan || !onPaymentUpdated) return;
    setCheckingStatus(true);
    setMessage(null);
    try {
      let providerConfirmed = false;
      let providerUnavailable = false;
      if (payment?.orderId && ['cashfree', 'razorpay'].includes(payment.provider)
          && (['created', 'processing'].includes(payment.status) || (payment.provider === 'cashfree' && payment.status === 'failed'))) {
        try {
          const token = localStorage.getItem('vayuthon_token');
          if (!token) throw new Error('Your session has expired. Please sign in again.');
          const response = await fetch(`${apiBase}/api/squad/payment/reconcile`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(12000),
          });
          const data = await response.json();
          if (!response.ok || !data?.success || !['confirmed', 'pending_payment'].includes(data.status)) {
            throw new Error('Unable to check your payment with the gateway.');
          }
          providerConfirmed = data.status === 'confirmed';
        } catch {
          providerUnavailable = true;
        }
      }

      const status = await onPaymentUpdated().catch(() => null);
      if (status && !providerUnavailable) setPlanRefreshNeeded(false);
      if (providerConfirmed || status === 'confirmed') {
        setStatusConfirmedTeam(team.id);
        setMessage({ type: 'success', text: 'Your team registration is confirmed.' });
      } else if (providerUnavailable || !status) {
        setMessage({ type: 'error', text: 'Could not refresh payment status. Try again.' });
      } else {
        setMessage({ type: 'info', text: 'Payment confirmation is still pending.' });
      }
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
    if (!payment || !canRetry || retrying || checkingStatus || savingPlan) return;
    setRetrying(true);
    setMessage(null);
    let refreshStartedCheckout = false;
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
      refreshStartedCheckout = isDeferredPayment;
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

      refreshStartedCheckout = false;
      setMessage({ type: 'success', text: 'Payment verified. Your squad registration is confirmed.' });
      await onPaymentUpdated?.().catch(() => {});
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Unable to retry payment.' });
    } finally {
      if (refreshStartedCheckout) await onPaymentUpdated?.().catch(() => null);
      setRetrying(false);
    }
  };

  return (
    <section className="dashboard-panel dashboard-workspace-panel">
      <p className="dashboard-eyebrow">// REGISTRATION PAYMENT</p>
      <h2 className="dashboard-panel-title">Payment status</h2>
      {payment ? (
        <>
          <div className="dash-detail-grid">
            <Detail label="Status" value={confirmedByStatusCheck && !isPaid ? 'Registration confirmed' : isDeferredPayment ? 'Squad Created' : payment.status === 'created' || payment.status === 'processing' ? 'Payment Pending' : formatPaymentStatus(payment.status)} />
            <Detail label="Registration plan" value={getRegistrationPlan(team.registrationPlan ?? undefined)?.name} />
            <Detail label="Amount" value={`₹${payment.amount}`} />
            {isPaid && <Detail label="Payment method" value={payment.method || 'Unavailable'} />}
            {isPaid && <Detail label="Invoice number" value={payment.invoiceNumber || 'Unavailable'} />}
          </div>
          <div className="payment-workspace-body">
            {isOnSiteCollection && !isPaid && !isConfirmed && qr && (
              <img className="payment-collection-qr" src={qr} width="108" height="108" alt="Squad payment collection QR" />
            )}
            <div className="payment-workspace-copy">
              <p className="dashboard-panel-copy">
                {isPaid || isConfirmed
                  ? 'Your registration is confirmed. Open your entry pass from the team overview when it is available.'
                  : isOnSiteCollection
                  ? 'At the onboarding desk, show this QR so staff can find your squad and record cash or UPI collection.'
                  : team.checkoutClosed
                  ? 'Online squad payments are closed. If you already paid, check your payment status below.'
                  : isDeferredPayment
                  ? 'Your squad is saved. Checkout hasn’t started yet. Choose a payment method when you’re ready to confirm your registration.'
                  : 'Online payment is still pending. Complete secure gateway checkout before your squad is confirmed or a check-in pass is issued.'}
              </p>
              <div className="payment-workspace-actions">
                {canRetry && !showPlanPicker && (
                  <button type="button" className="btn-builder-orange" onClick={() => isDeferredPayment ? loadGatewayOptions() : retryPayment()} disabled={retrying || checkingStatus || loadingGateways}>
                    {retrying ? 'Opening secure checkout…' : loadingGateways ? 'Loading gateways…' : isDeferredPayment ? 'Choose payment method →' : payment.status === 'failed' ? 'Pay again →' : 'Continue payment →'}
                  </button>
                )}
                {canChangePlan && !planRefreshNeeded && onPaymentUpdated && (
                  <button type="button" className="btn-builder-white" aria-expanded={showPlanPicker} aria-controls={showPlanPicker ? planPickerId : undefined}
                    onClick={() => { setShowPlanPicker(!showPlanPicker); setShowGatewayPicker(false); setSelectedPlanId(''); }}
                    disabled={savingPlan || retrying || checkingStatus || loadingGateways || (showPlanPicker && cashfreeCancellationPending)}>
                    {showPlanPicker ? 'Close plan options' : cancelsCheckout ? 'Cancel checkout & change plan' : 'Change plan'}
                  </button>
                )}
                {!isPaid && !isConfirmed && onPaymentUpdated && (
                  <button type="button" className="payment-change-gateway" onClick={checkStatus} disabled={checkingStatus || retrying || savingPlan}>
                    {checkingStatus ? 'Checking payment status…' : 'Check payment status'}
                  </button>
                )}
                {canRetry && !showPlanPicker && !isDeferredPayment && (
                  <button type="button" className="payment-change-gateway" onClick={loadGatewayOptions} disabled={retrying || checkingStatus || loadingGateways}>
                    {loadingGateways ? 'Loading gateways…' : showGatewayPicker ? 'Cancel change' : 'Change gateway'}
                  </button>
                )}
                {hasReceipt && (
                  <button type="button" className="btn-builder-white" onClick={openReceipt} disabled={receiptLoading} aria-expanded={Boolean(receipt)}>
                    {receiptLoading ? 'Loading invoice…' : receipt ? 'Hide invoice' : 'View paid invoice'}
                  </button>
                )}
              </div>
              {canChangePlan && showPlanPicker && (
                <section id={planPickerId} className="payment-plan-picker" aria-labelledby={`${planPickerId}-title`}>
                  <div>
                    <p className="dashboard-eyebrow">// REGISTRATION PLAN</p>
                    <h3 id={`${planPickerId}-title`}>Choose a new plan</h3>
                    <p className="payment-plan-picker__intro">Your current plan stays in place until the change is confirmed.</p>
                  </div>
                  <fieldset className="payment-plan-options" disabled={savingPlan || cashfreeCancellationPending}>
                    <legend className="payment-plan-options__legend">Available plans</legend>
                    {planOptions.map(plan => {
                      const details = getRegistrationPlan(plan.id);
                      return (
                        <label className="payment-plan-option" key={plan.id}>
                          <input type="radio" name={`${planPickerId}-plan`} value={plan.id}
                            checked={selectedPlanId === plan.id} onChange={() => setSelectedPlanId(plan.id)} />
                          <span className="payment-plan-option__name">
                            <strong>{plan.name}</strong>
                            {details && <span>{details.mealsIncluded ? 'Includes meals' : 'No meals included'}</span>}
                          </span>
                          <span className="payment-plan-option__price">
                            <strong>₹{plan.price}</strong>
                            <span>per squad</span>
                          </span>
                        </label>
                      );
                    })}
                  </fieldset>
                  <p className="payment-plan-picker__notice">{cancelsCheckout
                    ? 'Cashfree must cancel the old checkout before the plan can change. If the old payment goes through, your plan stays locked.'
                    : 'Saving updates your squad total. You won’t be charged until you choose to pay.'}</p>
                  <div className="payment-workspace-actions payment-plan-picker__actions">
                    <button type="button" className="btn-builder-orange" onClick={savePlan} disabled={!selectedPlan || savingPlan || planRefreshNeeded || checkingStatus || retrying}>
                      {savingPlan ? 'Saving plan…' : cashfreeCancellationPending ? 'Check cancellation' : cancelsCheckout ? 'Cancel checkout and save plan' : 'Save plan'}
                    </button>
                  </div>
                </section>
              )}
              {canRetry && !showPlanPicker && showGatewayPicker && (
                <div className="payment-gateway-picker">
                  <strong>{isDeferredPayment ? 'Choose a payment gateway' : 'Choose another gateway'}</strong>
                  <p>{isDeferredPayment ? 'A payment attempt will be created when you continue.' : 'Your existing attempt stays in payment history. Only complete payment once.'}</p>
                  <div>
                    {gatewayOptions.filter((gateway) => isDeferredPayment || gateway !== payment.provider).map((gateway) => (
                      <button key={gateway} type="button" onClick={() => retryPayment(gateway)} disabled={retrying || checkingStatus}>
                        Pay with {gateway === 'razorpay' ? 'Razorpay' : 'Cashfree'} →
                      </button>
                    ))}
                    {gatewayOptions.filter((gateway) => isDeferredPayment || gateway !== payment.provider).length === 0 && <span>No payment gateway is currently enabled.</span>}
                  </div>
                </div>
              )}
              {message && <p role="status" className={`payment-workspace-message is-${message.type}`}>{message.text}</p>}
            </div>
          </div>
          {hasReceipt && receipt && (
            <>
              {receipts.length > 1 && (
                <label>
                  Paid invoice
                  <select value={receiptIndex} onChange={(event) => setReceiptIndex(Number(event.target.value))}>
                    {receipts.map((item, index) => (
                      <option key={item.receiptNumber} value={index}>{getInvoiceNumber(item)}</option>
                    ))}
                  </select>
                </label>
              )}
              <PaymentReceipt receipt={receipt} />
            </>
          )}
        </>
      ) : <p className="dashboard-panel-copy">No payment has been recorded for this squad.</p>}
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
