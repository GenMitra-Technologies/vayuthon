import React, { useState, useEffect } from 'react';
import type { TeamData, AuthUser, SquadComplaint } from '../types';

interface SquadComplaintsViewProps {
  user: AuthUser | null;
  team: TeamData | null;
  apiBase: string;
  token?: string | null;
}

const CATEGORY_MAP: Record<string, { label: string; icon: string; desc: string }> = {
  facility_power: { label: 'Facility & Power Desk', icon: '⚡', desc: 'Dead sockets, power breaker trips, table shortage, ventilation' },
  wifi_connectivity: { label: 'Wi-Fi & Connectivity', icon: '📶', desc: 'Captive portal, network drops, speed issues' },
  mentorship: { label: 'Mentorship & Tech Help', icon: '💡', desc: 'Unresponsive mentor, domain expert needed' },
  food_refreshments: { label: 'Food & Catering', icon: '🍱', desc: 'Meal token issues, water dispenser empty, dietary concerns' },
  coordinator_conduct: { label: 'Coordinator / Staff Conduct', icon: '🛡️', desc: 'Unprofessional behavior, unfair treatment, lack of support' },
  judging_schedule: { label: 'Judging & Evaluation', icon: '⏱️', desc: 'Missed evaluation slot, schedule clash, table skipped' },
  safety_conduct: { label: 'Safety & Code of Conduct', icon: '🚨', desc: 'Harassment, theft, unauthorized visitors, urgent safety risk' },
  other: { label: 'General Concern', icon: '💬', desc: 'Any other hackathon-related request or issue' },
};

const SEVERITY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  low: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
  medium: { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
  high: { bg: '#FFEDD5', text: '#C2410C', border: '#FED7AA' },
  critical: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
};

const STATUS_PILLS: Record<string, { label: string; bg: string; text: string }> = {
  open: { label: 'Open (Control Desk Review)', bg: '#FEF3C7', text: '#B45309' },
  assigned: { label: 'Assigned to Coordinator', bg: '#EEF2FF', text: '#4F46E5' },
  in_progress: { label: 'In Progress / Dispatched', bg: '#E0F2FE', text: '#0284C7' },
  resolved: { label: 'Resolved', bg: '#DCFCE7', text: '#15803D' },
  escalated: { label: 'Escalated to Chief Admin', bg: '#FEE2E2', text: '#DC2626' },
};

export default function SquadComplaintsView({ user, team, apiBase, token }: SquadComplaintsViewProps) {
  const [complaints, setComplaints] = useState<SquadComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form State
  const [category, setCategory] = useState('facility_power');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [zoneOrTable, setZoneOrTable] = useState(team?.tableNumber || '');

  const loadComplaints = async () => {
    try {
      setError('');
      const res = await fetch(`${apiBase}/api/squad/complaints`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to fetch complaints');
      setComplaints(data.complaints || []);
    } catch (err: any) {
      setError(err.message || 'Unable to load squad concerns.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      loadComplaints();
    }
  }, [apiBase, token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (title.trim().length < 3) {
      setError('Title must be at least 3 characters.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Description must be at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${apiBase}/api/squad/complaints`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          category,
          severity,
          title: title.trim(),
          description: description.trim(),
          zoneOrTable: zoneOrTable.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to submit concern');

      setSuccess('Your concern has been logged. Control desk and coordinators have been notified.');
      setTitle('');
      setDescription('');
      await loadComplaints();
    } catch (err: any) {
      setError(err.message || 'Failed to submit concern.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="dashboard-workspace" style={{ maxWidth: '980px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '28px' }}>
      
      {/* Top Banner */}
      <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
        <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: '11px', fontWeight: 800, color: 'var(--brand-orange, #FF5500)', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '6px' }}>
          // SQUAD HELPDESK & CONCERNS
        </div>
        <h1 style={{ fontFamily: 'var(--font-display, sans-serif)', fontSize: '24px', fontWeight: 900, color: '#0B0F19', margin: '0 0 8px' }}>
          Report an Issue or Concern
        </h1>
        <p style={{ fontSize: '14px', color: '#475569', lineHeight: 1.5, margin: 0 }}>
          Direct channel to event organizers and the main control desk. Report power trips, Wi-Fi drops, missing meals, or coordinator conduct. Our operations team monitors this live throughout the 24 hours.
        </p>
      </section>

      {error && (
        <div style={{ background: '#FEE2E2', border: '1.5px solid #F87171', color: '#B91C1C', padding: '12px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '13.5px' }}>
          ⚠️ {error}
        </div>
      )}

      {success && (
        <div style={{ background: '#ECFDF5', border: '1.5px solid #34D399', color: '#065F46', padding: '12px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '13.5px' }}>
          ✓ {success}
        </div>
      )}

      {/* Submission Form */}
      <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
        <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: '11px', fontWeight: 800, color: '#4F46E5', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '4px' }}>
          // NEW CONCERN
        </div>
        <h2 style={{ fontFamily: 'var(--font-display, sans-serif)', fontSize: '19px', fontWeight: 800, color: '#0B0F19', margin: '0 0 16px' }}>
          Log a Concern
        </h2>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Category Picker */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
              Issue Category <span style={{ color: '#DC2626' }}>*</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
              {Object.entries(CATEGORY_MAP).map(([key, info]) => {
                const active = category === key;
                return (
                  <button
                    type="button"
                    key={key}
                    onClick={() => setCategory(key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      border: active ? '2px solid #0B0F19' : '1px solid #CBD5E1',
                      background: active ? '#FFF7ED' : '#F8FAFC',
                      boxShadow: active ? '2px 2px 0 #0B0F19' : 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ fontSize: '18px' }}>{info.icon}</span>
                    <div>
                      <div style={{ fontSize: '12.5px', fontWeight: active ? 800 : 600, color: active ? '#C2410C' : '#1E293B' }}>
                        {info.label}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Severity & Table Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Urgency / Severity <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <select
                className="dashboard-control"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as any)}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontWeight: 600, fontSize: '13px' }}
              >
                <option value="low">Low (General inquiry / can wait)</option>
                <option value="medium">Medium (Standard priority / affecting squad pace)</option>
                <option value="high">High (Blocker / equipment failure)</option>
                <option value="critical">Critical (Safety hazard / urgent conduct escalation)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Table / Zone Location
              </label>
              <input
                type="text"
                className="dashboard-control"
                placeholder="e.g. Table 24, Zone B"
                value={zoneOrTable}
                onChange={(e) => setZoneOrTable(e.target.value)}
                maxLength={100}
                style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
              />
            </div>
          </div>

          {/* Title */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Summary / Title <span style={{ color: '#DC2626' }}>*</span>
            </label>
            <input
              type="text"
              className="dashboard-control"
              placeholder="e.g. Surge protector trips repeatedly under laptop load"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              minLength={3}
              maxLength={160}
              required
              style={{ width: '100%', padding: '10px 14px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontWeight: 600, fontSize: '13.5px' }}
            />
          </div>

          {/* Detailed Description */}
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              Detailed Description <span style={{ color: '#DC2626' }}>*</span>
            </label>
            <textarea
              className="dashboard-control dashboard-textarea"
              placeholder="Explain the exact issue, what was attempted, and who was contacted. If reporting coordinator or volunteer conduct, note the time, name or badge text if known."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              minLength={10}
              maxLength={2000}
              rows={4}
              required
              style={{ width: '100%', padding: '10px 14px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px', lineHeight: 1.5 }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
              <span>Min 10 characters</span>
              <span>{description.length} / 2000</span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="submit"
              disabled={submitting}
              className="btn-builder-orange"
              style={{ padding: '11px 24px', fontSize: '14px', fontWeight: 800, borderRadius: '8px', cursor: submitting ? 'not-allowed' : 'pointer' }}
            >
              {submitting ? 'Submitting Concern…' : 'Submit Concern to Control Desk →'}
            </button>
          </div>
        </form>
      </section>

      {/* Previous Concerns Tracking */}
      <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: '11px', fontWeight: 800, color: '#64748B', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              // LIVE STATUS
            </div>
            <h2 style={{ fontFamily: 'var(--font-display, sans-serif)', fontSize: '19px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
              Your Reported Concerns ({complaints.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={loadComplaints}
            className="btn-builder-white"
            style={{ padding: '6px 14px', fontSize: '12px', fontWeight: 700 }}
          >
            ↻ Refresh Status
          </button>
        </div>

        {loading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>Loading concerns…</div>
        ) : complaints.length === 0 ? (
          <div style={{ padding: '32px 20px', textAlign: 'center', background: '#F8FAFC', borderRadius: '8px', border: '1px dashed #CBD5E1' }}>
            <div style={{ fontSize: '28px', marginBottom: '8px' }}>✨</div>
            <div style={{ fontWeight: 700, color: '#334155', fontSize: '14px' }}>No active complaints or concerns logged</div>
            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>If you face any equipment, meal, or staff issues, use the form above to notify the organizers.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {complaints.map((item) => {
              const cat = CATEGORY_MAP[item.category] || { label: item.category, icon: '📌' };
              const sev = SEVERITY_COLORS[item.severity] || SEVERITY_COLORS.medium;
              const statusPill = STATUS_PILLS[item.status] || { label: item.status, bg: '#F1F5F9', text: '#334155' };

              return (
                <article
                  key={item.id}
                  style={{
                    border: '1.5px solid #0B0F19',
                    borderRadius: '10px',
                    padding: '18px 20px',
                    background: '#FFFFFF',
                    boxShadow: '3px 3px 0 #0B0F19',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  {/* Card Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '16px' }}>{cat.icon}</span>
                      <strong style={{ fontSize: '13px', color: '#0B0F19' }}>{cat.label}</strong>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: sev.bg,
                          color: sev.text,
                          border: `1px solid ${sev.border}`,
                          textTransform: 'uppercase',
                        }}
                      >
                        {item.severity}
                      </span>
                      {item.zone_or_table && (
                        <span style={{ fontSize: '12px', color: '#64748B' }}>
                          📍 {item.zone_or_table}
                        </span>
                      )}
                    </div>

                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 800,
                        padding: '3px 10px',
                        borderRadius: '9999px',
                        background: statusPill.bg,
                        color: statusPill.text,
                      }}
                    >
                      {statusPill.label}
                    </span>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>
                      {item.title}
                    </h3>
                    <p style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5, margin: 0 }}>
                      {item.description}
                    </p>
                  </div>

                  {/* Assigned Coordinator Notice */}
                  {item.assigned_coordinator && item.status !== 'resolved' && (
                    <div style={{ fontSize: '12px', color: '#4F46E5', background: '#EEF2FF', padding: '6px 12px', borderRadius: '6px', fontWeight: 600 }}>
                      👤 Assigned Coordinator: {item.assigned_coordinator.full_name} is addressing this concern.
                    </div>
                  )}

                  {/* Resolution Banner */}
                  {item.status === 'resolved' && item.resolution_note && (
                    <div style={{ background: '#F0FDF4', border: '1.5px solid #86EFAC', borderRadius: '8px', padding: '12px 14px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#166534', textTransform: 'uppercase', marginBottom: '4px' }}>
                        ✓ Resolution Note from Organizers
                      </div>
                      <p style={{ fontSize: '13px', color: '#14532D', margin: 0, lineHeight: 1.45 }}>
                        {item.resolution_note}
                      </p>
                      {item.resolved_at && (
                        <div style={{ fontSize: '10.5px', color: '#15803D', marginTop: '4px' }}>
                          Resolved at {new Date(item.resolved_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      )}
                    </div>
                  )}

                  <div style={{ fontSize: '11px', color: '#94A3B8', borderTop: '1px solid #F1F5F9', paddingTop: '8px' }}>
                    Logged on {new Date(item.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
