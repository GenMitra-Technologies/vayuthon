import React, { useCallback, useEffect, useState } from 'react';

type Registration = {
  id: string;
  teamName: string;
  captainName: string;
  status: string;
  plan: string | null;
  amountPaid: number;
};

export default function AdminRegistrationPlanUpgrades({ apiBase, token, squadId }: { apiBase: string; token: string; squadId?: string | null }) {
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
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
      const result = data.upgrade;
      setMessage({ type: 'success', text: result.balanceDue > 0
        ? `${registration.teamName}: collect ₹${result.balanceDue} by cash or UPI. Payment reference: ${result.paymentOrderId}. Meals activate after the onboarder confirms payment.`
        : `${registration.teamName}: Team Pass + Meals is active; no balance was due.` });
      await load();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Could not prepare the upgrade.' });
    } finally { setWorkingId(null); }
  };

  const eligible = registrations.filter((registration) => registration.plan === 'team_pass' && (!squadId || registration.id === squadId));

  return <section className="dashboard-panel">
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start', flexWrap: 'wrap' }}>
      <p className="dashboard-panel-copy">Upgrade a Team Pass registration to Team Pass + Meals. The balance is based on payments recorded; meal entitlement begins only after the balance is confirmed at the onboarder desk.</p>
      <button className="btn-builder-white" type="button" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {squadId && <a href="#admin/upgrades">View all plan upgrades</a>}
    {message && <p role={message.type === 'error' ? 'alert' : 'status'} style={{ padding: '10px 12px', borderRadius: 8, color: message.type === 'success' ? '#065F46' : '#991B1B', background: message.type === 'success' ? '#ECFDF5' : '#FEF2F2', border: `1px solid ${message.type === 'success' ? '#A7F3D0' : '#FECACA'}` }}>{message.text}</p>}
    {loading ? <p className="dashboard-panel-copy">Loading registrations…</p> : eligible.length === 0 ? <p className="dashboard-panel-copy">{squadId ? 'This squad has no Team Pass upgrade available.' : 'No Team Pass registrations are available to upgrade.'}</p> : <div style={{ display: 'grid', gap: 9, marginTop: 14 }}>
      {eligible.map((registration) => <article key={registration.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, border: '1px solid #E2E8F0', borderRadius: 8, padding: '10px 12px' }}>
        <div><strong>{registration.teamName}</strong><div style={{ color: '#64748B', fontSize: 12 }}>{registration.captainName} · {registration.status.replace('_', ' ')} · paid ₹{registration.amountPaid || 0}</div></div>
        <button className="btn-builder-orange" type="button" disabled={workingId !== null} onClick={() => void upgrade(registration)}>{workingId === registration.id ? 'Preparing…' : 'Upgrade · collect balance'}</button>
      </article>)}
    </div>}
  </section>;
}
