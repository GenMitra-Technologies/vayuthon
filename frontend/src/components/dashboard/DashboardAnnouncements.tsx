import { useEffect, useState } from 'react';
import { readDashboardAnnouncements } from '../../utils/dashboard-announcements';
import ActionDialog from './ActionDialog';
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

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    let lastAttempt = -Infinity;
    async function load() {
      if (loading || document.hidden || performance.now() - lastAttempt < 5000) return;
      lastAttempt = performance.now();
      loading = true;
      try {
        const response = await readDashboardAnnouncements(apiBase, token);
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
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', load);
    };
  }, [apiBase, token]);

  const visible = notices.filter(notice => !dismissed.includes(notice.id));
  const alert = visible.find(notice => notice.type === 'modal_alert');

  function dismiss(id: string) {
    setDismissed(previous => [...previous, id]);
  }

  function action(notice: EventNotice) {
    const href = announcementLink(notice.action_url);
    return href && <a className="btn-builder-orange" href={href}>{notice.action_text || 'Open link'}</a>;
  }

  return (
    <>
      {visible.filter(notice => notice.type === 'dashboard_banner').map(notice => (
        <section key={notice.id} className="dash-card dashboard-announcement-banner"
          data-severity={announcementSeverity(notice.severity)} aria-label={notice.title}>
          <div className="dashboard-announcement-copy">
            <span className="announcement-severity" data-severity={announcementSeverity(notice.severity)}>
              {announcementSeverity(notice.severity) === 'info' ? 'Announcement' : notice.severity}
            </span>
            <p>{notice.message}</p>
          </div>
          <div className="dashboard-announcement-actions">
            {action(notice)}
            <button type="button" className="btn-builder-white" onClick={() => dismiss(notice.id)}>Dismiss banner</button>
          </div>
        </section>
      ))}
      {alert && (
        <ActionDialog key={alert.id} title={alert.title} maxWidth="520px" onClose={() => dismiss(alert.id)}>
          <span className="announcement-severity" data-severity={announcementSeverity(alert.severity)}>
            {announcementSeverity(alert.severity) === 'info' ? 'Announcement' : alert.severity}
          </span>
          <p className="dashboard-panel-copy dashboard-announcement-message">{alert.message}</p>
          <div className="dashboard-form-actions">
            <button type="button" className="btn-builder-white" data-dialog-initial-focus onClick={() => dismiss(alert.id)}>Dismiss alert</button>
            {action(alert)}
          </div>
        </ActionDialog>
      )}
    </>
  );
}
