import { useEffect, useState } from 'react';
import { crmReportReferralTypes, type CrmManagerReport as Report } from '../../../../../../shared/crm-manager-report';
import { isRegistrationFollowUpStage, registrationFollowUpLabels } from '../../../../../../shared/registration-follow-up';

const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const formatAge = (hrs: number | null) => hrs === null ? 'Not recorded' : hrs < 24 ? `${hrs}h` : `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
const percent = (value: number, total: number) => total ? `${Math.round(100 * value / total)}%` : '—';
const isCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
function isReport(data: any): data is Report {
  return data && typeof data.generatedAt === 'string' && Number.isFinite(Date.parse(data.generatedAt))
    && ['total', 'onlineCheckout', 'confirmed', 'checkoutConfirmed', 'paymentReview'].every(key => isCount(data.squads?.[key]))
    && isCount(data.overdue?.total) && Array.isArray(data.overdue?.byOwner)
    && data.overdue.byOwner.every((row: any) => typeof row?.key === 'string' && typeof row?.label === 'string' && isCount(row.count))
    && Array.isArray(data.stages) && data.stages.every((row: any) => typeof row?.stage === 'string'
      && isRegistrationFollowUpStage(row.stage) && isCount(row.count) && isCount(row.timedCount)
      && (row.medianAgeHours === null || isCount(row.medianAgeHours)))
    && Array.isArray(data.referrals) && data.referrals.every((row: any) => typeof row?.type === 'string'
      && Object.hasOwn(crmReportReferralTypes, row.type) && isCount(row.squads) && isCount(row.confirmed));
}

export default function CrmManagerReport({ apiBase, token }: { apiBase: string; token: string }) {
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [state, setState] = useState<Report | 'loading' | 'error'>('loading');

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setState('loading');
    void (async () => {
      try {
        const response = await fetch(`${apiBase}/api/admin/crm-manager-report`, {
          signal: controller.signal, headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok || data?.success !== true || !isReport(data.report)) throw new Error();
        if (!controller.signal.aborted) setState(data.report);
      } catch {
        if (!controller.signal.aborted) setState('error');
      }
    })();
    return () => controller.abort();
  }, [apiBase, token, open, reload]);

  return <details className="dashboard-panel crm-manager-report" onToggle={event => {
    if (event.currentTarget.open) setState('loading');
    setOpen(event.currentTarget.open);
  }}>
    <summary>CRM manager report</summary>
    {open && (state === 'loading' ? <p role="status">Loading the CRM report…</p>
      : state === 'error' ? <p role="alert">The CRM report couldn’t be loaded.</p>
      : <div className="crm-manager-content">
        <p>Current snapshot · {clock.format(new Date(state.generatedAt))} IST. Squads count once; accounts without a squad are tracked separately.</p>
        <div className="crm-manager-metrics">
          <div><span>Squads in scope</span><strong>{state.squads.total}</strong></div>
          <div><span>Online checkout recorded</span><strong>{state.squads.onlineCheckout}</strong><small>{state.squads.checkoutConfirmed} of these squads are confirmed</small></div>
          <div><span>Confirmed squads</span><strong>{state.squads.confirmed}</strong><small>{percent(state.squads.confirmed, state.squads.total)} of squads in scope</small></div>
          <div><span>Overdue callbacks</span><strong>{state.overdue.total}</strong></div>
        </div>
        {state.squads.paymentReview > 0 && <p><strong>{state.squads.paymentReview}</strong> with payment recorded but registration not confirmed. Review before requesting another payment.</p>}
        <div className="crm-manager-sections">
          <section aria-label="Open leads by stage"><h3>Open leads by stage</h3>
            <ul>{state.stages.map(row => <li key={row.stage}><div><strong>{registrationFollowUpLabels[row.stage]}</strong><small>Median age: {formatAge(row.medianAgeHours)}{row.timedCount < row.count && row.timedCount > 0 ? ` (${row.timedCount} of ${row.count} timed)` : ''}</small></div><span>{row.count}</span></li>)}</ul>
          </section>
          <section aria-label="Overdue callbacks by owner"><h3>Overdue by owner</h3>
            {state.overdue.byOwner.length ? <ul>{state.overdue.byOwner.map(row => <li key={row.key}><strong>{row.label}</strong><span>{row.count}</span></li>)}</ul> : <p>No overdue callbacks.</p>}
          </section>
          <section aria-label="Confirmed squads by referral"><h3>Confirmed by referral</h3>
            {state.referrals.length ? <ul>{state.referrals.map(row => <li key={row.type}><strong>{crmReportReferralTypes[row.type]}</strong><span>{row.confirmed} of {row.squads} · {percent(row.confirmed, row.squads)}</span></li>)}</ul> : <p>No squads to report.</p>}
          </section>
        </div>
      </div>)}
    {open && state !== 'loading' && <button className="btn-builder-white" type="button" onClick={() => setReload(value => value + 1)}>
      {state === 'error' ? 'Retry CRM report' : 'Refresh report'}
    </button>}
  </details>;
}
