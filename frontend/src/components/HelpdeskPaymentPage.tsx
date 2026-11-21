import React, { useCallback, useEffect, useState } from 'react';
import { openRazorpayCheckout } from '../utils/razorpay';
import { getCashfreeMode, loadCashfreeCheckout } from '../utils/cashfree';

type PaymentLink = { status: 'pending' | 'paid'; teamName?: string; amount?: number; currency?: string; provider?: 'razorpay' | 'cashfree'; checkout?: any };

export default function HelpdeskPaymentPage() {
  const apiBase = (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) || import.meta.env.PUBLIC_API_URL || 'https://vayuthonapi.genmitra.com';
  const [token, setToken] = useState('');
  const [link, setLink] = useState<PaymentLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (value: string) => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/payment-links/${encodeURIComponent(value)}`);
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'This payment link could not be loaded.');
      setLink(data);
    } catch (exception: any) { setLink(null); setError(exception.message || 'This payment link could not be loaded.'); }
    finally { setLoading(false); }
  }, [apiBase]);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('token') || '';
    setToken(value);
    if (!value) { setError('This payment link is missing its secure token.'); setLoading(false); return; }
    void load(value);
  }, [load]);

  const pay = async () => {
    if (!link || link.status !== 'pending' || !link.checkout || !token) return;
    setPaying(true); setError(''); setNotice('');
    try {
      let paymentId: string | undefined;
      let signature: string | undefined;
      if (link.provider === 'razorpay') {
        const response = await openRazorpayCheckout({ keyId: link.checkout.checkoutKeyId, orderId: link.checkout.orderId, amountSubunits: link.checkout.amountSubunits, currency: link.checkout.currency });
        if (!response) { setNotice('Checkout was closed. No payment was recorded. You can try again.'); return; }
        if (response.razorpay_order_id !== link.checkout.orderId) throw new Error('The checkout order did not match this request.');
        paymentId = response.razorpay_payment_id; signature = response.razorpay_signature;
      } else {
        const Cashfree = await loadCashfreeCheckout();
        const result = await Cashfree({ mode: getCashfreeMode() }).checkout({ paymentSessionId: link.checkout.paymentSessionId, redirectTarget: '_modal' });
        if (result.error) throw new Error(result.error.message || 'Cashfree checkout could not be opened.');
        if (!result.paymentDetails) { setNotice('Checkout was closed. We will confirm the payment if the gateway reports it as complete.'); await load(token); return; }
      }
      const response = await fetch(`${apiBase}/api/payments/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify({ provider: link.provider, orderId: link.checkout.orderId, paymentId, signature }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'The gateway has not confirmed this payment yet.');
      await load(token);
      setNotice('Payment verified securely.');
    } catch (exception: any) { setError(exception.message || 'Unable to complete payment.'); await load(token); }
    finally { setPaying(false); }
  };

  const formatAmount = (amount: unknown, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(amount || 0));
  return <main className="helpdesk-payment-page"><section className="helpdesk-payment-card"><div className="helpdesk-payment-brand"><span className="helpdesk-brand-mark">V</span><span>VAYUTHON <small>SECURE PAYMENT</small></span></div>
    {loading ? <div className="helpdesk-payment-state"><span className="helpdesk-spinner"/><p>Checking secure payment request…</p></div> : error && !link ? <div className="helpdesk-payment-state"><h1>Payment link unavailable</h1><p>{error}</p></div> : link?.status === 'paid' ? <div className="helpdesk-payment-state paid"><span className="helpdesk-payment-check">✓</span><h1>Payment confirmed</h1><p>{link.teamName}’s registration payment has been verified.</p></div> : link ? <>
      <p className="helpdesk-payment-eyebrow">SQUAD REGISTRATION</p><h1>Complete your payment</h1><p className="helpdesk-payment-team">{link.teamName}</p>
      <div className="helpdesk-payment-total"><span>Amount due</span><strong>{formatAmount(link.amount, link.currency)}</strong></div>
      <p className="helpdesk-payment-secure">You’ll complete payment through {link.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'} secure checkout. Your registration is confirmed only after the gateway verifies payment.</p>
      {error && <p className="helpdesk-payment-error" role="alert">{error}</p>}{notice && <p className="helpdesk-payment-notice" role="status">{notice}</p>}
      <button className="helpdesk-pay-button" type="button" onClick={pay} disabled={paying}>{paying ? 'Verifying payment…' : `Pay ${formatAmount(link.amount, link.currency)}`}</button>
      <button className="helpdesk-payment-refresh" type="button" onClick={() => void load(token)} disabled={paying}>Check payment status</button>
    </> : null}
    <footer>Payment information is encrypted in transit. Card and bank details are entered only on the payment gateway.</footer>
  </section></main>;
}
