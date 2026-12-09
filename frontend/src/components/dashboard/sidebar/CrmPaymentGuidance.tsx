import { useEffect, useState } from 'react';
import { crmPaymentStates, crmPlanActions, crmPlanBlockers, isCrmPaymentGuidance, type CrmPaymentGuidance as Guidance } from '../../../../../shared/crm-payment-guidance';

const nextSteps: Record<Guidance['paymentState'], string> = {
  confirmed: 'No registration payment follow-up is needed.',
  paid_recorded: 'Do not ask the captain to pay again. Check why the registration hasn’t been confirmed.',
  waitlisted: 'Do not send the captain to payment while the squad is waitlisted.',
  incomplete: 'Ask the captain to finish the squad details before paying.',
  not_started: 'If the captain is ready to pay, direct them to Dashboard → Payment.',
  checkout_started: 'Ask the captain to check Dashboard → Payment. If they report a charge, verify the payment before asking them to retry.',
  verify_first: 'Check the payment in Accounts & payments before recommending a retry or a new payment link.',
  closed: 'Check the registration record before advising the captain to pay.',
};

export default function CrmPaymentGuidance({ apiBase, token, teamId }: { apiBase: string; token: string | null; teamId: string }) {
  const [refresh, setRefresh] = useState(0);
  const [state, setState] = useState<Guidance | 'loading' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    void (async () => {
      try {
        const response = await fetch(`${apiBase}/api/helpdesk/leads/${encodeURIComponent(teamId)}/payment-guidance`, {
          signal: controller.signal, headers: { Authorization: `Bearer ${token || ''}` },
        });
        const data = await response.json();
        if (!response.ok || data?.success !== true || !isCrmPaymentGuidance(data.guidance)) throw new Error();
        if (!controller.signal.aborted) setState(data.guidance);
      } catch {
        if (!controller.signal.aborted) setState('error');
      }
    })();
    return () => controller.abort();
  }, [apiBase, token, teamId, refresh]);

  return <section className="helpdesk-lead-section crm-payment-guidance">
    <div className="helpdesk-lead-section-heading"><div><h3>Payment guidance</h3><p>Read-only registration status. No payment or plan changes are made here.</p></div></div>
    {state === 'loading' ? <p role="status">Checking payment guidance…</p>
      : state === 'error' ? <><p role="status">Payment guidance couldn’t be loaded. Don’t assume the squad is unpaid.</p>
        <button type="button" className="btn-builder-white" onClick={() => setRefresh(value => value + 1)}>Retry payment guidance</button></>
      : <><p><strong>{crmPaymentStates[state.paymentState]}</strong></p>
        <p>{nextSteps[state.paymentState]}</p>
        {!['confirmed','paid_recorded'].includes(state.paymentState) && <>
          <p><strong>{crmPlanActions[state.planAction]}</strong></p>
          {state.planBlocker && <p>{crmPlanBlockers[state.planBlocker]}</p>}
          {state.planAction === 'change' && <p>Only the captain can use this in Dashboard → Payment.</p>}
          {state.planAction === 'cancel_cashfree' && <p>Only the captain can use this in Dashboard → Payment. Cashfree must confirm the old checkout is cancelled before the plan can change.</p>}
        </>}
        <button type="button" className="btn-builder-white" onClick={() => setRefresh(value => value + 1)}>Refresh payment guidance</button></>}
  </section>;
}
