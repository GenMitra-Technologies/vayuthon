import ListPagination, { useListPagination } from '../../../ListPagination';
import { registrationFollowUpLabels, type RegistrationFollowUpStage } from '../../../../../../shared/registration-follow-up';
import DashboardLoader from '../../DashboardLoader';
import ActionDialog from '../../ActionDialog';
import './registration-follow-up-email.css';
import { useCallback, useEffect, useRef, useState } from 'react';

interface UnpaidSquad {
  id: string;
  teamName: string;
  captainName: string;
  captainEmail: string;
  status: string;
  registrationStage?: RegistrationFollowUpStage;
  registeredAt?: string;
  remindersSentCount: number;
  unsubscribed: boolean;
}

import NextEditionInterestList from './NextEditionInterestList';

type WaitlistView = 'active' | 'granted' | 'history';

interface WaitlistEntry {
  queue?: WaitlistView;
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  squadDetails?: { teamName?: unknown } | null;
  status: string;
  createdAt?: string | null;
  notifiedAt?: string | null;
  registrationGrant?: 'granted' | 'used';
}

const waitlistStatuses: Record<string, string> = {
  waiting: 'Waiting',
  notified: 'Notified',
  registered: 'Squad exists',
  cancelled: 'Cancelled',
};

const waitlistDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

function formatWaitlistDate(value?: string | null) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? `${waitlistDate.format(time)} IST` : '—';
}

interface FollowUpData {
  pendingSquads: Array<{ id: string; fullName: string; email: string; phone?: string; role: string; createdAt?: string }>;
  unpaid: UnpaidSquad[];
  waitlist?: WaitlistEntry[];
  waitlistGrantsAvailable?: boolean;
  waitlistGrantStatusAvailable?: boolean;
  counts: { confirmed: number; unpaid: number; pendingSquad: number; waitlisted: number };
  feedbackSummary?: { total: number; price: number; teammates: number; dates: number; other: number } | null;
}

type BulkAudience = { scope: 'all' } | { scope: 'selected'; ids: string[] };
type BulkPreview = { audience: BulkAudience; requestId: string; count: number; digest: string; subject: string; message: string; link: string };

export default function AdminRegistrationFollowUp({ apiBase, token, refreshVersion = 0, initialWaitlist = false }: { apiBase: string; token: string; refreshVersion?: number; initialWaitlist?: boolean }) {
  const [data, setData] = useState<FollowUpData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [grantTarget, setGrantTarget] = useState<WaitlistEntry | null>(null);
  const [grantBusy, setGrantBusy] = useState(false);
  const [grantError, setGrantError] = useState('');
  const grantInFlight = useRef(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendingAccountId, setSendingAccountId] = useState<string | null>(null);
  const sendInFlight = useRef(false);
  const loadVersion = useRef(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [bulkPreview, setBulkPreview] = useState<BulkPreview | null>(null);
  const [bulkError, setBulkError] = useState('');
  const [bulkPreviewOpen, setBulkPreviewOpen] = useState(false);
  const [bulkUncertain, setBulkUncertain] = useState(false);
  const sending = Boolean(sendingId || sendingAccountId || bulkBusy);
  const [selectedQueue, setSelectedQueue] = useState<'pendingSquad' | 'squadCreated' | 'pendingPayment' | 'waitlist'>(initialWaitlist ? 'waitlist' : 'pendingSquad');
  const [showNextEdition, setShowNextEdition] = useState(false);
  const [waitlistView, setWaitlistView] = useState<WaitlistView>('active');
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const load = useCallback(async (signal?: AbortSignal) => {
    const version = ++loadVersion.current;
    const current = () => !signal?.aborted && version === loadVersion.current;
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/unpaid-registrations`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.unpaid) || !Array.isArray(result.pendingSquads) || !result.counts) {
        throw new Error(result.error || 'Unable to load registration follow-up.');
      }
      if (current()) {
        setData(result);
        const currentIds = new Set<string>(result.pendingSquads.map((account: { id: string }) => account.id));
        setSelection(previous => previous.filter(id => currentIds.has(id)));
      }
    } catch (error) {
      if (current()) setLoadError(error instanceof Error ? error.message : 'Unable to load registration follow-up.');
    } finally {
      if (current()) setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refreshVersion]);

  const grantRegistration = async () => {
    if (!grantTarget || grantInFlight.current || !data?.waitlistGrantsAvailable) return;
    grantInFlight.current = true;
    setGrantBusy(true);
    setGrantError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/waitlist/${encodeURIComponent(grantTarget.id)}/grant-registration`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'X-Requested-With': 'XMLHttpRequest' },
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'Could not grant registration.');
      setGrantTarget(null);
      setNotice({ error: false, text: `Granted one squad registration to ${grantTarget.name}. No notification was sent.` });
      setWaitlistView('granted');
      await load();
    } catch (error) {
      setGrantError(error instanceof Error ? error.message : 'Could not verify the grant. Retry or refresh the waitlist.');
    } finally {
      grantInFlight.current = false;
      setGrantBusy(false);
    }
  };

  const sendReminder = async (squad: UnpaidSquad) => {
    if (sendInFlight.current || loading || loadError || ['cancelled', 'canceled'].includes(squad.status.toLowerCase()) || squad.unsubscribed || squad.remindersSentCount >= 4) return;
    sendInFlight.current = true;
    setSendingId(squad.id);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/admin/unpaid-registrations/${encodeURIComponent(squad.id)}/remind`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Failed to send reminder.');
      setNotice({ error: false, text: `Reminder sent to ${squad.teamName}.` });
      await load();
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : 'Failed to send reminder.' });
    } finally {
      sendInFlight.current = false;
      setSendingId(null);
    }
  };

  const sendAccountEmail = async (account: FollowUpData['pendingSquads'][number]) => {
    if (sendInFlight.current || loading || loadError || bulkUncertain) return;
    sendInFlight.current = true;
    setSendingAccountId(account.id);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/admin/unpaid-registrations/pending-squad/${encodeURIComponent(account.id)}/email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Failed to send the email.');
      setNotice({ error: false, text: result.message || `Email sent to ${account.email}.` });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : 'Failed to send the email.' });
    } finally {
      sendInFlight.current = false;
      setSendingAccountId(null);
    }
  };

  const bulkEmail = async (audience: BulkAudience, retry?: BulkPreview) => {
    if (sendInFlight.current || loading || loadError || (bulkUncertain && !retry)) return;
    sendInFlight.current = true;
    setBulkBusy(true);
    setBulkError('');
    setNotice(undefined);
    const requestId = retry?.requestId ?? crypto.randomUUID();
    try {
      const response = await fetch(`${apiBase}/api/admin/unpaid-registrations/pending-squad/bulk-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, audience, ...(retry && { digest: retry.digest }) }),
      });
      const result = await response.json();
      if (response.status === 409) {
        setBulkPreview(null);
        setBulkPreviewOpen(false);
        setBulkUncertain(false);
        setNotice({ error: true, text: result.error || 'Eligible recipients changed. Preview them again before sending.' });
        return;
      }
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not complete the email batch.');
      if (retry) {
        if (result.queued !== true || !Number.isInteger(result.count)) throw new Error('Could not verify that this email batch was queued. Retry the same confirmation.');
        setBulkPreview(null);
        setBulkPreviewOpen(false);
        setBulkUncertain(false);
        setSelection([]);
        setNotice({ error: false, text: `Queued ${result.count} ${result.count === 1 ? 'email' : 'emails'} for delivery. Check Announcements → Recent targeted broadcasts for status.` });
      } else {
        if (!Number.isInteger(result.count) || result.count < 0 || typeof result.digest !== 'string' ||
          typeof result.subject !== 'string' || typeof result.message !== 'string' || typeof result.link !== 'string') throw new Error('Could not verify the email preview.');
        setBulkPreview({ audience, requestId, count: result.count, digest: result.digest, subject: result.subject, message: result.message, link: result.link });
        setBulkPreviewOpen(true);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not complete the email batch.';
      if (retry) {
        setBulkUncertain(true);
        setBulkError(`${message} Check the same request before starting another email batch.`);
      } else setNotice({ error: true, text: message });
    } finally {
      sendInFlight.current = false;
      setBulkBusy(false);
    }
  };

  const dismissBulkPreview = () => {
    setBulkPreviewOpen(false);
    if (!bulkUncertain) {
      setBulkPreview(null);
      setBulkError('');
    }
  };

  const needsCheckout = data?.unpaid.filter(squad => squad.registrationStage === 'squad_created' || squad.registrationStage === 'squad_incomplete') || [];
  const checkoutStarted = data?.unpaid.filter(squad => squad.registrationStage !== 'squad_created' && squad.registrationStage !== 'squad_incomplete') || [];
  const visibleSquads = selectedQueue === 'squadCreated' ? needsCheckout : checkoutStarted;

  const accountsPage = useListPagination(data?.pendingSquads ?? []);
  const squadsPage = useListPagination(visibleSquads, selectedQueue);
  const waitlist = Array.isArray(data?.waitlist) ? data.waitlist : null;
  const waitlistQueues: Record<WaitlistView, WaitlistEntry[]> = { active: [], granted: [], history: [] };
  for (const entry of waitlist ?? []) {
    const queue = entry.queue ?? (entry.registrationGrant === 'used' || !['waiting', 'notified'].includes(entry.status)
      ? 'history' : entry.registrationGrant === 'granted' ? 'granted' : 'active');
    waitlistQueues[queue].push(entry);
  }
  const visibleWaitlist = waitlistQueues[waitlistView];
  const waitlistPage = useListPagination(visibleWaitlist, waitlistView);

  return (
    <div className="dashboard-workspace registration-follow-up">
      <section className="dashboard-panel" aria-label="Registration follow-up queues">
        <div className="registration-bulk-toolbar-actions">
          <button type="button" className={showNextEdition ? 'btn-builder-orange' : 'btn-builder-white'}
            aria-pressed={showNextEdition} onClick={() => setShowNextEdition(value => !value)}>Next-edition interest</button>
        </div>
        {showNextEdition ? <NextEditionInterestList apiBase={apiBase} token={token} /> : <>
        {loading && <DashboardLoader>Loading registration follow-up…</DashboardLoader>}
        {loadError && <div>
          <p className="dashboard-alert registration-follow-up-alert" role="alert">{loadError}</p>
          <button className="btn-builder-white" type="button" disabled={sending} onClick={() => void load()}>Try again</button>
        </div>}
        {notice && <p className={`registration-follow-up-notice${notice.error ? ' is-error' : ' is-success'}`} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        {!loading && !loadError && data && (
          <>
            <div className="registration-follow-up-summary" aria-label="Registration follow-up queues">
              <button type="button" className={`registration-follow-up-summary-card is-squad${selectedQueue === 'pendingSquad' ? ' is-selected' : ''}`} aria-pressed={selectedQueue === 'pendingSquad'} onClick={() => setSelectedQueue('pendingSquad')}>
                <span className="registration-follow-up-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m6-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm6-3a4 4 0 0 1 0 7m2 2a4 4 0 0 1 2 4v1" /></svg></span>
                <span className="registration-follow-up-summary-copy"><strong>Pending squad</strong><small>Recent accounts without a squad</small></span>
                <b>{data.counts.pendingSquad}</b>
              </button>
              <button type="button" className={`registration-follow-up-summary-card is-squad${selectedQueue === 'squadCreated' ? ' is-selected' : ''}`} aria-pressed={selectedQueue === 'squadCreated'} onClick={() => setSelectedQueue('squadCreated')}>
                <span className="registration-follow-up-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8 12 3 3 5-6" /></svg></span>
                <span className="registration-follow-up-summary-copy"><strong>Squad Created</strong><small>Checkout not started</small></span>
                <b>{needsCheckout.length}</b>
              </button>
              <button type="button" className={`registration-follow-up-summary-card is-payment${selectedQueue === 'pendingPayment' ? ' is-selected' : ''}`} aria-pressed={selectedQueue === 'pendingPayment'} onClick={() => setSelectedQueue('pendingPayment')}>
                <span className="registration-follow-up-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4" /></svg></span>
                <span className="registration-follow-up-summary-copy"><strong>Payment Pending</strong><small>Checkout started, not paid</small></span>
                <b>{checkoutStarted.length}</b>
              </button>
              <button type="button" className={`registration-follow-up-summary-card is-payment${selectedQueue === 'waitlist' ? ' is-selected' : ''}`} aria-pressed={selectedQueue === 'waitlist'} onClick={() => { setSelectedQueue('waitlist'); setWaitlistView('active'); }}>
                <span className="registration-follow-up-summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2" /></svg></span>
                <span className="registration-follow-up-summary-copy"><strong>Waitlist</strong><small>Currently waiting for a spot</small></span>
                <b>{data.counts.waitlisted}</b>
              </button>
            </div>
            {selectedQueue === 'waitlist' ? <>
              <div className="registration-follow-up-list-heading">
                <div><h2>Waitlist</h2><p>People who still need a spot appear first, ordered by when they joined. Existing squads and used grants are in History.</p></div>
                <button className="btn-builder-white" type="button" disabled={sending} onClick={() => void load()}>Refresh waitlist</button>
              </div>
              {waitlist === null ? <p className="dashboard-alert registration-follow-up-alert" role="alert">Waitlist entries weren’t included in the response. Refresh to try again.</p> : <>
                {data.waitlistGrantStatusAvailable === false && <p className="dashboard-alert registration-follow-up-alert" role="status">Grant status is unavailable. Refresh before acting on the queue.</p>}
                <div className="registration-bulk-toolbar-actions" role="group" aria-label="Waitlist views">
                  {([['active', 'Active queue'], ['granted', 'Granted'], ['history', 'History']] as const).map(([view, label]) =>
                    <button type="button" key={view} className={waitlistView === view ? 'btn-builder-orange' : 'btn-builder-white'}
                      aria-pressed={waitlistView === view} onClick={() => setWaitlistView(view)}>{label} · {waitlistQueues[view].length}</button>
                  )}
                </div>
                <ListPagination label="Waitlist" pagination={waitlistPage} />
                <div className="dashboard-list">
                  {waitlistPage.items.map(entry => {
                    const rawTeamName = entry.squadDetails?.teamName;
                    const teamName = typeof rawTeamName === 'string' ? rawTeamName.trim() : '';
                    return <article className="dashboard-list-card registration-follow-up-card" key={entry.id}>
                      <div className="dashboard-list-card-copy registration-follow-up-card-copy">
                        <div className="registration-follow-up-card-title">
                          <strong>{teamName || entry.name}</strong>
                          <span className="registration-follow-up-status">{Object.hasOwn(waitlistStatuses, entry.status) ? waitlistStatuses[entry.status] : 'Unknown'}</span>
                        </div>
                        <div className="registration-follow-up-details">
                          {teamName && <div><span>Contact</span><strong>{entry.name}</strong></div>}
                          <div><span>Email</span><strong>{entry.email}</strong></div>
                          <div><span>Mobile</span><strong>{entry.phone || '—'}</strong></div>
                          <div><span>Joined</span><strong>{formatWaitlistDate(entry.createdAt)}</strong></div>
                          {entry.notifiedAt && <div><span>Notified on</span><strong>{formatWaitlistDate(entry.notifiedAt)}</strong></div>}
                        </div>
                      </div>
                      {entry.registrationGrant ? <span className="registration-follow-up-status">{entry.registrationGrant === 'used' ? 'Grant used' : waitlistView === 'history' ? 'Grant on file' : 'Registration granted'}</span>
                        : waitlistView === 'active' && data.waitlistGrantsAvailable && ['waiting', 'notified'].includes(entry.status)
                          ? <button className="btn-builder-white" type="button" onClick={() => { setGrantError(''); setGrantTarget(entry); }}>Grant registration</button> : null}
                    </article>;
                  })}
                  {visibleWaitlist.length === 0 && <div className="registration-follow-up-empty"><span aria-hidden="true">✓</span><strong>{waitlist.length === 0 ? 'No waitlist signups yet' : waitlistView === 'active' ? 'No one is waiting for a spot' : waitlistView === 'granted' ? 'No unused grants' : 'No waitlist history yet'}</strong></div>}
                </div>
              </>}
            </> : selectedQueue === 'pendingSquad' ? <>
            <div className="registration-follow-up-list-heading">
              <div><h2>Pending squad</h2><p>Recent participant accounts not linked to an active squad in this edition.</p></div>
              <span>{data.pendingSquads.length} {data.pendingSquads.length === 1 ? 'account' : 'accounts'}</span>
            </div>
            {bulkUncertain && !bulkPreviewOpen && <div className="registration-bulk-toolbar">
              <p role="status">The last email request is unconfirmed. Check that same request before sending again.</p>
              <div className="registration-bulk-toolbar-actions"><button type="button" className="btn-builder-orange" onClick={() => setBulkPreviewOpen(true)}>Resume email confirmation</button></div>
            </div>}
            {data.pendingSquads.length > 0 && !bulkUncertain && <div className="registration-bulk-toolbar" aria-label="Pending squad email actions">
              <p>{selection.length ? `${selection.length} selected` : 'Select accounts below, or email all eligible accounts in this queue.'}</p>
              <div className="registration-bulk-toolbar-actions">
                {!!selection.length && <button type="button" className="btn-builder-white" disabled={sending} onClick={() => setSelection([])}>Clear selection</button>}
                <button type="button" className="btn-builder-white" disabled={sending || !selection.length} onClick={() => void bulkEmail({ scope: 'selected', ids: selection })}>Email selected</button>
                <button type="button" className="btn-builder-white" disabled={sending} onClick={() => void bulkEmail({ scope: 'all' })}>Email all eligible</button>
              </div>
            </div>}
            <ListPagination label="Pending squad accounts" pagination={accountsPage} disabled={sending} />
            <div className="dashboard-list">
              {accountsPage.items.map((account) => (
                <article className="dashboard-list-card registration-follow-up-card registration-follow-up-account" key={account.id}>
                  <div className="dashboard-list-card-copy registration-follow-up-card-copy">
                    <div className="registration-follow-up-card-title">
                      <label className="registration-bulk-select">
                        <input type="checkbox" aria-label={`Select ${account.fullName || account.email} for email`} disabled={sending || bulkUncertain} checked={selection.includes(account.id)}
                          onChange={event => {
                            const selected = event.currentTarget.checked;
                            setSelection(previous => selected ? [...previous, account.id] : previous.filter(id => id !== account.id));
                          }} />
                        <strong>{account.fullName || 'Participant account'}</strong>
                      </label>
                      <span className="registration-follow-up-status is-account">Pending squad</span>
                    </div>
                    <div className="registration-follow-up-details">
                      <div><span>Email</span><a href={`mailto:${account.email}`}>{account.email}</a></div>
                      <div><span>Mobile</span>{account.phone ? <a href={`tel:${account.phone}`}>{account.phone}</a> : <strong>—</strong>}</div>
                      <div><span>Account</span><strong>{account.role === 'captain' ? 'Captain' : 'Participant'}</strong></div>
                      <div><span>Created</span><strong>{account.createdAt ? new Date(account.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</strong></div>
                    </div>
                  </div>
                  <div className="registration-follow-up-account-actions">
                    <button className="btn-builder-white" type="button" disabled={sending || bulkUncertain} onClick={() => void sendAccountEmail(account)}>{sendingAccountId === account.id ? 'Sending…' : 'Email'}</button>
                    {account.phone && <a className="btn-builder-white" href={`tel:${account.phone}`}>Call</a>}
                  </div>
                </article>
              ))}
              {data.pendingSquads.length === 0 && <div className="registration-follow-up-empty"><span aria-hidden="true">✓</span><strong>No accounts are waiting to form a squad</strong><p>Recent participant accounts are already linked to squads.</p></div>}
            </div>
            </> : <>
            <div className="registration-follow-up-list-heading">
              <div><h2>{selectedQueue === 'squadCreated' ? 'Squad Created' : 'Payment Pending'}</h2><p>{selectedQueue === 'squadCreated' ? 'Squads that have not started checkout, including incomplete drafts.' : 'Squads that started checkout but have not paid.'}</p></div>
              <span>{visibleSquads.length} {visibleSquads.length === 1 ? 'squad' : 'squads'}</span>
            </div>
            <ListPagination label={selectedQueue === 'squadCreated' ? "Squad Created" : "Payment Pending"} pagination={squadsPage} disabled={sending} />
            <div className="dashboard-list">
              {squadsPage.items.map((squad) => (
                <article className="dashboard-list-card registration-follow-up-card" key={squad.id}>
                  <div className="dashboard-list-card-copy registration-follow-up-card-copy">
                    <div className="registration-follow-up-card-title"><strong>{squad.teamName}</strong><span className="registration-follow-up-status">{registrationFollowUpLabels[squad.registrationStage || 'payment_pending']}</span></div>
                    <div className="registration-follow-up-details">
                      <div><span>Captain</span><strong>{squad.captainName}</strong></div>
                      <div><span>Email</span><a href={`mailto:${squad.captainEmail}`}>{squad.captainEmail}</a></div>
                      <div><span>Registered</span><strong>{squad.registeredAt ? new Date(squad.registeredAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</strong></div>
                      <div><span>Reminders</span><strong>{squad.unsubscribed ? 'Unsubscribed' : `${squad.remindersSentCount} / 4 reminders sent`}</strong></div>
                    </div>
                  </div>
                  <button
                    className="btn-builder-orange"
                    type="button"
                    aria-label={`Send reminder to ${squad.teamName}`}
                    disabled={sending || ['cancelled', 'canceled'].includes(squad.status.toLowerCase()) || squad.unsubscribed || squad.remindersSentCount >= 4}
                    onClick={() => void sendReminder(squad)}
                  >
                    {sendingId === squad.id ? 'Sending…' : ['cancelled', 'canceled'].includes(squad.status.toLowerCase()) ? 'Cancelled' : 'Send reminder'}
                  </button>
                </article>
              ))}
              {visibleSquads.length === 0 && <div className="registration-follow-up-empty"><span aria-hidden="true">✓</span><strong>You’re all caught up</strong><p>No squads need registration follow-up right now.</p></div>}
            </div>
            </>}
          </>
        )}
        </>}
      </section>
      {grantTarget && (
        <ActionDialog title="Grant one squad registration" maxWidth="540px" busy={grantBusy}
          description={`${grantTarget.name} (${grantTarget.email}) can register and pay for one squad before the normal deadline, even when registration is full.`}
          onClose={() => setGrantTarget(null)}>
          <p>The public waitlist stays in place. The captain must sign in with this verified email. This does not confirm or pay for their squad, and no notification is sent.</p>
          {grantError && <p className="dashboard-alert" role="alert">{grantError}</p>}
          <div className="dashboard-form-actions">
            <button type="button" className="btn-builder-white" data-dialog-initial-focus disabled={grantBusy} onClick={() => setGrantTarget(null)}>Cancel</button>
            <button type="button" className="btn-builder-orange" disabled={grantBusy} onClick={() => void grantRegistration()}>{grantBusy ? 'Granting…' : 'Grant registration'}</button>
          </div>
        </ActionDialog>
      )}
      {bulkPreview && bulkPreviewOpen && (
        <ActionDialog title="Review registration email" maxWidth="540px" busy={bulkBusy}
          description={bulkPreview.audience.scope === 'all' ? 'All eligible accounts in Pending squad.' : 'Eligible accounts from your selection.'}
          onClose={dismissBulkPreview}>
          <div className="registration-bulk-preview">
            <p><strong>{bulkPreview.count} {bulkPreview.count === 1 ? 'recipient' : 'recipients'}</strong></p>
            {bulkPreview.count > 0 ? <>
              <p>Only verified accounts without an active squad are eligible. Opted-out accounts are excluded, and each recipient gets a separate email.</p>
              <div className="registration-bulk-message">
                <p><strong>Subject:</strong> {bulkPreview.subject}</p>
                <p>{bulkPreview.message}</p>
                <p>Registration guide: <span>{bulkPreview.link}</span></p>
              </div>
            </> : <p>No eligible accounts have a verified email. Nothing will be sent.</p>}
            {bulkError && <p className="dashboard-alert" role="alert">{bulkError}</p>}
          </div>
          <div className="dashboard-form-actions registration-bulk-dialog-actions">
            <button type="button" className="btn-builder-white" data-dialog-initial-focus disabled={bulkBusy} onClick={dismissBulkPreview}>{bulkUncertain ? 'Close for now' : 'Cancel'}</button>
            <button type="button" className="btn-builder-orange" disabled={bulkBusy || !bulkPreview.count || loading || Boolean(loadError)}
              onClick={() => void bulkEmail(bulkPreview.audience, bulkPreview)}>
              {bulkBusy ? 'Checking…' : bulkUncertain ? 'Retry same request' : `Queue ${bulkPreview.count} ${bulkPreview.count === 1 ? 'email' : 'emails'}`}
            </button>
          </div>
        </ActionDialog>
      )}
      {!loading && !loadError && data?.feedbackSummary && data.feedbackSummary.total > 0 && (
        <section className="dashboard-panel registration-follow-up-feedback" aria-labelledby="checkout-feedback-title">
          <div className="dashboard-eyebrow">// REGISTRATION INSIGHTS</div>
          <h2 className="dashboard-panel-title" id="checkout-feedback-title">Checkout feedback</h2>
          <p className="dashboard-panel-copy">{data.feedbackSummary.total} responses from people who left checkout.</p>
          <div className="visitor-stat-grid registration-follow-up-stats registration-follow-up-feedback-stats">
            {([['Price', data.feedbackSummary.price], ['Teammates', data.feedbackSummary.teammates], ['Dates', data.feedbackSummary.dates], ['Other', data.feedbackSummary.other]] as const).map(([label, count]) => <article key={label}><span>{label}</span><strong>{count}</strong></article>)}
          </div>
        </section>
      )}
    </div>
  );
}
