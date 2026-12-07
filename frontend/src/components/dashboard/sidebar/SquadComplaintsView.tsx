import DashboardLoader from '../DashboardLoader';
import React, { useState, useEffect, useRef } from 'react';
import type { TeamData, SquadComplaint } from '../types';

interface SquadComplaintsViewProps {
  team: TeamData | null;
  apiBase: string;
  token?: string | null;
}

const CATEGORY_MAP: Record<string, string> = {
  facility_power: 'Facility & Power Desk',
  wifi_connectivity: 'Wi-Fi & Connectivity',
  mentorship: 'Mentorship & Tech Help',
  food_refreshments: 'Food & Catering',
  coordinator_conduct: 'Coordinator / Staff Conduct',
  judging_schedule: 'Judging & Evaluation',
  safety_conduct: 'Safety & Code of Conduct',
  other: 'General Concern',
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

export default function SquadComplaintsView({ team, apiBase, token }: SquadComplaintsViewProps) {
  const [complaints, setComplaints] = useState<SquadComplaint[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [historyError, setHistoryError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const saving = useRef(false);
  const viewVersion = useRef(0);
  const activeRead = useRef<AbortController | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form State
  const [category, setCategory] = useState('facility_power');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [zoneOrTable, setZoneOrTable] = useState(team?.tableNumber || '');

  const loadComplaints = async () => {
    if (!token) {
      setHistoryError('Sign in again to load your squad’s concerns.');
      setLoading(false);
      return;
    }
    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;
    setLoading(true);
    setHistoryError('');
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${apiBase}/api/squad/complaints`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok || data?.success !== true || !Array.isArray(data.complaints)) {
        throw new Error(data?.error || 'Unable to load squad concerns.');
      }
      if (activeRead.current === controller) setComplaints(data.complaints);
    } catch {
      if (activeRead.current === controller) {
        setHistoryError('Unable to load squad concerns. Refresh status to try again.');
      }
    } finally {
      window.clearTimeout(timeout);
      if (activeRead.current === controller) {
        activeRead.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setComplaints([]);
    void loadComplaints();
    return () => {
      viewVersion.current++;
      activeRead.current?.abort();
      activeRead.current = null;
    };
  }, [apiBase, token, team?.id]);

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (saving.current) return;
    if (!token) { setError('Sign in again to submit a concern.'); return; }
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

    const submittedFrom = viewVersion.current;
    saving.current = true;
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

      if (viewVersion.current !== submittedFrom) return;
      setSuccess('Your concern has been logged for the event control desk.');
      setTitle('');
      setDescription('');
      void loadComplaints();
    } catch (err: any) {
      if (viewVersion.current === submittedFrom) setError(err.message || 'Failed to submit concern.');
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="squad-concerns">
      <section className="dash-card" aria-labelledby="squad-concerns-title">
        <h1 id="squad-concerns-title" className="dash-panel-title">Report an Issue or Concern</h1>
        <p className="dash-subtitle">
          Send facility, connectivity, meal, or staff concerns to the event control desk.
        </p>

        <form className="squad-concerns-form" onSubmit={handleSubmit}>
          {error && <div className="dash-alert-error" role="alert">{error}</div>}
          {success && <div className="dash-alert-success" role="status">{success}</div>}

          <div className="squad-concerns-fields">
            <label className="form-label">
              Issue category
              <select className="form-input" disabled={submitting} value={category} onChange={(e) => setCategory(e.target.value)}>
                {Object.entries(CATEGORY_MAP).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Urgency
              <select className="form-input" disabled={submitting} value={severity} onChange={(e) => setSeverity(e.target.value as typeof severity)}>
                <option value="low">Low — Can wait</option>
                <option value="medium">Medium — Slowing down the squad</option>
                <option value="high">High — Blocking the squad</option>
                <option value="critical">Critical — Urgent safety or conduct issue</option>
              </select>
            </label>
          </div>

          <div className="squad-concerns-fields">
            <label className="form-label">
              Summary
              <input
                className="form-input"
                placeholder="e.g. Power strip keeps tripping"
                disabled={submitting}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                minLength={3}
                maxLength={160}
                required
              />
            </label>
            <label className="form-label">
              Table or zone (optional)
              <input
                className="form-input"
                placeholder="e.g. Table 24, Zone B"
                disabled={submitting}
                value={zoneOrTable}
                onChange={(e) => setZoneOrTable(e.target.value)}
                maxLength={100}
              />
            </label>
          </div>

          <label className="form-label">
            Description
            <textarea
              className="form-input"
              placeholder="Describe what happened, what you tried, and who you contacted."
              disabled={submitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              minLength={10}
              maxLength={2000}
              rows={4}
              aria-describedby="squad-concern-description-limit"
              required
            />
          </label>
          <div className="squad-concerns-description-meta" id="squad-concern-description-limit">
            <span>At least 10 characters</span>
            <span>{description.length} / 2000</span>
          </div>

          <button type="submit" disabled={submitting} className="btn-builder-orange">
            {submitting ? 'Submitting…' : 'Submit concern'}
          </button>
        </form>
      </section>

      <section className="dash-card" aria-labelledby="squad-concerns-history">
        <div className="squad-concerns-history-head">
          <h2 id="squad-concerns-history" className="dash-panel-title">
            Your Reported Concerns{!historyError && !loading && ` (${complaints.length})`}
          </h2>
          <button type="button" onClick={loadComplaints} className="btn-builder-white" disabled={loading}>
            Refresh status
          </button>
        </div>

        {historyError ? (
          <p className="dash-alert-error" role="alert">{historyError}</p>
        ) : loading ? (
          <DashboardLoader>Loading concerns…</DashboardLoader>
        ) : complaints.length === 0 ? (
          <p className="dash-subtitle">You haven’t reported any concerns yet.</p>
        ) : (
          <div className="squad-concerns-history">
            {complaints.map((item) => {
              const categoryLabel = CATEGORY_MAP[item.category] || item.category;
              const severityStyle = SEVERITY_COLORS[item.severity] || SEVERITY_COLORS.medium;
              const status = STATUS_PILLS[item.status] || { label: item.status, bg: '#F1F5F9', text: '#334155' };

              return (
                <article key={item.id} className="squad-concerns-report">
                  <div className="squad-concerns-report-head">
                    <h3>{item.title}</h3>
                    <span className="squad-concerns-badge" style={{ background: status.bg, color: status.text }}>
                      {status.label}
                    </span>
                  </div>
                  <div className="squad-concerns-report-meta">
                    <span>{categoryLabel}</span>
                    <span
                      className="squad-concerns-badge"
                      style={{ background: severityStyle.bg, color: severityStyle.text, borderColor: severityStyle.border }}
                    >
                      {item.severity}
                    </span>
                    {item.zone_or_table && <span>{item.zone_or_table}</span>}
                  </div>
                  <p className="squad-concerns-report-text">{item.description}</p>
                  {item.assigned_coordinator && item.status !== 'resolved' && (
                    <p className="dash-subtitle">Assigned coordinator: {item.assigned_coordinator.full_name}</p>
                  )}
                  {item.status === 'resolved' && item.resolution_note && (
                    <div className="dash-alert-success squad-concerns-resolution">
                      <strong>Resolution note</strong>
                      <p className="squad-concerns-report-text">{item.resolution_note}</p>
                      {item.resolved_at && (
                        <time dateTime={item.resolved_at}>
                          Resolved at {new Date(item.resolved_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </time>
                      )}
                    </div>
                  )}
                  <time className="dash-subtitle" dateTime={item.created_at}>
                    Logged on {new Date(item.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                  </time>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
