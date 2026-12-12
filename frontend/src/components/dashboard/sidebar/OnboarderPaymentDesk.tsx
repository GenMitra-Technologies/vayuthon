import QrCameraFrame from '../QrCameraFrame';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { useQrCamera } from '../useQrCamera';

interface CollectionTeam {
  id: string;
  publicId?: string;
  teamName: string;
  registrationPlan: string;
  amountPaid?: number;
  payment: {
    order_id: string;
    status: string;
    provider: string;
    amount: number;
    upgrade_for_plan?: string;
  } | null;
}

export default function OnboarderPaymentDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [teamId, setTeamId] = useState('');
  const [team, setTeam] = useState<CollectionTeam | null>(null);
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [received, setReceived] = useState(false);
  const [utr, setUtr] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [refreshWarning, setRefreshWarning] = useState('');
  const confirmedOrders = useRef(new Set<string>());
  const [searching, setSearching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const lookupRequest = useRef<AbortController | null>(null);
  const confirmationRequest = useRef<AbortController | null>(null);
  const cameraId = useId();
  const payment = team?.payment;
  const preparedDesk = String(payment?.order_id || '').startsWith('cash_desk_');
  const canConfirm = payment?.provider === 'cash_on_site' && !confirmedOrders.current.has(payment.order_id) &&
    (payment.status === 'created' || payment.status === 'processing') &&
    /^(cash|cash_upgrade)_[A-Za-z0-9_-]+$/.test(payment.order_id);

  useEffect(() => () => {
    lookupRequest.current?.abort();
    confirmationRequest.current?.abort();
  }, []);

  async function lookup(id: string, successMessage?: string) {
    lookupRequest.current?.abort();
    setTeam(null);
    setNotice(successMessage ? { text: successMessage } : null);
    setRefreshWarning('');
    setUtr('');
    setReceived(false);
    setMethod('cash');
    const trimmed = id.trim().replace(/^team:/i, '').trim();
    const normalized = /^VAYU\d{2}-SQ-\d+$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed;
    if (!normalized) {
      setSearching(false);
      setNotice({ text: 'Enter or scan a squad ID first.', error: true });
      return;
    }

    const request = new AbortController();
    lookupRequest.current = request;
    setTeamId(normalized);
    setSearching(true);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/payments/${encodeURIComponent(normalized)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: request.signal,
      });
      const data = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok || !data.success || !data.team) {
        if (successMessage) {
          setRefreshWarning('Collection was confirmed, but squad details did not reload. Use Find squad to refresh them.');
        } else {
          setNotice({ text: data.error || 'Squad lookup failed. Try again.', error: true });
        }
        return;
      }
      setTeam(data.team);
      const latestPayment = data.team.payment;
      if (latestPayment && confirmedOrders.current.has(latestPayment.order_id) &&
          (latestPayment.status === 'created' || latestPayment.status === 'processing')) {
        setRefreshWarning('Collection was already confirmed for this order. The displayed status is not up to date; do not collect again.');
      }
    } catch {
      if (!request.signal.aborted) {
        if (successMessage) {
          setRefreshWarning('Collection was confirmed, but squad details did not reload. Use Find squad to refresh them.');
        } else {
          setNotice({ text: 'Could not reach the server. Try the squad search again.', error: true });
        }
      }
    } finally {
      if (!request.signal.aborted) setSearching(false);
    }
  }

  const camera = useQrCamera(
    cameraId,
    (text) => { if (!confirmationRequest.current) void lookup(text); },
    () => setNotice({ text: 'Camera access was unavailable. Search with the squad ID instead.', error: true }),
  );

  function changeTeamId(value: string) {
    lookupRequest.current?.abort();
    setTeamId(value);
    setTeam(null);
    setSearching(false);
    setNotice(null);
    setRefreshWarning('');
    setUtr('');
    setReceived(false);
    setMethod('cash');
  }

  async function confirm(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team || !payment || !canConfirm || (preparedDesk && !received) || confirmedOrders.current.has(payment.order_id) || confirmationRequest.current) return;
    const reference = method === 'upi' ? utr.trim() : '';
    if (method === 'upi' && reference.length < 6) {
      setNotice({ text: 'Enter a UTR number with at least 6 characters.', error: true });
      return;
    }

    const request = new AbortController();
    confirmationRequest.current = request;
    camera.close();
    setConfirming(true);
    setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/cash-payments/${encodeURIComponent(payment.order_id)}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ method, reference, ...(preparedDesk ? { received } : {}) }),
        signal: request.signal,
      });
      const data = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok || data?.success !== true) {
        // The confirmation might have reached the server even if this response failed.
        setTeam(null);
        const detail = typeof data?.error === 'string' ? data.error : 'Confirmation could not be verified.';
        setNotice({ text: `${detail} Look up the squad again before recording another collection.`, error: true });
        return;
      }
      confirmedOrders.current.add(payment.order_id);
      await lookup(team.publicId || team.id, data.message || 'Payment collection confirmed.');
    } catch {
      if (!request.signal.aborted) {
        setTeam(null);
        setNotice({ text: 'Confirmation could not be verified. Look up the squad again before recording another collection.', error: true });
      }
    } finally {
      confirmationRequest.current = null;
      if (!request.signal.aborted) setConfirming(false);
    }
  }

  return (
    <section className="dashboard-panel" style={{ maxWidth: '840px' }}>
      <h1 className="dashboard-panel-title">Collect squad payment</h1>
      <p className="dashboard-panel-copy">Scan the squad payment QR or search by its squad ID.</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (confirmationRequest.current) return;
          camera.close();
          void lookup(teamId);
        }}
        style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}
      >
        <input
          aria-label="Squad ID"
          className="form-input"
          placeholder="VAYU26-SQ-1234"
          value={teamId}
          onChange={(event) => changeTeamId(event.target.value)}
          disabled={confirming}
          style={{ flex: '1 1 280px' }}
        />
        <button className="btn-builder" type="submit" disabled={confirming || searching}>Find squad</button>
        <button
          className="btn-builder-white"
          type="button"
          onClick={camera.open ? camera.close : camera.start}
          disabled={confirming}
        >
          {camera.open ? 'Close scanner' : 'Scan team QR'}
        </button>
      </form>
      <QrCameraFrame id={cameraId} open={camera.open} loading={camera.loading} />
      {searching && <p role="status">Looking up squad…</p>}
      {notice && <p className="dashboard-panel-copy" role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {refreshWarning && <p className="dashboard-panel-copy" role="alert">{refreshWarning}</p>}
      {team && (
        <form onSubmit={confirm} style={{ marginTop: 20, borderTop: '1px solid #E2E8F0', paddingTop: 16 }}>
          <strong>{team.teamName}</strong>
          {team.publicId && <p className="dashboard-panel-copy">{team.publicId}</p>}
          <p className="dashboard-panel-copy">
            Current plan: {team.registrationPlan === 'team_pass_meals' ? 'Team Pass + Meals' : 'Team Pass'} · Total recorded: ₹{team.amountPaid || 0}
          </p>
          <p className="dashboard-panel-copy">
            {payment
              ? `${payment.upgrade_for_plan === 'team_pass_meals' ? 'Meals upgrade balance' : 'Payment'}: ₹${payment.amount} · ${payment.status}`
              : 'No payment record'}
          </p>
          {canConfirm && (
            <fieldset disabled={confirming} style={{ border: 0, padding: 0, margin: 0 }}>
              <label className="form-label">
                Received through
                <select className="form-input" value={method} onChange={(event) => setMethod(event.target.value === 'upi' ? 'upi' : 'cash')}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI at onboarding desk</option>
                </select>
              </label>
              {method === 'upi' && (
                <label className="form-label">
                  UTR number
                  <input required minLength={6} maxLength={64} className="form-input" value={utr} onChange={(event) => setUtr(event.target.value)} />
                </label>
              )}
              {preparedDesk && <label className="helpdesk-receipt-confirmation"><input type="checkbox" checked={received} onChange={event => setReceived(event.target.checked)} /> I received the displayed amount</label>}
              <button className="btn-builder-orange" type="submit" disabled={preparedDesk && !received}>
                {confirming ? 'Confirming…' : 'Confirm collection'}
              </button>
            </fieldset>
          )}
        </form>
      )}
    </section>
  );
}
