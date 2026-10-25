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

interface AdminAnnouncementsPanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminAnnouncementsPanel({ apiBase, token }: AdminAnnouncementsPanelProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'ticker' | 'modal_alert' | 'dashboard_banner'>('ticker');
  const [severity, setSeverity] = useState<'info' | 'warning' | 'urgent' | 'success'>('info');
  const [targetAudience, setTargetAudience] = useState<'all' | 'captains' | 'judges' | 'public'>('all');
  const [actionUrl, setActionUrl] = useState('');
  const [actionText, setActionText] = useState('');

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchAnnouncements();
  }, []);

  const fetchAnnouncements = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/announcements`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAnnouncements(data.announcements || []);
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to load announcements: ' + e.message });
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message) {
      setMsg({ type: 'error', text: 'Message content is required.' });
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
          type,
          severity,
          target_audience: targetAudience,
          action_url: actionUrl || null,
          action_text: actionText || null,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setAnnouncements((prev) => [data.announcement, ...prev]);
        setMsg({ type: 'success', text: 'Announcement published successfully!' });
        setShowAddForm(false);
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
      if (res.ok) {
        setAnnouncements((prev) => prev.map((item) => (item.id === ann.id ? { ...item, is_active: nextActive } : item)));
      }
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
      if (res.ok) {
        setAnnouncements((prev) => prev.filter((item) => item.id !== id));
        setMsg({ type: 'success', text: 'Announcement removed.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to delete: ' + e.message });
    }
  };

  const activeTicker = announcements.find((a) => a.type === 'ticker' && a.is_active);

  const severityColors: Record<string, { bg: string; text: string; border: string }> = {
    info: { bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' },
    warning: { bg: '#FFF7ED', text: '#EA580C', border: '#FED7AA' },
    urgent: { bg: '#FEF2F2', text: '#DC2626', border: '#FECACA' },
    success: { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {msg && (
        <div style={{
          padding: '10px 14px',
          borderRadius: '8px',
          fontSize: '12px',
          fontWeight: 600,
          background: msg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          color: msg.type === 'success' ? '#065F46' : '#991B1B',
          border: `1px solid ${msg.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
          display: 'flex',
          justifyContent: 'space-between',
        }}>
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 800 }}>✕</button>
        </div>
      )}

      {/* Live Ticker Marquee Preview */}
      <div style={{
        background: '#0B0F19',
        border: '1.5px solid #0B0F19',
        borderRadius: '10px',
        padding: '12px 16px',
        color: '#FFFFFF',
        boxShadow: '3px 3px 0 #FF5500',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10B981', display: 'inline-block' }}></span>
          <span style={{ fontSize: '10.5px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 800, color: '#FF5500' }}>
            LIVE TOP STRIP TICKER PREVIEW
          </span>
        </div>
        <div style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '11px',
          color: '#F1F5F9',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          background: 'rgba(255, 255, 255, 0.05)',
          padding: '8px 12px',
          borderRadius: '6px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}>
          {activeTicker ? activeTicker.message : 'No active ticker message configured.'}
        </div>
      </div>

      {/* Action Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: '12px', color: '#64748B' }}>
          Broadcast instant notices to the website ticker, modal popups, or participant dashboards.
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm(!showAddForm)}
          style={{
            padding: '7px 14px',
            background: showAddForm ? '#64748B' : '#0B0F19',
            color: '#FFFFFF',
            borderRadius: '6px',
            border: '1px solid #0B0F19',
            fontSize: '11.5px',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          {showAddForm ? '✕ Close Form' : '➕ Create Broadcast'}
        </button>
      </div>

      {/* Add Announcement Form */}
      {showAddForm && (
        <form onSubmit={handleCreate} style={{
          background: '#F8FAFC',
          border: '1.5px dashed #94A3B8',
          borderRadius: '12px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}>
          <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
            New Broadcast Notice
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Channel / Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="ticker">Top Marquee Ticker</option>
                <option value="dashboard_banner">Dashboard Banner</option>
                <option value="modal_alert">Modal Popup Alert</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Severity Level</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as any)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="info">Info (Blue)</option>
                <option value="warning">Warning (Orange)</option>
                <option value="urgent">Urgent / Alert (Red)</option>
                <option value="success">Success (Green)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Target Audience</label>
              <select
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as any)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="all">Everyone (Public & All Users)</option>
                <option value="captains">Squad Captains Only</option>
                <option value="judges">Jury & Judges Only</option>
                <option value="public">Public Site Visitors Only</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Announcement Message</label>
            <textarea
              placeholder="Type announcement message or ticker text..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={2}
              style={{ width: '100%', padding: '8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Action Link URL (optional)</label>
              <input
                type="text"
                placeholder="/dashboard?action=register"
                value={actionUrl}
                onChange={(e) => setActionUrl(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Action Button Label (optional)</label>
              <input
                type="text"
                placeholder="e.g. Register Now"
                value={actionText}
                onChange={(e) => setActionText(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              style={{ padding: '6px 14px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: '11.5px', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{ padding: '6px 16px', borderRadius: '6px', border: '1px solid #0B0F19', background: '#0B0F19', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer' }}
            >
              {saving ? 'Publishing...' : 'Publish Broadcast'}
            </button>
          </div>
        </form>
      )}

      {/* Announcements List */}
      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>Loading broadcasts...</div>
      ) : announcements.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>No broadcast notices published yet.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {announcements.map((ann) => {
            const sc = severityColors[ann.severity] || severityColors.info;
            return (
              <div
                key={ann.id}
                style={{
                  background: ann.is_active ? '#FFFFFF' : '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  padding: '14px',
                  boxShadow: ann.is_active ? '2px 2px 0 #0B0F19' : 'none',
                  opacity: ann.is_active ? 1 : 0.65,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: '1 1 300px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
                    <span style={{
                      fontSize: '9px',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: sc.bg,
                      color: sc.text,
                      border: `1px solid ${sc.border}`,
                    }}>
                      {ann.severity}
                    </span>
                    <span style={{ fontSize: '10px', color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                      Channel: {ann.type} · Target: {ann.target_audience}
                    </span>
                  </div>

                  <div style={{ fontSize: '12.5px', color: '#0B0F19', fontWeight: 600, lineHeight: 1.45 }}>
                    {ann.message}
                  </div>

                  {ann.action_url && (
                    <div style={{ marginTop: '6px' }}>
                      <a
                        href={ann.action_url}
                        style={{ fontSize: '11px', color: '#4F46E5', fontWeight: 700, textDecoration: 'none' }}
                      >
                        {ann.action_text || 'View Action'} ↗
                      </a>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(ann)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '10px',
                      fontWeight: 700,
                      borderRadius: '4px',
                      border: '1px solid #CBD5E1',
                      background: ann.is_active ? '#ECFDF5' : '#FEF2F2',
                      color: ann.is_active ? '#065F46' : '#991B1B',
                      cursor: 'pointer',
                    }}
                  >
                    {ann.is_active ? 'Active' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ann.id)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid #FECACA',
                      background: '#FFF5F5',
                      color: '#DC2626',
                      cursor: 'pointer',
                      fontWeight: 700,
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
