import ListPagination, { useListPagination } from '../../../ListPagination';
import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useRef, useState } from 'react';
import DashboardStatus from '../../DashboardStatus';
import ModalPortal from '../../ModalPortal';

type PendingUpgrade = { balanceDue: number; paymentOrderId: string };

type Registration = {
  id: string;
  teamName: string;
  captainName: string;
  status: string;
  plan: string | null;
  amountPaid: number;
  pendingUpgrade?: PendingUpgrade | null;
};

function isPendingUpgrade(value: unknown): value is PendingUpgrade {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.balanceDue === 'number' && Number.isFinite(row.balanceDue) && row.balanceDue > 0 &&
    typeof row.paymentOrderId === 'string' && Boolean(row.paymentOrderId.trim());
}

function isRegistration(value: unknown): value is Registration {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && typeof row.teamName === 'string' && typeof row.status === 'string' &&
    (row.pendingUpgrade == null || isPendingUpgrade(row.pendingUpgrade));
}

export default function AdminRegistrationPlanUpgrades({ apiBase, token, squadId }: { apiBase: string; token: string; squadId?: string | null }) {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const activeRead = useRef<AbortController | null>(null);
  const activeWrite = useRef<AbortController | null>(null);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [paymentDetails, setPaymentDetails] = useState<(PendingUpgrade & { teamId: string; teamName: string }) | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [dialogMessage, setDialogMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (activeRead.current || activeWrite.current) return;
    const read = new AbortController();
    activeRead.current = read;
    const timeout = setTimeout(() => read.abort(), 12000);
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/registrations`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: read.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.teams) || !data.teams.every(isRegistration)) {
        throw new Error(data?.error || 'Could not load registrations.');
      }
      if (activeRead.current === read) {
        setRegistrations(data.teams);
        setHasSnapshot(true);
      }
    } catch (error) {
      if (activeRead.current === read) setLoadError(
        error instanceof Error && !read.signal.aborted ? error.message : 'Could not load registrations.',
      );
    } finally {
      clearTimeout(timeout);
      if (activeRead.current === read) {
        activeRead.current = null;
        setLoading(false);
      }
    }
  }, [apiBase, token]);

  useEffect(() => {
    setRegistrations([]);
    setHasSnapshot(false);
    setPaymentDetails(null);
    setMessage(null);
    setWorkingId(null);
    setCancelling(false);
    void load();
    return () => {
      activeRead.current?.abort();
      activeRead.current = null;
      activeWrite.current?.abort();
      activeWrite.current = null;
    };
  }, [load]);

  const writesDisabled = !hasSnapshot || loading || Boolean(loadError) || workingId !== null || cancelling;

  function openPaymentDetails(registration: Registration, payment: PendingUpgrade) {
    setConfirmCancel(false);
    setDialogMessage(null);
    setPaymentDetails({ ...payment, teamId: registration.id, teamName: registration.teamName });
  }

  function closePaymentDetails() {
    if (!cancelling) setPaymentDetails(null);
  }

  async function copyPaymentReference(orderId: string) {
    try {
      await navigator.clipboard.writeText(orderId);
      setDialogMessage({ type: 'success', text: 'Reference copied.' });
    } catch {
      setDialogMessage({ type: 'error', text: 'Could not copy. Select the reference to copy it manually.' });
    }
  }

  async function cancelUpgrade() {
    const pending = paymentDetails;
    if (!pending || writesDisabled || activeRead.current || activeWrite.current) return;
    const current = registrations.find(row => row.id === pending.teamId);
    if (current?.pendingUpgrade?.paymentOrderId !== pending.paymentOrderId) {
      setDialogMessage({ type: 'error', text: 'This request is no longer current. Refresh registrations before cancelling.' });
      return;
    }
    const write = new AbortController();
    activeWrite.current = write;
    const timeout = setTimeout(() => write.abort(), 12000);
    setCancelling(true);
    setDialogMessage(null);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/registrations/${encodeURIComponent(pending.teamId)}/upgrade-meals/cancel`, {
        method: 'POST', signal: write.signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentOrderId: pending.paymentOrderId }),
      });
      const data = await response.json();
      if (activeWrite.current !== write) return;
      if (!response.ok || data?.success !== true) throw new Error(data?.error || 'Could not confirm cancellation.');
      setRegistrations(rows => rows.map(row => row.id === pending.teamId &&
        row.pendingUpgrade?.paymentOrderId === pending.paymentOrderId ? { ...row, pendingUpgrade: null } : row));
      setPaymentDetails(null);
      setMessage({ type: 'success', text: `${pending.teamName}: upgrade request cancelled.` });
    } catch (error) {
      if (activeWrite.current === write) setDialogMessage({
        type: 'error', text: error instanceof Error && !write.signal.aborted ? error.message : 'Could not confirm cancellation.',
      });
    } finally {
      clearTimeout(timeout);
      if (activeWrite.current === write) {
        activeWrite.current = null;
        setCancelling(false);
        void load();
      }
    }
  }

  const upgrade = async (registration: Registration) => {
    if (writesDisabled || activeRead.current || activeWrite.current || registration.pendingUpgrade) return;
    const write = new AbortController();
    activeWrite.current = write;
    const timeout = setTimeout(() => write.abort(), 12000);
    setWorkingId(registration.id);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/registrations/${encodeURIComponent(registration.id)}/upgrade-meals`, {
        method: 'POST', signal: write.signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      const data = await response.json();
      if (activeWrite.current !== write) return;
      const confirmed = data?.upgrade;
      if (!response.ok || data?.success !== true || !confirmed ||
        (confirmed.teamId != null && confirmed.teamId !== registration.id) ||
        (!(confirmed.balanceDue === 0 && confirmed.paymentOrderId === null) && !isPendingUpgrade(confirmed))) {
        throw new Error(data?.error || 'Could not confirm the upgrade.');
      }
      if (confirmed.balanceDue === 0) {
        setRegistrations(rows => rows.map(row => row.id === registration.id
          ? { ...row, plan: 'team_pass_meals', pendingUpgrade: null } : row));
        setMessage({ type: 'success', text: `${registration.teamName}: Team Pass + Meals is active; no balance was due.` });
      } else {
        const pending = { balanceDue: confirmed.balanceDue, paymentOrderId: confirmed.paymentOrderId };
        setRegistrations(rows => rows.map(row => row.id === registration.id ? { ...row, pendingUpgrade: pending } : row));
        openPaymentDetails(registration, pending);
      }
    } catch (error) {
      if (activeWrite.current === write) setMessage({
        type: 'error', text: error instanceof Error && !write.signal.aborted ? error.message : 'Could not confirm the upgrade.',
      });
    } finally {
      clearTimeout(timeout);
      if (activeWrite.current === write) {
        activeWrite.current = null;
        setWorkingId(null);
        void load();
      }
    }
  };

  const eligible = registrations.filter((registration) => registration.plan === 'team_pass' && (!squadId || registration.id === squadId));

  const pages = useListPagination(eligible, squadId ?? '');

  return (
    <section className="dashboard-panel plan-upgrades">
      <div className="plan-upgrades-toolbar">
        <div>
          <p className="dashboard-panel-copy">Upgrade a Team Pass registration to Team Pass + Meals. Meals activate after the onboarder confirms any balance due.</p>
          {squadId && <a href="#admin/upgrades">View all plan upgrades</a>}
        </div>
        <button className="btn-builder-white" type="button" onClick={() => void load()} disabled={loading || workingId !== null || cancelling}>
          {loading ? 'Refreshing…' : loadError ? 'Retry registrations' : 'Refresh'}
        </button>
      </div>

      {message && (
        <div role={message.type === 'error' ? 'alert' : 'status'}>
          <DashboardStatus tone={message.type === 'error' ? 'danger' : 'success'}>
            {message.text}
          </DashboardStatus>
        </div>
      )}

      {loadError && <p role="alert">{loadError}</p>}
      {loading && !hasSnapshot ? (
        <DashboardLoader>Loading registrations…</DashboardLoader>
      ) : !hasSnapshot || (eligible.length === 0 && loadError) ? null : eligible.length === 0 ? (
        <p className="dashboard-empty">{squadId ? 'This squad has no Team Pass upgrade available.' : 'No Team Pass registrations are available to upgrade.'}</p>
      ) : (
        <div className="plan-upgrades-list">
          <ListPagination label="Plan upgrades" pagination={pages} disabled={writesDisabled} />
          {pages.items.map((registration) => {
            const pending = registration.pendingUpgrade;
            return (
              <article className="plan-upgrades-row" key={registration.id}>
                <div>
                  <strong>{registration.teamName}</strong>
                  <small>{registration.captainName} · {registration.status.replace('_', ' ')} · paid ₹{registration.amountPaid || 0}</small>
                </div>
                {pending ? (
                  <button className="btn-builder-white" type="button" aria-haspopup="dialog" onClick={() => openPaymentDetails(registration, pending)}>
                    Upgrade Requested
                  </button>
                ) : (
                  <button className="btn-builder-orange" type="button" disabled={writesDisabled} onClick={() => void upgrade(registration)}>
                    {workingId === registration.id ? 'Preparing…' : 'Upgrade · collect balance'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
      <ModalPortal isOpen={paymentDetails !== null} onClose={closePaymentDetails} maxWidth="460px" labelledBy="plan-upgrade-payment-title">
        {paymentDetails && (
          <div className="plan-upgrades-dialog">
            <h2 className="dashboard-panel-title" id="plan-upgrade-payment-title">Upgrade Requested</h2>
            <p className="dashboard-panel-copy">{paymentDetails.teamName} · ₹{paymentDetails.balanceDue} due</p>
            {confirmCancel ? (
              <p>Cancel this unpaid upgrade? The payment reference will be closed and the squad will keep its Team Pass.</p>
            ) : (
              <>
                <dl>
                  <dt>Payment reference</dt>
                  <dd>{paymentDetails.paymentOrderId}</dd>
                </dl>
                <p className="dashboard-panel-copy">Confirm cash or UPI at the onboarder desk.</p>
              </>
            )}
            {loadError && <p role="alert">{loadError} Close the dialog and retry registrations before cancelling.</p>}
            {dialogMessage && <p role={dialogMessage.type === 'error' ? 'alert' : 'status'}>{dialogMessage.text}</p>}
            <div className="plan-upgrades-dialog-actions">
              {confirmCancel ? (
                <>
                  <button className="btn-builder-white" type="button" disabled={cancelling} onClick={() => { setConfirmCancel(false); setDialogMessage(null); }}>Keep request</button>
                  <button className="dashboard-danger-button" type="button" disabled={writesDisabled} onClick={() => void cancelUpgrade()}>
                    {cancelling ? 'Cancelling…' : 'Confirm cancellation'}
                  </button>
                </>
              ) : (
                <>
                  <button className="btn-builder-white" type="button" data-dialog-initial-focus onClick={closePaymentDetails}>Close</button>
                  <button className="btn-builder-white" type="button" onClick={() => void copyPaymentReference(paymentDetails.paymentOrderId)}>Copy reference</button>
                  <button className="dashboard-danger-button" type="button" disabled={writesDisabled} onClick={() => { setConfirmCancel(true); setDialogMessage(null); }}>Cancel request</button>
                </>
              )}
            </div>
          </div>
        )}
      </ModalPortal>
    </section>
  );
}
