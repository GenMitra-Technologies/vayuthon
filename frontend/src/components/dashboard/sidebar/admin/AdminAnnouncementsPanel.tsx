import { announcementLink } from '../../../../utils/announcement-display';
import DashboardLoader from '../../DashboardLoader';
import React, { useState, useEffect } from 'react';

interface AnnouncementItem {
  id: string;
  message: string;
  type: string;
  severity: string;
  target_audience: string;
  action_url?: string | null;
  action_text?: string | null;
  is_active: boolean;
  created_at: string;
}

export type EventAnnouncementChannel = 'ticker' | 'modal_alert' | 'dashboard_banner';

interface AdminAnnouncementsPanelProps {
  channel: EventAnnouncementChannel;
  refreshVersion: number;
  apiBase: string;
  token?: string | null;
}

export default function AdminAnnouncementsPanel({ apiBase, token, channel, refreshVersion }: AdminAnnouncementsPanelProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'urgent' | 'success'>('info');
  const [targetAudience, setTargetAudience] = useState<'all' | 'captains' | 'judges' | 'public'>('all');
  const [actionUrl, setActionUrl] = useState('');
  const [actionText, setActionText] = useState('');
  const hasValidAudience = channel === 'ticker'
    ? targetAudience === 'all' || targetAudience === 'public'
    : channel !== 'dashboard_banner' || targetAudience !== 'public';

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAnnouncements(controller.signal);
    return () => controller.abort();
  }, [apiBase, authToken, refreshVersion]);

  const fetchAnnouncements = async (signal: AbortSignal) => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/announcements`, {
        headers: { Authorization: `Bearer ${authToken}` },
        signal,
      });
      if (!res.ok) throw new Error('Try refreshing announcements.');
      const data = await res.json();
      if (!signal.aborted) setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
    } catch {
      if (!signal.aborted) setMsg({ type: 'error', text: 'Failed to load announcements. Try refreshing.' });
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };

  const handleCreate = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!hasValidAudience) return;
    if (!message) {
      setMsg({ type: 'error', text: 'Message content is required.' });
      return;
    }
    const link = announcementLink(actionUrl);
    if (actionUrl.trim() && !link) {
      setMsg({ type: 'error', text: 'Enter a website path starting with / or an HTTP or HTTPS link.' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/announcements`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          message,
          type: channel,
          severity,
          target_audience: targetAudience,
          action_url: link || null,
          action_text: actionText || null,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setAnnouncements((prev) => [data.announcement, ...prev]);
        setMsg({ type: 'success', text: 'Announcement published successfully!' });
        setMessage('');
        setActionUrl('');
        setActionText('');
      } else {
        const err = await res.json();
        setMsg({ type: 'error', text: err.error || 'Failed to publish announcement.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (ann: AnnouncementItem) => {
    try {
      const nextActive = !ann.is_active;
      const res = await fetch(`${apiBase}/api/admin/announcements/${ann.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) throw new Error('Try again.');
      setAnnouncements(prev => prev.map(item => item.id === ann.id ? { ...item, is_active: nextActive } : item));
      setMsg({ type: 'success', text: nextActive ? 'Announcement shown.' : 'Announcement hidden.' });
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to toggle status: ' + e.message });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this broadcast?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/announcements/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error('Try again.');
      setAnnouncements(prev => prev.filter(item => item.id !== id));
      setMsg({ type: 'success', text: 'Announcement removed.' });
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to delete: ' + e.message });
    }
  };

  const activeTicker = announcements.find(a =>
    a.type === 'ticker' && a.is_active && (a.target_audience === 'all' || a.target_audience === 'public'),
  );

  return (
    <div className="dashboard-workspace">
      {msg && (
        <div className={msg.type === 'error' ? 'dashboard-alert' : 'payment-workspace-message is-success'}>
          <div className="admin-workspace-toolbar">
            <span role={msg.type === 'error' ? 'alert' : 'status'}>{msg.text}</span>
            <button type="button" className="btn-builder-white" onClick={() => setMsg(null)}>Dismiss</button>
          </div>
        </div>
      )}

      <form onSubmit={handleCreate}>
        <fieldset disabled={saving} className="dashboard-form-grid admin-broadcast-fields">
          <label className="dashboard-field">Severity
            <select className="dashboard-control" value={severity} onChange={event => setSeverity(event.target.value as typeof severity)}>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="urgent">Urgent</option>
              <option value="success">Success</option>
            </select>
          </label>
          <label className="dashboard-field">Audience
            <select className="dashboard-control" value={targetAudience} onChange={event => setTargetAudience(event.target.value as typeof targetAudience)}>
              <option value="all">Everyone</option>
              <option value="captains" disabled={channel === 'ticker'}>Squad captains only</option>
              <option value="judges" disabled={channel === 'ticker'}>Jury and judges only</option>
              <option value="public" disabled={channel === 'dashboard_banner'}>Public site visitors only</option>
            </select>
          </label>
          {!hasValidAudience && <p className="dashboard-alert dashboard-field-wide" role="status">Choose an audience available for this delivery channel.</p>}
          <label className="dashboard-field dashboard-field-wide">Message
            <textarea className="dashboard-control dashboard-textarea" value={message} onChange={event => setMessage(event.target.value)} required />
          </label>
          <label className="dashboard-field">Action link (optional)
            <input className="dashboard-control" value={actionUrl} onChange={event => setActionUrl(event.target.value)} />
          </label>
          <label className="dashboard-field">Action label (optional)
            <input className="dashboard-control" value={actionText} onChange={event => setActionText(event.target.value)} />
          </label>
          <div className="dashboard-card-actions admin-broadcast-footer">
            <button type="submit" className="btn-builder-orange" disabled={!hasValidAudience}>{saving ? 'Publishing…' : 'Publish announcement'}</button>
          </div>
        </fieldset>
      </form>

      <details className="admin-announcement-history">
        <summary>Recent event announcements and ticker preview</summary>
        <div className="dashboard-list-card">
          <div className="dashboard-list-card-copy">
            <strong>Live ticker preview</strong>
            <p>{activeTicker?.message || 'No active ticker message configured.'}</p>
          </div>
        </div>

        {loading ? <DashboardLoader>Loading announcements…</DashboardLoader>
          : announcements.length === 0 ? <p className="dashboard-empty">No announcements published yet.</p>
            : <div className="dashboard-workspace">
              {announcements.map(announcement => (
                <article className="dashboard-list-card" key={announcement.id}>
                  <div className="dashboard-list-card-copy">
                    <span>{announcement.severity} · {announcement.type.replace(/_/g, ' ')} · {announcement.target_audience}</span>
                    <p>{announcement.message}</p>
                    {announcementLink(announcement.action_url) && <p><a href={announcementLink(announcement.action_url)}>{announcement.action_text || 'Open link'}</a></p>}
                  </div>
                  <div className="dashboard-card-actions">
                    <button type="button" className="btn-builder-white" onClick={() => handleToggleActive(announcement)}>
                      {announcement.is_active ? 'Hide announcement' : 'Show announcement'}
                    </button>
                    <button type="button" className="dashboard-danger-button" onClick={() => handleDelete(announcement.id)}>Delete</button>
                  </div>
                </article>
              ))}
            </div>}
      </details>
    </div>
  );
}
