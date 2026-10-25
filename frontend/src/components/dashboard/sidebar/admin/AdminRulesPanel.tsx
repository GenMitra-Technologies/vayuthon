import React, { useState, useEffect } from 'react';

interface RuleItem {
  id: string;
  section_number: string;
  section_title: string;
  category: string;
  accent_color: string;
  bullet_points: string[];
  display_order: number;
  is_active: boolean;
}

interface AdminRulesPanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminRulesPanel({ apiBase, token }: AdminRulesPanelProps) {
  const [rules, setRules] = useState<RuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [sectionNumber, setSectionNumber] = useState('05');
  const [sectionTitle, setSectionTitle] = useState('');
  const [category, setCategory] = useState<'eligibility' | 'code_policy' | 'evaluation' | 'conduct' | 'general'>('general');
  const [accentColor, setAccentColor] = useState('indigo');
  const [bulletsText, setBulletsText] = useState('Rule bullet 1\nRule bullet 2');
  const [displayOrder, setDisplayOrder] = useState(5);

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchRules();
  }, []);

  const fetchRules = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/rules`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRules(data.rules || []);
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to load rules: ' + e.message });
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionTitle) {
      setMsg({ type: 'error', text: 'Section title is required.' });
      return;
    }
    setSaving(true);
    try {
      const bullet_points = bulletsText.split('\n').map((b) => b.trim()).filter(Boolean);
      const res = await fetch(`${apiBase}/api/admin/rules`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          section_number: sectionNumber,
          section_title: sectionTitle,
          category,
          accent_color: accentColor,
          bullet_points,
          display_order: Number(displayOrder),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setRules((prev) => [...prev, data.rule]);
        setMsg({ type: 'success', text: 'New rulebook section published!' });
        setShowAddForm(false);
        setSectionTitle('');
      } else {
        const err = await res.json();
        setMsg({ type: 'error', text: err.error || 'Failed to create rule.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (r: RuleItem) => {
    try {
      const nextActive = !r.is_active;
      const res = await fetch(`${apiBase}/api/admin/rules/${r.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (res.ok) {
        setRules((prev) => prev.map((item) => (item.id === r.id ? { ...item, is_active: nextActive } : item)));
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to toggle status: ' + e.message });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this rule section?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/rules/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setRules((prev) => prev.filter((item) => item.id !== id));
        setMsg({ type: 'success', text: 'Rule section deleted.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to delete: ' + e.message });
    }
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

      {/* Action Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: '12px', color: '#64748B' }}>
          Rulebook policies and conduct sections displayed on <code style={{ fontFamily: "'JetBrains Mono', monospace" }}>/guidelines</code>.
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
          {showAddForm ? '✕ Close Form' : '➕ Add Rule Section'}
        </button>
      </div>

      {/* Add Rule Form */}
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
            New Rulebook Section
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Section Number</label>
              <input
                type="text"
                placeholder="05"
                value={sectionNumber}
                onChange={(e) => setSectionNumber(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Section Title</label>
              <input
                type="text"
                placeholder="e.g. Hardware Safety Lab Guidelines"
                value={sectionTitle}
                onChange={(e) => setSectionTitle(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="eligibility">Eligibility</option>
                <option value="code_policy">Code & AI Policy</option>
                <option value="evaluation">Judging & Rubric</option>
                <option value="conduct">Conduct & Safety</option>
                <option value="general">General</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Accent Color</label>
              <select
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="indigo">Indigo</option>
                <option value="orange">Orange</option>
                <option value="emerald">Emerald</option>
                <option value="slate">Slate</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>
              Bullet Policies (one bullet per line)
            </label>
            <textarea
              value={bulletsText}
              onChange={(e) => setBulletsText(e.target.value)}
              rows={4}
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
              {saving ? 'Adding...' : 'Publish Section'}
            </button>
          </div>
        </form>
      )}

      {/* Rules List */}
      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>Loading rulebook...</div>
      ) : rules.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>No rule sections found.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {rules.map((r) => (
            <div
              key={r.id}
              style={{
                background: r.is_active ? '#FFFFFF' : '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '16px',
                boxShadow: r.is_active ? '2px 2px 0 #0B0F19' : 'none',
                opacity: r.is_active ? 1 : 0.65,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    fontSize: '9.5px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontWeight: 800,
                    background: '#EEF2FF',
                    color: '#4F46E5',
                    padding: '2px 6px',
                    borderRadius: '4px',
                  }}>
                    SECTION {r.section_number}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
                    {r.section_title}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(r)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '10px',
                      fontWeight: 700,
                      borderRadius: '4px',
                      border: '1px solid #CBD5E1',
                      background: r.is_active ? '#ECFDF5' : '#FEF2F2',
                      color: r.is_active ? '#065F46' : '#991B1B',
                      cursor: 'pointer',
                    }}
                  >
                    {r.is_active ? 'Active' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(r.id)}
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

              {r.bullet_points && r.bullet_points.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: '18px', fontSize: '12px', color: '#475569', lineHeight: 1.55 }}>
                  {r.bullet_points.map((pt, idx) => (
                    <li key={idx} style={{ marginBottom: '4px' }}>{pt}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
