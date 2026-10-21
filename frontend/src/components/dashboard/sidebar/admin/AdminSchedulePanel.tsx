import React, { useState, useEffect } from 'react';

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

interface AdminSchedulePanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminSchedulePanel({ apiBase, token }: AdminSchedulePanelProps) {
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dayFilter, setDayFilter] = useState<'all' | '1' | '2'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [dayNumber, setDayNumber] = useState(1);
  const [dayLabel, setDayLabel] = useState('DAY 01 // SATURDAY MORNING TO NIGHT');
  const [timeSlot, setTimeSlot] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [badgeText, setBadgeText] = useState('MILESTONE');
  const [badgeColor, setBadgeColor] = useState('indigo');
  const [displayOrder, setDisplayOrder] = useState(10);

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchSchedule();
  }, []);

  const fetchSchedule = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/schedule`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setItems(data.schedule || []);
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to load schedule: ' + e.message });
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !timeSlot) {
      setMsg({ type: 'error', text: 'Title and Time Slot are required.' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/schedule`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          day_number: Number(dayNumber),
          day_label: dayLabel,
          time_slot: timeSlot,
          title,
          description,
          badge_text: badgeText,
          badge_color: badgeColor,
          display_order: Number(displayOrder),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setItems((prev) => [...prev, data.item]);
        setMsg({ type: 'success', text: 'Draft schedule milestone created. Review it before publishing.' });
        setShowAddForm(false);
        setTitle('');
        setTimeSlot('');
        setDescription('');
      } else {
        const err = await res.json();
        setMsg({ type: 'error', text: err.error || 'Failed to create item.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: ScheduleItem) => {
    try {
      const nextActive = !item.is_active;
      const res = await fetch(`${apiBase}/api/admin/schedule/${item.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, is_active: nextActive } : i)));
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to toggle status: ' + e.message });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to remove this milestone?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/schedule/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setItems((prev) => prev.filter((i) => i.id !== id));
        setMsg({ type: 'success', text: 'Milestone deleted successfully.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to delete: ' + e.message });
    }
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
          <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", color: '#0B0F19' }}>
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
                  setDayLabel(num === 1 ? 'DAY 01 // SATURDAY MORNING TO NIGHT' : 'DAY 02 // SUNDAY MORNING TO VALEDICTORY');
                }}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value={1}>Day 01 (Saturday)</option>
                <option value={2}>Day 02 (Sunday)</option>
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
              disabled={saving}
              style={{ padding: '6px 16px', borderRadius: '6px', border: '1px solid #0B0F19', background: '#0B0F19', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 800, cursor: 'pointer' }}
            >
              {saving ? 'Creating...' : 'Save Draft Milestone'}
            </button>
          </div>
        </form>
      )}

      {/* Milestones List */}
      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>Loading schedule...</div>
      ) : filteredItems.length === 0 ? (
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
                      fontFamily: "'Fira Code', monospace",
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      textTransform: 'uppercase',
                    }}>
                      {item.badge_text}
                    </span>
                    <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#64748B', fontWeight: 700 }}>
                      Day {item.day_number} · {item.time_slot}
                    </span>
                  </div>

                  <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", color: '#0B0F19', marginBottom: '4px' }}>
                    {item.title}
                  </div>
                  <div style={{ fontSize: '12px', color: '#475569', lineHeight: 1.5 }}>
                    {item.description}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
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
