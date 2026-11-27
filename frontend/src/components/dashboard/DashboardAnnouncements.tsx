import { useEffect, useRef, useState } from 'react';
import { announcementLink, announcementSeverity } from '../../utils/announcement-display';

interface EventNotice {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: string;
  action_url?: string;
  action_text?: string;
}

export default function DashboardAnnouncements({ apiBase, token }: { apiBase: string; token: string }) {
  const [notices, setNotices] = useState<EventNotice[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch(`${apiBase}/api/content/dashboard-announcements`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = response.ok ? await response.json() : null;
        if (!controller.signal.aborted && Array.isArray(data?.announcements)) setNotices(data.announcements);
        if (response.status === 401 && !controller.signal.aborted) setNotices([]);
      } catch {
        // Keep the most recent notices while the connection recovers.
      } finally {
        loading = false;
      }
    }
    void load();
    const interval = setInterval(load, 45000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [apiBase, token]);

  const visible = notices.filter(notice => !dismissed.includes(notice.id));
  const alert = visible.find(notice => notice.type === 'modal_alert');

  useEffect(() => {
    if (alert && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [alert?.id]);

  function dismiss(id: string) {
    setDismissed(previous => [...previous, id]);
  }

  function action(notice: EventNotice) {
    const href = announcementLink(notice.action_url);
    return href && <a className="btn-builder-white" href={href}>{notice.action_text || 'Open link'}</a>;
  }

  return (
    <>
      {visible.filter(notice => notice.type === 'dashboard_banner').map(notice => (
        <section key={notice.id} className="dashboard-event-notice" data-severity={announcementSeverity(notice.severity)} aria-label={notice.title}>
          <p>{notice.message}</p>
          <div className="dashboard-card-actions">
            {action(notice)}
            <button type="button" className="btn-builder-white" onClick={() => dismiss(notice.id)}>Dismiss banner</button>
          </div>
        </section>
      ))}
      {alert && (
        <dialog key={alert.id} ref={dialog} className="dashboard-event-notice dashboard-event-dialog"
          data-severity={announcementSeverity(alert.severity)} aria-labelledby="dashboard-event-dialog-title"
          aria-describedby="dashboard-event-dialog-message" onClose={() => dismiss(alert.id)}>
          <h2 id="dashboard-event-dialog-title" className="dashboard-panel-title">{alert.title}</h2>
          <p id="dashboard-event-dialog-message">{alert.message}</p>
          <div className="dashboard-card-actions">
            {action(alert)}
            <form method="dialog"><button className="btn-builder-white" autoFocus>Dismiss alert</button></form>
          </div>
        </dialog>
      )}
    </>
  );
}
