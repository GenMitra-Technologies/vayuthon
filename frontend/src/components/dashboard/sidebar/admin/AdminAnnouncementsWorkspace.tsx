import { useState } from 'react';
import AdminAnnouncementsPanel, { type EventAnnouncementChannel } from './AdminAnnouncementsPanel';
import AdminTargetedBroadcasts from './AdminTargetedBroadcasts';

export default function AdminAnnouncementsWorkspace({ apiBase, token, refreshVersion }: { apiBase: string; token?: string | null; refreshVersion: number }) {
  const [delivery, setDelivery] = useState<'targeted' | EventAnnouncementChannel>('targeted');
  const showTargeted = Boolean(token) && delivery === 'targeted';
  const eventChannel = delivery === 'targeted' ? 'ticker' : delivery;

  return (
    <section className="dashboard-panel dashboard-workspace admin-announcements-workspace" aria-labelledby="announcement-composer-heading">
      <header className="admin-announcement-header">
        <h3 className="dashboard-panel-title" id="announcement-composer-heading">Compose announcement</h3>
        <label className="dashboard-field">Delivery
          <select className="dashboard-control" value={showTargeted ? 'targeted' : eventChannel}
            onChange={event => setDelivery(event.target.value as typeof delivery)}>
            <option value="targeted" disabled={!token}>Targeted dashboard or email</option>
            <option value="ticker">Website ticker</option>
            <option value="dashboard_banner">Dashboard banner</option>
            <option value="modal_alert">Event alert</option>
          </select>
        </label>
      </header>
      {token && (
        <div hidden={!showTargeted}>
          <AdminTargetedBroadcasts apiBase={apiBase} token={token} refreshVersion={refreshVersion} />
        </div>
      )}
      <div hidden={showTargeted}>
        <AdminAnnouncementsPanel apiBase={apiBase} token={token} refreshVersion={refreshVersion} channel={eventChannel} />
      </div>
    </section>
  );
}
