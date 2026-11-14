import React, { useState, useEffect } from 'react';
import ModalPortal from '../../ModalPortal';

interface AdminRedemptionsPanelProps {
  apiBase: string;
  token: string;
}

interface RedemptionItemConfig {
  key: string;
  label: string;
  category: 'meal' | 'swag' | 'snack';
  maxAllowed: number;
  stationName: string;
  isActive: boolean;
}

export default function AdminRedemptionsPanel({ apiBase, token }: AdminRedemptionsPanelProps) {
  const [stats, setStats] = useState<any>(null);
  const [items, setItems] = useState<RedemptionItemConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Item State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<'meal' | 'swag' | 'snack'>('meal');
  const [newMaxAllowed, setNewMaxAllowed] = useState(1);
  const [newStationName, setNewStationName] = useState('Dining Hall Gate A');

  const loadData = () => {
    if (!token) return;
    setLoading(true);

    // Load items config from admin endpoint with content fallback
    fetch(`${apiBase}/api/admin/redemptions/config`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.items)) {
          setItems(d.items);
        } else {
          fetch(`${apiBase}/api/content/redemptions/items`)
            .then((r2) => r2.json())
            .then((d2) => {
              if (d2.success && Array.isArray(d2.items)) setItems(d2.items);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        fetch(`${apiBase}/api/content/redemptions/items`)
          .then((r2) => r2.json())
          .then((d2) => {
            if (d2.success && Array.isArray(d2.items)) setItems(d2.items);
          })
          .catch(() => {});
      });

    // Load stats
    fetch(`${apiBase}/api/admin/redemptions/stats`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setStats(d.stats || d);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 15000);
    return () => clearInterval(interval);
  }, [apiBase, token]);

  const handleSaveItems = async (updatedItems: RedemptionItemConfig[]) => {
    setSavingConfig(true);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/redemptions/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ items: updatedItems }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update redemptions config');
      setItems(updatedItems);
      setMsg({ type: 'success', text: 'Meal and swag token allowances updated successfully!' });
      loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Error updating config' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim() || !newLabel.trim()) return;

    const newItem: RedemptionItemConfig = {
      key: newKey.trim().toLowerCase().replace(/\s+/g, '_'),
      label: newLabel.trim(),
      category: newCategory,
      maxAllowed: Number(newMaxAllowed) || 1,
      stationName: newStationName.trim() || 'Distribution Counter',
      isActive: true,
    };

    const updated = [...items, newItem];
    handleSaveItems(updated);
    setNewKey('');
    setNewLabel('');
    setShowAddModal(false);
  };

  const handleToggleItem = (key: string) => {
    const updated = items.map((it) => (it.key === key ? { ...it, isActive: !it.isActive } : it));
    handleSaveItems(updated);
  };

  const handleDeleteItem = (key: string) => {
    if (!confirm('Are you sure you want to delete this token rule?')) return;
    const updated = items.filter((it) => it.key !== key);
    handleSaveItems(updated);
  };

  const handleExportCSV = () => {
    if (!stats?.recentRedemptions || stats.recentRedemptions.length === 0) {
      alert('No redemptions logged yet.');
      return;
    }
    const headers = ['Redemption ID', 'Participant ID', 'Item Key', 'Station', 'Scanned At'];
    const rows = stats.recentRedemptions.map((r: any) => [
      r.id,
      r.participant_id,
      r.item_type,
      r.station || 'Main Station',
      new Date(r.redeemed_at).toISOString(),
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `vayuthon_meal_swag_redemptions_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header Banner */}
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
            <span style={{ fontSize: '24px' }}>🍽️</span>
            <h2 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19' }}>
              Food & Swag Setup
            </h2>
          </div>
          <p style={{ margin: 0, color: '#64748B', fontSize: '13.5px', maxWidth: '620px', lineHeight: 1.5 }}>
            Configure check-in redemptions. Meals are restricted to Team Pass + Meals registrations; Team Pass includes swag, while food is paid at on-site stalls.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            onClick={handleExportCSV}
            style={{
              padding: '10px 16px',
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '8px',
              color: '#0B0F19',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ⬇ Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="btn-builder"
            style={{
              padding: '10px 18px',
              background: '#FF5500',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            + Add Food/Swag Item
          </button>
        </div>
      </div>

      {msg && (
        <div style={{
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

      {/* KPI Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Total Claimed</div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', marginTop: '6px', fontFamily: "'Space Grotesk', sans-serif" }}>
            {stats?.totalRedemptions || 0}
          </div>
          <div style={{ fontSize: '11px', color: '#166534', marginTop: '4px' }}>Across all stations</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Active Items</div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#4F46E5', marginTop: '6px', fontFamily: "'Space Grotesk', sans-serif" }}>
            {items.length}
          </div>
          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>{items.filter(i => i.isActive).length} currently active</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '14px', padding: '18px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Distribution Counters</div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#FF5500', marginTop: '6px', fontFamily: "'Space Grotesk', sans-serif" }}>
            {new Set(items.map(i => i.stationName)).size || 1}
          </div>
          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>Dining Hall, Desk, Tech Hub</div>
        </div>
      </div>

      {/* Dynamic Item Configuration Table */}
      <div style={{ background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '16px', padding: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
        <h3 style={{ margin: '0 0 16px', fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, color: '#0B0F19' }}>
          Meal & Goodies Allowance Setup
        </h3>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #E2E8F0', color: '#64748B', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: '10px 14px' }}>Item Key / Slug</th>
                <th style={{ padding: '10px 14px' }}>Display Label</th>
                <th style={{ padding: '10px 14px' }}>Category</th>
                <th style={{ padding: '10px 14px' }}>Plan eligibility</th>
                <th style={{ padding: '10px 14px' }}>Quota / Person</th>
                <th style={{ padding: '10px 14px' }}>Station Counter</th>
                <th style={{ padding: '10px 14px' }}>Status</th>
                <th style={{ padding: '10px 14px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '12px 14px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: '#4F46E5' }}>
                    {it.key}
                  </td>
                  <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0B0F19' }}>
                    {it.label}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <span style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      background: it.category === 'meal' ? '#FEF3C7' : it.category === 'swag' ? '#F3E8FF' : '#E0F2FE',
                      color: it.category === 'meal' ? '#92400E' : it.category === 'swag' ? '#7E22CE' : '#0369A1',
                    }}>
                      {it.category}
                    </span>
                  </td>
                  <td style={{ padding: '12px 14px', fontWeight: 700, color: it.category === 'meal' ? '#92400E' : '#475569' }}>
                    {it.category === 'meal' ? 'Team Pass + Meals only' : 'All confirmed registrations'}
                  </td>
                  <td style={{ padding: '12px 14px', fontWeight: 700 }}>
                    {it.maxAllowed} per pass
                  </td>
                  <td style={{ padding: '12px 14px', color: '#64748B' }}>
                    {it.stationName}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <span style={{
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 800,
                      background: it.isActive ? '#DCFCE7' : '#F1F5F9',
                      color: it.isActive ? '#166534' : '#64748B',
                    }}>
                      {it.isActive ? 'ACTIVE' : 'PAUSED'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                    <button
                      type="button"
                      onClick={() => handleToggleItem(it.key)}
                      style={{
                        padding: '4px 10px',
                        background: '#F8FAFC',
                        border: '1px solid #CBD5E1',
                        borderRadius: '6px',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        marginRight: '6px',
                      }}
                    >
                      {it.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(it.key)}
                      style={{
                        padding: '4px 10px',
                        background: '#FEF2F2',
                        border: '1px solid #FECACA',
                        color: '#DC2626',
                        borderRadius: '6px',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Item Modal */}
      {showAddModal && (
        <ModalPortal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          maxWidth="500px"
          ariaLabel="Configure New Token / Swag Item"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
            <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800 }}>
              Configure New Token / Swag Item
            </h3>
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              style={{ background: 'none', border: 'none', fontSize: '18px', fontWeight: 800, cursor: 'pointer', color: '#64748B', padding: '4px 8px' }}
              aria-label="Close dialog"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleAddItem} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
            <div style={{ padding: '20px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Unique Slug Key
                </label>
                <input
                  pattern="[a-zA-Z0-9_-]+" maxLength={50} minLength={2}
                  type="text"
                  required
                  placeholder="e.g. midnight_pizza or coffee_pass"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Display Label
                </label>
                <input
                  maxLength={100} minLength={2}
                  type="text"
                  required
                  placeholder="e.g. 🍕 Midnight Pizza Session"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e: any) => setNewCategory(e.target.value)}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
                  >
                    <option value="meal">Meal</option>
                    <option value="snack">Snack / Beverage</option>
                    <option value="swag">Swag / Hardware Kit</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Max Allowed / Participant
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={newMaxAllowed}
                    onChange={(e) => setNewMaxAllowed(Number(e.target.value))}
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Station / Distribution Counter Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cafeteria Gate 2"
                  value={newStationName}
                  onChange={(e) => setNewStationName(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', borderTop: '1px solid #E2E8F0', padding: '14px 20px', background: '#F8FAFC', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                style={{ padding: '8px 16px', background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 700 }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="btn-builder"
                style={{ padding: '8px 18px', background: '#FF5500', color: '#FFF', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 800 }}
              >
                {savingConfig ? 'Saving…' : 'Save & Publish'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
