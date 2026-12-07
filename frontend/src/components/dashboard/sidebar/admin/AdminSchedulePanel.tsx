import DashboardLoader from '../../DashboardLoader';
import React, { useState, useEffect, useRef } from 'react';

interface ScheduleItem {
  id: string;
  day_number: number;
  day_label: string;
  time_slot: string;
  title: string;
  description: string;
  badge_text: string;
  badge_color: string;
  display_order: number;
  is_active: boolean;
}

function isScheduleItem(value: unknown): value is ScheduleItem {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && !!row.id && typeof row.title === 'string' &&
    typeof row.time_slot === 'string' && typeof row.day_number === 'number' &&
    typeof row.is_active === 'boolean' &&
    ['day_label', 'description', 'badge_text', 'badge_color'].every(key => row[key] == null || typeof row[key] === 'string');
}

interface AdminSchedulePanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminSchedulePanel({ apiBase, token }: AdminSchedulePanelProps) {
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const [dayFilter, setDayFilter] = useState<'all' | '1' | '2'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [dayNumber, setDayNumber] = useState(1);
  const [dayLabel, setDayLabel] = useState('DAY 01 // 19 DEC // CHECK-IN & KICKOFF');
  const [timeSlot, setTimeSlot] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [badgeText, setBadgeText] = useState('MILESTONE');
  const [badgeColor, setBadgeColor] = useState('indigo');
  const [displayOrder] = useState(10);

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  const fetchSchedule = async () => {
    if (read.current || write.current) return;
    const request = new AbortController();
    read.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(`${apiBase}/api/admin/schedule`, {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store', signal: request.signal,
      });
      const data = await res.json();
      if (!res.ok || data?.success !== true || !Array.isArray(data.schedule) ||
        !data.schedule.every(isScheduleItem)) throw new Error('Schedule unavailable');
      if (read.current !== request) return;
      setItems(data.schedule);
      setHasSnapshot(true);
    } catch {
      if (read.current === request) setLoadError(true);
    } finally {
      clearTimeout(timeout);
      if (read.current === request) {
        read.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setItems([]);
    setHasSnapshot(false);
    setSaving(false);
    void fetchSchedule();
    return () => {
      read.current?.abort();
      read.current = null;
      write.current?.abort();
      write.current = null;
    };
  }, [apiBase, authToken]);

  const writesDisabled = loading || saving || loadError || !hasSnapshot;
  const performWrite = async (
    path: string, method: 'POST' | 'PUT' | 'DELETE', message: string,
    confirmResult: (result: any) => void, body?: Record<string, unknown>,
  ) => {
    if (writesDisabled || write.current || read.current) return;
    const request = new AbortController();
    write.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    let refresh = false;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/schedule${path}`, {
        method, signal: request.signal,
        headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (write.current !== request) return;
      if (!res.ok || data?.success !== true) throw new Error('Unconfirmed update');
      confirmResult(data);
      setMsg({ type: 'success', text: message });
    } catch {
      if (write.current === request) {
        setMsg({ type: 'error', text: 'Couldn’t confirm the milestone change. Check the refreshed schedule before trying again.' });
        refresh = true;
      }
    } finally {
      clearTimeout(timeout);
      if (write.current === request) {
        write.current = null;
        setSaving(false);
        if (refresh) void fetchSchedule();
      }
    }
  };

  const handleCreate = (e: React.SubmitEvent) => {
    e.preventDefault();
    if (writesDisabled) return;
    if (!title.trim() || !timeSlot.trim()) {
      setMsg({ type: 'error', text: 'Title and Time Slot are required.' });
      return;
    }
    void performWrite('', 'POST', 'New schedule milestone created!', data => {
      if (!isScheduleItem(data.item)) throw new Error('Unconfirmed milestone');
      setItems(prev => [...prev, data.item]);
      setShowAddForm(false);
      setTitle('');
      setTimeSlot('');
      setDescription('');
    }, {
      day_number: Number(dayNumber), day_label: dayLabel, time_slot: timeSlot, title,
      description, badge_text: badgeText, badge_color: badgeColor, display_order: Number(displayOrder),
    });
  };

  const handleToggleActive = (item: ScheduleItem) => {
    const isActive = !item.is_active;
    void performWrite(`/${encodeURIComponent(item.id)}`, 'PUT', 'Milestone visibility updated.', data => {
      if (!isScheduleItem(data.item) || data.item.id !== item.id || data.item.is_active !== isActive) {
        throw new Error('Unconfirmed visibility change');
      }
      setItems(prev => prev.map(entry => entry.id === item.id ? data.item : entry));
    }, { is_active: isActive });
  };

  const handleDelete = (id: string) => {
    if (writesDisabled || write.current || !confirm('Are you sure you want to remove this milestone?')) return;
    void performWrite(`/${encodeURIComponent(id)}`, 'DELETE', 'Milestone deleted successfully.', () => {
      setItems(prev => prev.filter(entry => entry.id !== id));
    });
  };

  const badgeColorMap: Record<string, { bg: string; text: string; border: string }> = {
    indigo: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    orange: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    emerald: { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' },
    slate: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
  };

  const filteredItems = items.filter((item) => {
    if (dayFilter === '1') return item.day_number === 1;
    if (dayFilter === '2') return item.day_number === 2;
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {msg && (
        <div role={msg.type === 'error' ? 'alert' : 'status'} style={{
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

      {/* Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '6px' }}>
          {(['all', '1', '2'] as const).map((df) => (
            <button
              key={df}
              type="button"
              onClick={() => setDayFilter(df)}
              style={{
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '11px',
                fontWeight: 700,
                border: dayFilter === df ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: dayFilter === df ? '#0B0F19' : '#FFFFFF',
                color: dayFilter === df ? '#FFFFFF' : '#475569',
                cursor: 'pointer',
              }}
            >
              {df === 'all' ? 'All Days' : `Day 0${df}`}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={writesDisabled}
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
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <span>{showAddForm ? '✕ Close Form' : '➕ Add Milestone'}</span>
        </button>
      </div>

      {/* Add Milestone Form */}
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
            New Event Milestone
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Day Number</label>
              <select
                value={dayNumber}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  setDayNumber(num);
                  setDayLabel(num === 1 ? 'DAY 01 // 19 DEC // CHECK-IN & KICKOFF' : 'DAY 02 // 20 DEC // FINAL REVIEW & AWARDS');
                }}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value={1}>Day 01 (19 Dec)</option>
                <option value={2}>Day 02 (20 Dec)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Time Slot (e.g. 08:30 AM - 10:00 AM)</label>
              <input
                type="text"
                placeholder="10:00 AM - 11:30 AM"
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Badge Text</label>
              <input
                type="text"
                placeholder="CHECK-IN & KICKOFF"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Badge Color</label>
              <select
                value={badgeColor}
                onChange={(e) => setBadgeColor(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="indigo">Indigo (Standard / Tech)</option>
                <option value="orange">Orange (Commence / Alert)</option>
                <option value="emerald">Emerald (Meal / Awards)</option>
                <option value="slate">Slate (Freeze / Logistics)</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Milestone Title</label>
            <input
              type="text"
              placeholder="e.g. Mentor Architecture Checkpoint 01"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              required
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Detailed Description</label>
            <textarea
              placeholder="Provide instructions or brief for participants..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
            />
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
              disabled={writesDisabled}
              style={{ padding: '6px 16px', borderRadius: '6px', border: '1px solid #0B0F19', background: '#0B0F19', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer' }}
            >
              {saving ? 'Creating...' : 'Publish Milestone'}
            </button>
          </div>
        </form>
      )}

      {/* Milestones List */}
      {loading ? (
        <DashboardLoader>Loading schedule…</DashboardLoader>
      ) : loadError ? (
        <div role="alert">
          <p>Couldn’t load the event schedule.</p>
          <button type="button" className="btn-builder-white" onClick={() => void fetchSchedule()}>Retry schedule</button>
        </div>
      ) : !hasSnapshot ? null : filteredItems.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>No milestones found for selected day filter.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filteredItems.map((item) => {
            const bStyle = badgeColorMap[item.badge_color] || badgeColorMap.indigo;
            return (
              <div
                key={item.id}
                style={{
                  background: item.is_active ? '#FFFFFF' : '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  padding: '14px',
                  boxShadow: item.is_active ? '2px 2px 0 #0B0F19' : 'none',
                  opacity: item.is_active ? 1 : 0.65,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '14px',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: '1 1 300px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span style={{
                      background: bStyle.bg,
                      color: bStyle.text,
                      border: `1px solid ${bStyle.border}`,
                      fontSize: '9.5px',
                      fontFamily: "'JetBrains Mono', monospace",
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      textTransform: 'uppercase',
                    }}>
                      {item.badge_text}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B', fontWeight: 700 }}>
                      Day {item.day_number} · {item.time_slot}
                    </span>
                  </div>

                  <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19', marginBottom: '4px' }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                    {item.description}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    disabled={writesDisabled}
                    onClick={() => handleToggleActive(item)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '10.5px',
                      fontWeight: 700,
                      borderRadius: '4px',
                      border: '1px solid #CBD5E1',
                      background: item.is_active ? '#ECFDF5' : '#FEF2F2',
                      color: item.is_active ? '#065F46' : '#991B1B',
                      cursor: 'pointer',
                    }}
                  >
                    {item.is_active ? 'Active' : 'Hidden'}
                  </button>

                  <button
                    type="button"
                    disabled={writesDisabled}
                    onClick={() => handleDelete(item.id)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '10.5px',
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
