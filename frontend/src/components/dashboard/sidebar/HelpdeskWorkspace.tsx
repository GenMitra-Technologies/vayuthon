import DashboardStatus from '../DashboardStatus';
import React, { useEffect, useState } from 'react';

type Props = { apiBase: string; token: string | null };

const money = (amount: unknown, currency = 'INR') => {
  const value = Number(amount);
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
};

function normalizeWhatsAppNumber(rawPhone: unknown): string {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 13 && digits.startsWith('091')) digits = digits.slice(1);
  if (digits.length === 10) {
    if (!/^[6-9]\d{9}$/.test(digits)) return '';
    digits = `91${digits}`;
  }
  if (digits.length < 8 || digits.length > 15) return '';
  return digits;
}

function getWhatsAppNumber(...candidates: unknown[]): string {
  for (const candidate of candidates) {
    const number = normalizeWhatsAppNumber(candidate);
    if (number) return number;
  }
  return '';
}

export default function HelpdeskWorkspace({ apiBase, token }: Props) {
  const [query, setQuery] = useState('');
  const [squads, setSquads] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [paymentUrl, setPaymentUrl] = useState('');
  const [paymentRecipientNumber, setPaymentRecipientNumber] = useState('');
  const [paymentAmount, setPaymentAmount] = useState<number | null>(null);
  const [paymentCurrency, setPaymentCurrency] = useState('INR');
  const [paymentExpiresAt, setPaymentExpiresAt] = useState('');
  const [provider, setProvider] = useState<'razorpay' | 'cashfree'>('razorpay');
  const [gateways, setGateways] = useState<Array<'razorpay' | 'cashfree'>>([]);
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [reference, setReference] = useState('');

  const headers = { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' };
  useEffect(() => {
    let active = true;
    fetch(`${apiBase}/api/helpdesk/payment-options`, { headers })
      .then((response) => response.json())
      .then((data) => { if (active && data.success) { const available = (data.gateways || []) as Array<'razorpay' | 'cashfree'>; setGateways(available); if (available.length) setProvider(available[0]); } })
      .catch(() => undefined);
    return () => { active = false; };
  }, [apiBase, token]);
  const search = async (event?: React.SubmitEvent) => {
    event?.preventDefault();
    if (query.trim().length < 2) { setMessage('Enter a squad name, squad ID, lead email, or phone number.'); return; }
    setBusy(true); setMessage(''); setPaymentUrl(''); setPaymentRecipientNumber(''); setPaymentAmount(null); setPaymentExpiresAt('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/squads/search?q=${encodeURIComponent(query.trim().replace(/^team:/i, ''))}`, { headers });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Squad search failed.');
      setSquads(data.squads || []);
      setSelected(data.squads?.length === 1 ? data.squads[0] : null);
      if (!data.squads?.length) setMessage('No squad accounts matched that search.');
    } catch (error: any) { setMessage(error.message || 'Unable to search squad accounts.'); }
    finally { setBusy(false); }
  };

  const createLink = async () => {
    if (!selected) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/payment-links`, { method: 'POST', headers, body: JSON.stringify({ teamId: selected.id, provider }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to create a payment link.');
      setPaymentUrl(data.paymentUrl);
      setPaymentAmount(Number(data.amount));
      setPaymentCurrency(data.currency || 'INR');
      setPaymentExpiresAt(data.expiresAt || '');
      const phone = getWhatsAppNumber(
        data.captainPhone,
        selected.captain_phone,
        selected.participants?.find((member: any) => member.is_captain)?.phone,
      );
      setPaymentRecipientNumber(phone);
      setMessage(`Secure ${data.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'} link created for ${money(data.amount, data.currency)}. Expires ${new Date(data.expiresAt).toLocaleString()}.`);
      if (!phone) setMessage('Payment link created. No valid squad lead phone number is on file, so copy and share the link manually.');
    } catch (error: any) { setMessage(error.message || 'Unable to create a payment link.'); }
    finally { setBusy(false); }
  };

  const confirmCollection = async (payment: any) => {
    if (method === 'upi' && reference.trim().length < 6) { setMessage('Enter the UPI UTR number before confirming.'); return; }
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/cash-payments/${encodeURIComponent(payment.order_id)}/confirm`, { method: 'POST', headers, body: JSON.stringify({ method, reference: reference.trim() }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to record this collection.');
      setMessage(data.message || 'Collection recorded.');
      setReference('');
      await search();
    } catch (error: any) { setMessage(error.message || 'Unable to record this collection.'); }
    finally { setBusy(false); }
  };

  const payments = selected?.payments || [];
  const whatsappNumber = paymentRecipientNumber;
  const whatsappHref = whatsappNumber && paymentUrl
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hello ${selected?.captain_name || 'Squad Lead'}, VAYUTHON support here. The ${selected?.team_name || 'squad'} registration has a pending balance of ${paymentAmount === null ? 'the amount shown on the payment page' : money(paymentAmount, paymentCurrency)}. Please pay securely using this link: ${paymentUrl}${paymentExpiresAt ? ` (link expires ${new Date(paymentExpiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST)` : ''}`)}`
    : '';
  const hasPaid = ['confirmed', 'checked_in'].includes(selected?.status) || payments.some((payment: any) => payment.status === 'success');
  const activeOnline = payments.some((payment: any) => ['created', 'processing'].includes(payment.status) && ['razorpay', 'cashfree'].includes(payment.provider));

  return <div className="helpdesk-workspace">
    <section className="dashboard-panel dashboard-workspace-panel">
      <p className="dashboard-eyebrow">// PRIVATE SUPPORT DESK</p>
      <h1 className="dashboard-panel-title">Squad accounts &amp; payments</h1>
      <p className="dashboard-panel-copy">Find a squad, review its registration and payment history, then contact the lead with a secure checkout link.</p>
      <form onSubmit={search} className="helpdesk-search">
        <input className="dashboard-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Squad name, ID, QR text, email, or phone" aria-label="Search squad accounts" />
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Working…' : 'Find squad'}</button>
      </form>
      {squads.length > 1 && <div className="helpdesk-results" aria-label="Matching squads">{squads.map((squad) => <button key={squad.id} type="button" className="helpdesk-result" onClick={() => { setSelected(squad); setPaymentUrl(''); setPaymentRecipientNumber(''); setPaymentAmount(null); setPaymentExpiresAt(''); }}><strong>{squad.team_name}</strong><span>{squad.public_id || 'Squad'} · {squad.captain_name || 'No lead name'} · {squad.status}</span></button>)}</div>}
      {message && <p className="helpdesk-message" role="status">{message}</p>}
      {paymentUrl && <div className="helpdesk-link"><input className="dashboard-control" readOnly value={paymentUrl} aria-label="Secure payment link" /><button type="button" className="btn-builder-white" onClick={() => { navigator.clipboard?.writeText(paymentUrl); setMessage('Payment link copied.'); }}>Copy link</button>{whatsappHref && <a className="btn-builder-white" href={whatsappHref} target="_blank" rel="noopener noreferrer">WhatsApp · +{whatsappNumber}</a>}<a className="btn-builder-white" href={paymentUrl} target="_blank" rel="noreferrer">Preview</a></div>}
    </section>

    {selected && <>
      <section className="dashboard-panel dashboard-workspace-panel helpdesk-account">
        <div className="helpdesk-account-head"><div><p className="dashboard-eyebrow">// REGISTRATION</p><h2 className="dashboard-panel-title">{selected.team_name}</h2><p className="dashboard-panel-copy">{selected.public_id || selected.id} · {selected.status}</p></div><DashboardStatus tone={hasPaid ? "success" : "warning"}>{hasPaid ? "Paid" : "Payment due"}</DashboardStatus></div>
        <div className="helpdesk-details">
          <div><span>Squad lead</span><strong>{selected.captain_name || '—'}</strong></div>
          <div><span>Email</span><strong>{selected.captain_email || '—'}</strong></div>
          <div><span>Phone</span><strong>{selected.captain_phone || '—'}</strong></div>
          <div><span>Registration plan</span><strong>{String(selected.registration_plan || 'team_pass').replaceAll('_', ' ')}</strong></div>
          <div><span>Paid so far</span><strong>{money(selected.amount_paid || 0)}</strong></div>
        </div>
        <p className="dashboard-panel-copy">{hasPaid
          ? selected.status === 'checked_in' ? 'This squad has checked in.' : 'Registration is confirmed. Direct the squad to check-in.'
          : 'Review the payment options and payment history below.'}</p>
        {!!selected.participants?.length && <div className="helpdesk-roster"><h3>Registered participants</h3><div>{selected.participants.map((member: any) => <p key={member.id}><strong>{member.name}</strong><span>{member.is_captain ? 'Lead · ' : ''}{member.email || member.phone || 'No contact on file'}</span></p>)}</div></div>}
        {!hasPaid && <div className="helpdesk-actions">{gateways.length > 1 && <label>Gateway<select className="dashboard-control" value={provider} onChange={(event) => setProvider(event.target.value as typeof provider)}>{gateways.map((gateway) => <option key={gateway} value={gateway}>{gateway === 'razorpay' ? 'Razorpay' : 'Cashfree'}</option>)}</select></label>}<button type="button" className="btn-builder-orange" onClick={createLink} disabled={busy || !gateways.length}>{!gateways.length ? 'Online checkout unavailable' : activeOnline ? 'Create link for pending payment' : 'Create payment link'}</button></div>}
      </section>

      <section className="dashboard-panel dashboard-workspace-panel">
        <p className="dashboard-eyebrow">// PAYMENT RECORDS</p><h2 className="dashboard-panel-title">Payment history</h2>
        {!payments.length ? <p className="dashboard-panel-copy">No payment attempts are recorded.</p> : payments.map((payment: any) => <div className="helpdesk-payment" key={payment.order_id}><div><strong>{money(payment.amount, payment.currency)} · {payment.provider === 'cash_on_site' ? 'On-site collection' : payment.provider}</strong><span>{payment.status} · {payment.order_id}</span>{payment.collection_reference && <span>Reference: {payment.collection_reference}</span>}</div>{payment.provider === 'cash_on_site' && ['created', 'processing'].includes(payment.status) && <div className="helpdesk-collect"><select className="dashboard-control" aria-label="Collection method" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}><option value="cash">Cash received</option><option value="upi">UPI received</option></select>{method === 'upi' && <input className="dashboard-control" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="UTR number" aria-label="UTR number" minLength={6} maxLength={64} /> }<button type="button" className="btn-builder-orange" onClick={() => confirmCollection(payment)} disabled={busy}>Record collection</button></div>}</div>)}
      </section>
    </>}
  </div>;
}
