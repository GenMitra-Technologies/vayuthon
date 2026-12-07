import DashboardLoader from '../DashboardLoader';
import React, { useState, useEffect, useRef } from 'react';
import type { TeamData, AuthUser } from '../types';

interface ParticipantHelpDeskViewProps {
  apiBase: string;
  team: TeamData | null;
  user: AuthUser | null;
}

export default function ParticipantHelpDeskView({ apiBase, team }: ParticipantHelpDeskViewProps) {
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const ticketRead = useRef<AbortController | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [domain, setDomain] = useState('hardware');
  const [urgency, setUrgency] = useState('medium');
  const [tableNumber, setTableNumber] = useState(
    (team as any)?.tableNumber || (team as any)?.table_number || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const dispatching = useRef(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadTickets = async (replaceInFlight = false) => {
    if (ticketRead.current && !replaceInFlight) return;
    const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
    if (!token) {
      setLoadError('Sign in again to load your team’s help requests.');
      setLoading(false);
      return;
    }
    ticketRead.current?.abort();
    const controller = new AbortController();
    ticketRead.current = controller;
    setLoading(true);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${apiBase}/api/squad/tickets`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.tickets)) throw new Error('Help requests unavailable.');
      if (ticketRead.current === controller) {
        setTickets(data.tickets);
        setLoaded(true);
        setLoadError('');
      }
    } catch {
      if (ticketRead.current === controller) setLoadError('Could not load help requests. Refresh the list to try again.');
    } finally {
      window.clearTimeout(timeout);
      if (ticketRead.current === controller) {
        ticketRead.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setTickets([]);
    setLoaded(false);
    setLoadError('');
    void loadTickets();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void loadTickets();
    }, 10000);
    return () => { clearInterval(interval); ticketRead.current?.abort(); ticketRead.current = null; };
  }, [apiBase, team?.id]);

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (dispatching.current) return;
    const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
    if (!token) { setMsg({ type: 'error', text: 'Sign in again to send a mentor request.' }); return; }
    dispatching.current = true;
    setSubmitting(true);
    setMsg(null);

    try {
      const res = await fetch(`${apiBase}/api/squad/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title,
          description,
          domain,
          urgency,
          tableNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to dispatch ticket');
      setMsg({ type: 'success', text: 'Your request has been added to the mentor queue.' });
      setTitle('');
      setDescription('');
      setShowModal(false);
      void loadTickets(true);
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Error dispatching ticket' });
    } finally {
      dispatching.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Top Banner */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <span style={{ fontSize: '24px' }}>🆘</span>
            <h2 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19' }}>
              Ask a Mentor for Help
            </h2>
          </div>
          <p style={{ margin: 0, color: '#64748B', fontSize: '13.5px', maxWidth: '620px', lineHeight: 1.5 }}>
            Stuck on a tricky bug, circuit wiring, or need advice on your pitch? Send a request and a mentor will come directly to your table.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="btn-builder"
          style={{
            padding: '12px 22px',
            background: '#FF5500',
            color: '#FFFFFF',
            fontWeight: 800,
            fontSize: '14px',
            borderRadius: '10px',
            border: 'none',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(255, 85, 0, 0.25)',
          }}
        >
          + Request a Mentor
        </button>
      </div>

      {msg && (
        <div role={msg.type === 'error' ? 'alert' : 'status'} style={{
          padding: '14px 18px',
          borderRadius: '10px',
          background: msg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1px solid ${msg.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
          color: msg.type === 'success' ? '#065F46' : '#991B1B',
          fontSize: '13.5px',
          fontWeight: 600,
        }}>
          {msg.text}
        </div>
      )}

      {/* Dispatch Ticket Modal */}
      {showModal && (
        <div style={{
          background: '#FFFFFF',
          border: '2px solid #FF5500',
          borderRadius: '16px',
          padding: '24px',
          boxShadow: '4px 4px 0 #0B0F19',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#0B0F19' }}>
              Ask a Mentor to Visit Your Table
            </h3>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowModal(false)}
              style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748B' }}
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  What do you need help with?
                </label>
                <select
                  disabled={submitting}
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                >
                  <option value="hardware">Hardware & Circuits</option>
                  <option value="robotics">Robotics & Drones</option>
                  <option value="software">Web & Mobile Apps</option>
                  <option value="ai">AI & Machine Learning</option>
                  <option value="cloud">Cloud & Database</option>
                  <option value="design">Design & Presentation</option>
                  <option value="other">General / Other</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  How urgent is this?
                </label>
                <select
                  disabled={submitting}
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                >
                  <option value="low">Low — Just want some advice</option>
                  <option value="medium">Medium — Running into an issue</option>
                  <option value="high">High — Stuck and cannot proceed</option>
                  <option value="critical">🚨 Critical — Hardware broken / blocked</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Your Table / Location #
                </label>
                <input
                  maxLength={50}
                  type="text"
                  required
                  placeholder="e.g. Table 12 or Lab 2"
                  disabled={submitting}
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Short Summary of the Issue
              </label>
              <input
                maxLength={150} minLength={3}
                type="text"
                required
                placeholder="e.g. Sensor not communicating with ESP32 board"
                disabled={submitting}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                Details & What You Have Tried
              </label>
              <textarea
                maxLength={1000} minLength={10}
                required
                rows={3}
                placeholder="Share any error messages or steps you have already tried so the mentor can help you faster."
                disabled={submitting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', fontFamily: 'inherit' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '6px' }}>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowModal(false)}
                style={{ padding: '10px 18px', background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 700 }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-builder"
                style={{
                  padding: '10px 22px',
                  background: '#FF5500',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  fontSize: '13.5px',
                  fontWeight: 800,
                }}
              >
                {submitting ? 'Sending…' : 'Send Request →'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ticket History / Active Queue */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #E2E8F0',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, color: '#0B0F19' }}>
            Your Team's Help Requests{loaded && !loadError ? ` (${tickets.length})` : ''}
          </h3>
          <button
            type="button"
            onClick={() => void loadTickets(true)}
            disabled={loading}
            style={{
              background: 'transparent',
              border: '1px solid #CBD5E1',
              borderRadius: '6px',
              padding: '6px 12px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              color: '#475569',
            }}
          >
            {loadError ? 'Retry help requests' : '↻ Refresh List'}
          </button>
        </div>

        {loadError && <p role="alert">{loadError}{loaded && tickets.length > 0 ? ' Showing the last loaded requests.' : ''}</p>}
        {loading && !loaded ? <DashboardLoader>Loading help requests…</DashboardLoader> : loaded && !loadError && tickets.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748B' }}>
            <div style={{ fontSize: '32px', marginBottom: '8px' }}>🎉</div>
            <p style={{ margin: 0, fontWeight: 700, color: '#1E293B', fontSize: '15px' }}>No open help requests</p>
            <p style={{ margin: '6px 0 0', fontSize: '13px' }}>If your team gets stuck at any point, click "+ Request a Mentor" above.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {tickets.map((t) => (
              <div
                key={t.id}
                style={{
                  background: t.status === 'open' ? '#FFFBEB' : t.status === 'claimed' ? '#EFF6FF' : '#F8FAFC',
                  border: `1px solid ${t.status === 'open' ? '#FCD34D' : t.status === 'claimed' ? '#93C5FD' : '#E2E8F0'}`,
                  borderRadius: '12px',
                  padding: '18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '14px',
                }}
              >
                <div style={{ flex: '1 1 300px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      background: t.urgency === 'critical' ? '#EF4444' : t.urgency === 'high' ? '#F97316' : '#64748B',
                      color: '#FFFFFF',
                    }}>
                      {t.urgency.toUpperCase()}
                    </span>
                    <span style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      background: '#E2E8F0',
                      color: '#334155',
                    }}>
                      {t.domain.toUpperCase()}
                    </span>
                    <span style={{ fontSize: '12px', color: '#64748B', fontWeight: 600 }}>
                      Table: <strong>{t.table_number || 'N/A'}</strong>
                    </span>
                  </div>

                  <h4 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 800, color: '#0B0F19' }}>
                    {t.title}
                  </h4>
                  <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
                    {t.description}
                  </p>

                  {t.resolution_notes && (
                    <div style={{ marginTop: '10px', padding: '10px 12px', background: '#FFFFFF', borderRadius: '8px', border: '1px solid #BBF7D0', fontSize: '12.5px', color: '#166534' }}>
                      <strong>Mentor Note:</strong> {t.resolution_notes}
                    </div>
                  )}
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span style={{
                    display: 'inline-block',
                    padding: '4px 12px',
                    borderRadius: '20px',
                    fontSize: '11.5px',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    background: t.status === 'open' ? '#FEF3C7' : t.status === 'claimed' ? '#DBEAFE' : '#DCFCE7',
                    color: t.status === 'open' ? '#92400E' : t.status === 'claimed' ? '#1E40AF' : '#166534',
                    border: `1px solid ${t.status === 'open' ? '#FDE68A' : t.status === 'claimed' ? '#BFDBFE' : '#BBF7D0'}`,
                  }}>
                    {t.status === 'open' ? '⏳ Finding Mentor' : t.status === 'claimed' ? '🚀 Mentor on the way' : '✓ Resolved'}
                  </span>
                  <div style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>
                    {new Date(t.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
