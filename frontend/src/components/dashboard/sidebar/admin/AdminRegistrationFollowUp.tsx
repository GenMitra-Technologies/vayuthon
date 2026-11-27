import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';

interface UnpaidSquad {
  id: string;
  teamName: string;
  captainName: string;
  captainEmail: string;
  registeredAt?: string;
  remindersSentCount: number;
  unsubscribed: boolean;
}

interface FollowUpData {
  unpaid: UnpaidSquad[];
  counts: { confirmed: number; unpaid: number; waitlisted: number };
  feedbackSummary?: { total: number; price: number; teammates: number; dates: number; other: number } | null;
}

export default function AdminRegistrationFollowUp({ apiBase, token }: { apiBase: string; token: string }) {
  const [data, setData] = useState<FollowUpData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/unpaid-registrations`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.unpaid) || !result.counts) {
        throw new Error(result.error || 'Unable to load registration follow-up.');
      }
      if (!signal?.aborted) setData(result);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : 'Unable to load registration follow-up.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const sendReminder = async (squad: UnpaidSquad) => {
    if (sendingId || loading || loadError || squad.unsubscribed || squad.remindersSentCount >= 4) return;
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
      setSendingId(null);
    }
  };

  return (
    <div className="dashboard-workspace">
      <section className="dashboard-panel" aria-labelledby="registration-follow-up-queue">
        <div className="admin-workspace-toolbar">
          <h3 className="dashboard-panel-title" id="registration-follow-up-queue">Unpaid squads</h3>
          <button className="btn-builder-white" type="button" disabled={loading || sendingId !== null} onClick={() => void load()}>
            {loadError ? 'Try again' : 'Refresh follow-up'}
          </button>
        </div>
        {loading && <DashboardLoader>Loading registration follow-up…</DashboardLoader>}
        {loadError && <p role="alert">{loadError}</p>}
        {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        {!loading && !loadError && data && (
          <>
            <p>{data.counts.confirmed} confirmed · {data.counts.unpaid} unpaid · {data.counts.waitlisted} waitlisted</p>
            <div className="dashboard-list">
              {data.unpaid.map((squad) => (
                <article className="dashboard-list-card" key={squad.id}>
                  <div className="dashboard-list-card-copy" style={{ overflowWrap: 'anywhere' }}>
                    <strong>{squad.teamName}</strong>
                    <span>{squad.captainName} · {squad.captainEmail}</span>
                    <span>{squad.registeredAt ? `Registered ${new Date(squad.registeredAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })} · ` : ''}{squad.unsubscribed ? 'Unsubscribed' : `${squad.remindersSentCount} / 4 reminders sent`}</span>
                  </div>
                  <button
                    className="btn-builder-white"
                    type="button"
                    aria-label={`Send reminder to ${squad.teamName}`}
                    disabled={sendingId !== null || squad.unsubscribed || squad.remindersSentCount >= 4}
                    onClick={() => void sendReminder(squad)}
                  >
                    {sendingId === squad.id ? 'Sending…' : 'Send reminder'}
                  </button>
                </article>
              ))}
              {data.unpaid.length === 0 && <p className="dashboard-empty">No unpaid registrations pending checkout.</p>}
            </div>
          </>
        )}
      </section>
      {!loading && !loadError && data?.feedbackSummary && data.feedbackSummary.total > 0 && (
        <section className="dashboard-panel" aria-labelledby="checkout-feedback-title">
          <h3 className="dashboard-panel-title" id="checkout-feedback-title">Checkout feedback ({data.feedbackSummary.total})</h3>
          <p>Price {data.feedbackSummary.price} · Teammates {data.feedbackSummary.teammates} · Dates {data.feedbackSummary.dates} · Other {data.feedbackSummary.other}</p>
        </section>
      )}
    </div>
  );
}
