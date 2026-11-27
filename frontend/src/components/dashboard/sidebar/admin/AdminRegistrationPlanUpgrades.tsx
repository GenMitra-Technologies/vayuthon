import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';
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

export default function AdminRegistrationPlanUpgrades({ apiBase, token, squadId }: { apiBase: string; token: string; squadId?: string | null }) {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [paymentDetails, setPaymentDetails] = useState<(PendingUpgrade & { teamId: string; teamName: string }) | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [dialogMessage, setDialogMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`${apiBase}/api/admin/registrations`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not load registrations.');
      setRegistrations(data.teams || []);
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not load registrations.' });
    } finally { setLoading(false); }
  }, [apiBase, token]);

  useEffect(() => { void load(); }, [load]);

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
    if (!paymentDetails || cancelling) return;
    setCancelling(true);
    setDialogMessage(null);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/registrations/${paymentDetails.teamId}/upgrade-meals/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentOrderId: paymentDetails.paymentOrderId }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not cancel the upgrade request.');
      setPaymentDetails(null);
      setMessage({ type: 'success', text: `${paymentDetails.teamName}: upgrade request cancelled.` });
      await load();
    } catch (error) {
      setDialogMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not cancel the upgrade request.' });
    } finally {
      setCancelling(false);
    }
  }

  const upgrade = async (registration: Registration) => {
    if (workingId) return;
    setWorkingId(registration.id);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/registrations/${registration.id}/upgrade-meals`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not prepare the upgrade.');
      const { balanceDue, paymentOrderId }: { balanceDue: number; paymentOrderId: string | null } = data.upgrade;
      if (balanceDue === 0) {
        setMessage({ type: 'success', text: `${registration.teamName}: Team Pass + Meals is active; no balance was due.` });
      }
      await load();
      if (balanceDue > 0 && paymentOrderId) {
        openPaymentDetails(registration, { balanceDue, paymentOrderId });
      }
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not prepare the upgrade.' });
    } finally { setWorkingId(null); }
  };

  const eligible = registrations.filter((registration) => registration.plan === 'team_pass' && (!squadId || registration.id === squadId));

  return (
    <section className="dashboard-panel plan-upgrades">
      <div className="plan-upgrades-toolbar">
        <div>
          <p className="dashboard-panel-copy">Upgrade a Team Pass registration to Team Pass + Meals. Meals activate after the onboarder confirms any balance due.</p>
          {squadId && <a href="#admin/upgrades">View all plan upgrades</a>}
        </div>
        <button className="btn-builder-white" type="button" onClick={() => void load()} disabled={loading || workingId !== null}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {message && (
        <div role={message.type === 'error' ? 'alert' : 'status'}>
          <DashboardStatus tone={message.type === 'error' ? 'danger' : 'success'}>
            {message.text}
          </DashboardStatus>
        </div>
      )}

      {loading ? (
        <DashboardLoader>Loading registrations…</DashboardLoader>
      ) : eligible.length === 0 ? (
        <p className="dashboard-empty">{squadId ? 'This squad has no Team Pass upgrade available.' : 'No Team Pass registrations are available to upgrade.'}</p>
      ) : (
        <div className="plan-upgrades-list">
          {eligible.map((registration) => {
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
                  <button className="btn-builder-orange" type="button" disabled={workingId !== null} onClick={() => void upgrade(registration)}>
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
            {dialogMessage && <p role={dialogMessage.type === 'error' ? 'alert' : 'status'}>{dialogMessage.text}</p>}
            <div className="plan-upgrades-dialog-actions">
              {confirmCancel ? (
                <>
                  <button className="btn-builder-white" type="button" disabled={cancelling} onClick={() => { setConfirmCancel(false); setDialogMessage(null); }}>Keep request</button>
                  <button className="dashboard-danger-button" type="button" disabled={cancelling} onClick={() => void cancelUpgrade()}>
                    {cancelling ? 'Cancelling…' : 'Confirm cancellation'}
                  </button>
                </>
              ) : (
                <>
                  <button className="btn-builder-white" type="button" data-dialog-initial-focus onClick={closePaymentDetails}>Close</button>
                  <button className="btn-builder-white" type="button" onClick={() => void copyPaymentReference(paymentDetails.paymentOrderId)}>Copy reference</button>
                  <button className="dashboard-danger-button" type="button" onClick={() => { setConfirmCancel(true); setDialogMessage(null); }}>Cancel request</button>
                </>
              )}
            </div>
          </div>
        )}
      </ModalPortal>
    </section>
  );
}
