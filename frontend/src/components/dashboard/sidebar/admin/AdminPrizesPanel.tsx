import React, { useState, useEffect, useCallback } from 'react';

interface PrizeItem {
  id: string;
  category: string;
  rank_or_title: string;
  cash_amount: string;
  perks: string[];
  icon_or_emoji: string;
  sponsor_partner?: string | null;
  is_spot_cheque: boolean;
  has_internship: boolean;
  display_order: number;
  is_active: boolean;
}

interface AdminPrizesPanelProps {
  apiBase: string;
  token?: string | null;
}

function PrizeDisplaySettings({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [text, setText] = useState('');
  const [savedText, setSavedText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/config`, { signal, cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success || typeof data.config?.totalPrizePool !== 'string') throw new Error('Could not load the public prize text.');
      if (!signal?.aborted) {
        setText(data.config.totalPrizePool);
        setSavedText(data.config.totalPrizePool);
      }
    } catch {
      if (!signal?.aborted) setNotice({ error: true, text: 'Could not load the public prize text.' });
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = text.trim();
    if (!token || saving || savedText === null || !value || value === savedText) return;
    setSaving(true);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ total_prize_pool: value }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not save the public prize text.');
      setText(value);
      setSavedText(value);
      setNotice({ error: false, text: 'Public prize text saved.' });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : 'Could not save the public prize text.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dashboard-panel" aria-labelledby="prize-display-title">
      <h3 id="prize-display-title" className="dashboard-panel-title">Public prize display</h3>
      <p className="dashboard-panel-copy">Set the total prize text shown on the event website.</p>
      {loading && <p role="status">Loading public prize text…</p>}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {!loading && savedText === null && <button className="btn-builder-white" type="button" onClick={() => void load()}>Try again</button>}
      {savedText !== null && (
        <form className="dashboard-form" onSubmit={save}>
          <label className="dashboard-field">
            <span>Total prize display text</span>
            <input className="dashboard-control" value={text} onChange={(event) => setText(event.target.value)} required disabled={saving} />
          </label>
          <div className="dashboard-form-actions">
            <button className="btn-builder-orange" type="submit" disabled={!token || saving || !text.trim() || text.trim() === savedText}>
              {saving ? 'Saving…' : 'Save public prize text'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function AdminPrizesPanel({ apiBase, token }: AdminPrizesPanelProps) {
  const [prizes, setPrizes] = useState<PrizeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [category, setCategory] = useState<'podium' | 'track_bounty' | 'special_award'>('podium');
  const [rankOrTitle, setRankOrTitle] = useState('');
  const [cashAmount, setCashAmount] = useState('Spot Cheque Cash Prize');
  const [iconOrEmoji, setIconOrEmoji] = useState('🏆');
  const [isSpotCheque, setIsSpotCheque] = useState(true);
  const [hasInternship, setHasInternship] = useState(false);
  const [sponsorPartner, setSponsorPartner] = useState('');
  const [perksText, setPerksText] = useState('Spot Cheque on Stage\nWinner Trophy\nMerit Certificate');
  const [displayOrder, setDisplayOrder] = useState(1);

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchPrizes();
  }, []);

  const fetchPrizes = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/prizes`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPrizes(data.prizes || []);
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to load prizes: ' + e.message });
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rankOrTitle) {
      setMsg({ type: 'error', text: 'Rank or Title is required.' });
      return;
    }
    setSaving(true);
    try {
      const perks = perksText.split('\n').map((p) => p.trim()).filter(Boolean);
      const res = await fetch(`${apiBase}/api/admin/prizes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          category,
          rank_or_title: rankOrTitle,
          cash_amount: cashAmount,
          icon_or_emoji: iconOrEmoji,
          perks,
          sponsor_partner: sponsorPartner || null,
          is_spot_cheque: isSpotCheque,
          has_internship: hasInternship,
          display_order: Number(displayOrder),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setPrizes((prev) => [...prev, data.prize]);
        setMsg({ type: 'success', text: 'New prize category added successfully!' });
        setShowAddForm(false);
        setRankOrTitle('');
      } else {
        const err = await res.json();
        setMsg({ type: 'error', text: err.error || 'Failed to create prize.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (prize: PrizeItem) => {
    try {
      const nextActive = !prize.is_active;
      const res = await fetch(`${apiBase}/api/admin/prizes/${prize.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (res.ok) {
        setPrizes((prev) => prev.map((p) => (p.id === prize.id ? { ...p, is_active: nextActive } : p)));
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to toggle status: ' + e.message });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this prize?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/prizes/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setPrizes((prev) => prev.filter((p) => p.id !== id));
        setMsg({ type: 'success', text: 'Prize removed successfully.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to delete: ' + e.message });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <PrizeDisplaySettings apiBase={apiBase} token={authToken} />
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
          Configure podium cash, on-stage Spot Cheques, and track bounties shown on <code style={{ fontFamily: "'JetBrains Mono', monospace" }}>/prizes</code>.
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
          {showAddForm ? '✕ Close Form' : '➕ Add Prize Award'}
        </button>
      </div>

      {/* Add Prize Form */}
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
            New Prize / Award Category
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="podium">Main Podium (1st, 2nd, 3rd)</option>
                <option value="track_bounty">Domain / Track Bounty</option>
                <option value="special_award">Special / Surprise Award</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Award Title / Rank</label>
              <input
                type="text"
                placeholder="e.g. 1st Place Champion"
                value={rankOrTitle}
                onChange={(e) => setRankOrTitle(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Cash Amount / Prize Value</label>
              <input
                type="text"
                placeholder="e.g. ₹50,000 Spot Cheque"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Icon / Emoji</label>
              <input
                type="text"
                placeholder="🥇, 🥈, 🥉, 🎁, ⚡"
                value={iconOrEmoji}
                onChange={(e) => setIconOrEmoji(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isSpotCheque}
                onChange={(e) => setIsSpotCheque(e.target.checked)}
              />
              <span style={{ fontWeight: 700 }}>💵 Spot Cheque Disbursed on Stage</span>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={hasInternship}
                onChange={(e) => setHasInternship(e.target.checked)}
              />
              <span style={{ fontWeight: 700 }}>💼 Includes Paid Internship Letter</span>
            </label>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>
              Perks & Awards Checklist (one per line)
            </label>
            <textarea
              value={perksText}
              onChange={(e) => setPerksText(e.target.value)}
              rows={3}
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
              {saving ? 'Adding...' : 'Publish Prize'}
            </button>
          </div>
        </form>
      )}

      {/* Prize Cards Grid */}
      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>Loading prizes...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
          {prizes.map((p) => (
            <div
              key={p.id}
              style={{
                background: p.is_active ? '#FFFFFF' : '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '12px',
                padding: '16px',
                boxShadow: p.is_active ? '3px 3px 0 #0B0F19' : 'none',
                opacity: p.is_active ? 1 : 0.65,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '24px' }}>{p.icon_or_emoji}</span>
                  <span style={{
                    fontSize: '9.5px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: p.category === 'podium' ? '#EEF2FF' : '#FFF1EB',
                    color: p.category === 'podium' ? '#4F46E5' : '#FF5500',
                    border: '1px solid currentColor',
                  }}>
                    {p.category.replace('_', ' ')}
                  </span>
                </div>

                <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
                  {p.rank_or_title}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace", marginTop: '2px' }}>
                  {p.cash_amount}
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
                  {p.is_spot_cheque && (
                    <span style={{ fontSize: '10px', background: '#FEF3C7', color: '#92400E', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                      💵 Spot Cheque
                    </span>
                  )}
                  {p.has_internship && (
                    <span style={{ fontSize: '10px', background: '#ECFDF5', color: '#065F46', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                      💼 Paid Internship
                    </span>
                  )}
                </div>

                {p.perks && p.perks.length > 0 && (
                  <ul style={{ margin: '10px 0 0', paddingLeft: '16px', fontSize: '11.5px', color: '#475569', lineHeight: 1.5 }}>
                    {p.perks.map((perk, idx) => (
                      <li key={idx}>{perk}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', borderTop: '1px solid #F1F5F9', paddingTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => handleToggleActive(p)}
                  style={{
                    padding: '4px 8px',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
                    background: p.is_active ? '#ECFDF5' : '#FEF2F2',
                    color: p.is_active ? '#065F46' : '#991B1B',
                    cursor: 'pointer',
                  }}
                >
                  {p.is_active ? 'Active' : 'Hidden'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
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
          ))}
        </div>
      )}
    </div>
  );
}
