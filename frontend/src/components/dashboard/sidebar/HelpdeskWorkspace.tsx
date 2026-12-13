import ActionDialog from '../ActionDialog';
import DashboardStatus from '../DashboardStatus';
import React, { useEffect, useRef, useState } from 'react';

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
  const [optionsStatus, setOptionsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [reference, setReference] = useState('');
  const [prepareOpen, setPrepareOpen] = useState(false);
  const [receiptConfirmed, setReceiptConfirmed] = useState(false);
  const confirmedOrders = useRef(new Set<string>());

  const headers = { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' };
  useEffect(() => {
    let active = true;
    setOptionsStatus('loading');
    fetch(`${apiBase}/api/helpdesk/payment-options`, { headers })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.gateways)) throw new Error('Payment options unavailable.');
        if (!active) return;
        const available = data.gateways.filter((value: unknown): value is 'razorpay' | 'cashfree' =>
          value === 'razorpay' || value === 'cashfree');
        setGateways(available);
        if (available.length) setProvider(current => available.includes(current) ? current : available[0]);
        setOptionsStatus('ready');
      })
      .catch(() => { if (active) setOptionsStatus('error'); });
    return () => { active = false; };
  }, [apiBase, token, optionsAttempt]);

  const clearPaymentDraft = () => {
    setPaymentUrl('');
    setPaymentRecipientNumber('');
    setPaymentAmount(null);
    setPaymentExpiresAt('');
    setReference('');
    setReceiptConfirmed(false);
    setPrepareOpen(false);
  };

  const loadSquads = async (lookup: string, preferredId?: string, savedMessage?: string) => {
    setSquads([]);
    setSelected(null);
    clearPaymentDraft();
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/squads/search?q=${encodeURIComponent(lookup)}`, { headers, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.squads)) {
        throw new Error(data.error || 'Squad search failed.');
      }
      const matches = preferredId ? data.squads.filter((squad: any) => squad.id === preferredId) : data.squads;
      if (savedMessage && !matches.length) throw new Error('Could not refresh the recorded squad.');
      setSquads(matches);
      setSelected(matches.length === 1 ? matches[0] : null);
      setMessage(savedMessage || (matches.length ? '' : 'No squad accounts matched that search.'));
    } catch (error: any) {
      setMessage(savedMessage
        ? `${savedMessage} The squad could not be refreshed. Search for it again to see the updated payment history.`
        : error.message || 'Unable to search squad accounts.');
    }
  };

  const search = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const lookup = query.trim().replace(/^team:/i, '').trim();
    setMessage('');
    if (lookup.length < 2) {
      setSquads([]);
      setSelected(null);
      clearPaymentDraft();
      setMessage('Enter a squad name, squad ID, lead email, or phone number.');
      return;
    }
    setBusy(true);
    try { await loadSquads(lookup); }
    finally { setBusy(false); }
  };

  const createLink = async () => {
    if (busy || !selected || optionsStatus !== 'ready' || !gateways.includes(provider)) return;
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

  const prepareCollection = async () => {
    const quote = selected?.deskCollection;
    if (!selected || busy || !quote) return;
    const id = selected.id;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/desk-collections/prepare`, {
        method: 'POST', headers, body: JSON.stringify({
          teamId: id, plan: quote.plan, amountSubunits: quote.amountSubunits,
          currency: quote.currency, closeCashfree: quote.closesCashfree,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.success !== true) throw new Error(data.error || 'Could not verify that the desk collection was prepared.');
      await loadSquads(id, id, data.message || 'Desk collection prepared. Payment is not recorded yet.');
    } catch (error) {
      setSquads([]);
      setSelected(null);
      clearPaymentDraft();
      setMessage(`${error instanceof Error ? error.message : 'Desk preparation could not be verified.'} Look up the squad again before collecting.`);
    } finally { setBusy(false); }
  };

  const confirmCollection = async (payment: any) => {
    const preparedDesk = String(payment.order_id).startsWith('cash_desk_');
    if (!selected || busy || confirmedOrders.current.has(payment.order_id) || (preparedDesk && !receiptConfirmed)) return;
    if (method === 'upi' && reference.trim().length < 6) { setMessage('Enter the UPI UTR number before confirming.'); return; }
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/cash-payments/${encodeURIComponent(payment.order_id)}/confirm`, { method: 'POST', headers, body: JSON.stringify({ method, reference: reference.trim(), ...(preparedDesk ? { received: receiptConfirmed } : {}) }) });
      const data = await response.json();
      if (!response.ok || data?.success !== true) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'Confirmation could not be verified.');
      }
      confirmedOrders.current.add(payment.order_id);
      const savedMessage = data.message || 'Collection recorded.';
      setMessage(savedMessage);
      await loadSquads(selected.id, selected.id, savedMessage);
    } catch (error: unknown) {
      // Never let the pre-confirmation payment status drive a second attempt.
      setSquads([]);
      setSelected(null);
      clearPaymentDraft();
      const detail = error instanceof Error && error.message ? error.message : 'Confirmation could not be verified.';
      setMessage(`${detail} Look up the squad again before recording another collection.`);
    }
    finally { setBusy(false); }
  };

  const payments = selected?.payments || [];
  const copyPaymentLink = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(paymentUrl);
      setMessage('Payment link copied.');
    } catch {
      setMessage('Could not copy automatically. Select the secure payment link and copy it manually.');
    }
  };
  const whatsappNumber = paymentRecipientNumber;
  const whatsappHref = whatsappNumber && paymentUrl
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hello ${selected?.captain_name || 'Squad Lead'}, VAYUTHON support here. The ${selected?.team_name || 'squad'} registration has a pending balance of ${paymentAmount === null ? 'the amount shown on the payment page' : money(paymentAmount, paymentCurrency)}. Please pay securely using this link: ${paymentUrl}${paymentExpiresAt ? ` (link expires ${new Date(paymentExpiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST)` : ''}`)}`
    : '';
  const staleConfirmedCollection = payments.some((payment: any) =>
    ['created', 'processing'].includes(payment.status) && confirmedOrders.current.has(payment.order_id));
  const hasPaid = ['confirmed', 'checked_in'].includes(selected?.status) || payments.some((payment: any) =>
    payment.status === 'success' || confirmedOrders.current.has(payment.order_id));
  const preparedOnSite = payments.some((payment: any) => ['created', 'processing'].includes(payment.status) && payment.provider === 'cash_on_site' && String(payment.order_id).startsWith('cash_desk_'));
  const blockedRazorpay = payments.some((payment: any) => payment.provider === 'razorpay' && !payment.plan_change_retired_at);
  const deskQuote = selected?.deskCollection;
  const activeOnline = payments.some((payment: any) => ['created', 'processing'].includes(payment.status) && ['razorpay', 'cashfree'].includes(payment.provider));

  return <div className="helpdesk-workspace">
    <section className="dashboard-panel dashboard-workspace-panel">
      <p className="dashboard-eyebrow">// PRIVATE SUPPORT DESK</p>
      <h1 className="dashboard-panel-title">Squad accounts &amp; payments</h1>
      <p className="dashboard-panel-copy">Find a squad, review its registration and payment history, then contact the lead with a secure checkout link.</p>
      <form onSubmit={search} className="helpdesk-search">
        <input className="dashboard-control" value={query} disabled={busy} onChange={(event) => setQuery(event.target.value)} placeholder="Squad name, ID, QR text, email, or phone" aria-label="Search squad accounts" />
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Working…' : 'Find squad'}</button>
      </form>
      {squads.length > 1 && <div className="helpdesk-results" aria-label="Matching squads">{squads.map((squad) => <button key={squad.id} type="button" className="helpdesk-result" disabled={busy} onClick={() => { setSelected(squad); setMessage(''); clearPaymentDraft(); }}><strong>{squad.team_name}</strong><span>{squad.public_id || 'Squad'} · {squad.captain_name || 'No lead name'} · {squad.status}</span></button>)}</div>}
      {message && <p className="helpdesk-message" role="status">{message}</p>}
      {paymentUrl && <div className="helpdesk-link"><input className="dashboard-control" readOnly value={paymentUrl} aria-label="Secure payment link" /><button type="button" className="btn-builder-white" onClick={copyPaymentLink}>Copy link</button>{whatsappHref && <a className="btn-builder-white" href={whatsappHref} target="_blank" rel="noopener noreferrer">WhatsApp · +{whatsappNumber}</a>}<a className="btn-builder-white" href={paymentUrl} target="_blank" rel="noreferrer">Preview</a></div>}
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
        {!hasPaid && !preparedOnSite && <div className="helpdesk-actions">
          {deskQuote && !paymentUrl && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setPrepareOpen(true)}>Prepare offline collection</button>}
          {optionsStatus === 'loading' && <p role="status">Loading payment options…</p>}
          {optionsStatus === 'error' && <>
            <p role="status">Could not load payment options.</p>
            <button className="btn-builder-white" type="button" disabled={busy} onClick={() => {
              setOptionsStatus('loading');
              setOptionsAttempt(attempt => attempt + 1);
            }}>Retry payment options</button>
          </>}
          {optionsStatus === 'ready' && <>
            {gateways.length > 1 && <label>Gateway<select className="dashboard-control" disabled={busy} value={provider} onChange={(event) => setProvider(event.target.value as typeof provider)}>{gateways.map((gateway) => <option key={gateway} value={gateway}>{gateway === 'razorpay' ? 'Razorpay' : 'Cashfree'}</option>)}</select></label>}
            <button type="button" className="btn-builder-orange" onClick={createLink} disabled={busy || !gateways.length}>{!gateways.length ? 'Online checkout unavailable' : activeOnline ? 'Create link for pending payment' : 'Create payment link'}</button>
          </>}
        </div>}
        {preparedOnSite && <p className="dashboard-panel-copy">Ready for desk payment. Verify the cash or UPI receipt before recording it below.</p>}
        {!hasPaid && blockedRazorpay && !deskQuote && <p className="dashboard-panel-copy">Offline switching is unavailable for an existing Razorpay order. Verify its status before accepting another payment.</p>}
        {prepareOpen && deskQuote && <ActionDialog
          title="Prepare offline collection"
          description={<>{selected.team_name} · {money(deskQuote.amountSubunits / 100, deskQuote.currency)} due</>}
          busy={busy}
          onClose={() => setPrepareOpen(false)}
        >
          <p className="dashboard-panel-copy">{deskQuote.closesCashfree
            ? 'This closes the Cashfree checkout and switches this squad to desk payment. Wait for confirmation before taking cash or UPI.'
            : 'This switches this squad to desk payment and prevents online checkout. It does not record a payment.'}</p>
          <div className="dashboard-form-actions">
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setPrepareOpen(false)}>Cancel</button>
            <button type="button" className="btn-builder-orange" disabled={busy} onClick={prepareCollection}>
              {busy ? 'Checking payment…' : deskQuote.closesCashfree ? 'Close checkout and prepare' : 'Prepare collection'}
            </button>
          </div>
        </ActionDialog>}
      </section>

      <section className="dashboard-panel dashboard-workspace-panel">
        <p className="dashboard-eyebrow">// PAYMENT RECORDS</p><h2 className="dashboard-panel-title">Payment history</h2>
        {staleConfirmedCollection && <p className="dashboard-panel-copy" role="alert">This collection was already recorded. The displayed status has not refreshed; do not collect again.</p>}
        {!payments.length ? <p className="dashboard-panel-copy">No payment attempts are recorded.</p> : payments.map((payment: any) => <div className="helpdesk-payment" key={payment.order_id}><div><strong>{money(payment.amount, payment.currency)} · {payment.provider === 'cash_on_site' ? 'On-site collection' : payment.provider}</strong><span>{payment.plan_change_retired_at ? 'Checkout closed' : payment.status} · {payment.order_id}</span>{payment.collection_reference && <span>Reference: {payment.collection_reference}</span>}</div>{payment.provider === 'cash_on_site' && ['created', 'processing'].includes(payment.status) && !confirmedOrders.current.has(payment.order_id) && <div className="helpdesk-collect"><select className="dashboard-control" aria-label="Collection method" value={method} onChange={(event) => setMethod(event.target.value as typeof method)}><option value="cash">Cash received</option><option value="upi">UPI received</option></select>{method === 'upi' && <input className="dashboard-control" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="UTR number" aria-label="UTR number" minLength={6} maxLength={64} /> }{String(payment.order_id).startsWith('cash_desk_') && <label className="helpdesk-receipt-confirmation"><input type="checkbox" checked={receiptConfirmed} onChange={event => setReceiptConfirmed(event.target.checked)} /> I received {money(payment.amount, payment.currency)}</label>}<button type="button" className="btn-builder-orange" onClick={() => confirmCollection(payment)} disabled={busy || (String(payment.order_id).startsWith('cash_desk_') && !receiptConfirmed)}>Record collection</button></div>}</div>)}
      </section>
    </>}
  </div>;
}
