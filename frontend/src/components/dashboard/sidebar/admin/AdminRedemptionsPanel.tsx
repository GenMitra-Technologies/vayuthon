import DashboardLoader from '../../DashboardLoader';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import ModalPortal from '../../ModalPortal';

interface AdminRedemptionsPanelProps {
  apiBase: string;
  token: string;
}

export interface RedemptionItemConfig {
  key: string;
  label: string;
  category: 'meal' | 'swag' | 'snack' | 'access' | 'other';
  maxAllowed?: number;
  maxCount?: number;
  stationName: string;
  eligiblePlans?: string[];
  isActive: boolean;
  description?: string;
}

const AVAILABLE_PLANS = [
  { id: 'team_pass', name: 'Team Pass', price: '₹499 / squad', badge: 'PRIMARY PLAN', desc: 'Flat registration for 1–5 builders' },
  { id: 'team_pass_meals', name: 'Team Pass + Meals', price: '₹1199', badge: 'MEAL PASS', desc: 'Special catered meal pass' },
];

export default function AdminRedemptionsPanel({ apiBase, token }: AdminRedemptionsPanelProps) {
  const [stats, setStats] = useState<any>(null);
  const [items, setItems] = useState<RedemptionItemConfig[]>([]);
  const [loading, setLoading] = useState(Boolean(token));
  const [loaded, setLoaded] = useState(false);
  const [configReady, setConfigReady] = useState(false);
  const [configError, setConfigError] = useState(false);
  const configLoadVersion = useRef(0);
  const [savingConfig, setSavingConfig] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [filterPlan, setFilterPlan] = useState<string>('all');

  // New Perk Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<'meal' | 'swag' | 'snack' | 'access'>('swag');
  const [newMaxAllowed, setNewMaxAllowed] = useState(1);
  const [newStationName, setNewStationName] = useState('Ground Floor Desk');
  const [newEligiblePlans, setNewEligiblePlans] = useState<string[]>(['team_pass']);
  const [headerActionsHost, setHeaderActionsHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const host = document.getElementById('admin-redemptions-header-actions');
    if (host) setHeaderActionsHost(host);
  }, []);

  const loadData = () => {
    if (!token) return;
    setLoading(true);

    const version = ++configLoadVersion.current;
    const itemsRequest = fetch(`${apiBase}/api/admin/redemptions/config`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.items)) throw new Error('Perk settings unavailable');
      if (version === configLoadVersion.current) {
        setItems(data.items);
        setConfigReady(true);
        setConfigError(false);
      }
    }).catch(() => {
      if (version === configLoadVersion.current) {
        setConfigReady(false);
        setConfigError(true);
      }
    });
    const statsRequest = fetch(`${apiBase}/api/admin/redemptions/stats`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => response.json())
      .then((data) => { if (data.success) setStats(data.stats || data); });

    void Promise.allSettled([itemsRequest, statsRequest]).then(() => {
      setLoaded(true);
      setLoading(false);
    });
  };

  useEffect(() => {
    setConfigReady(false);
    setConfigError(false);
    loadData();
    const interval = setInterval(loadData, 15000);
    return () => { clearInterval(interval); configLoadVersion.current++; };
  }, [apiBase, token]);

  const handleSaveItems = async (updatedItems: RedemptionItemConfig[]) => {
    if (!configReady || savingConfig) return;
    configLoadVersion.current++;
    setSavingConfig(true);
    setMsg(null);
    try {
      const payloadItems = updatedItems.map((it) => ({
        key: it.key,
        label: it.label,
        category: it.category,
        maxCount: it.maxCount ?? it.maxAllowed ?? 1,
        maxAllowed: it.maxAllowed ?? it.maxCount ?? 1,
        stationName: it.stationName || 'Main Counter',
        eligiblePlans: it.eligiblePlans && it.eligiblePlans.length > 0 ? it.eligiblePlans : ['team_pass'],
        isActive: it.isActive,
      }));

      const res = await fetch(`${apiBase}/api/admin/redemptions/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ items: payloadItems }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update redemptions config');
      setItems(data.items || updatedItems);
      setMsg({ type: 'success', text: 'Plan perks and counter allowances saved successfully!' });
      loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Error updating config' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddItem = (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!configReady || savingConfig || !newKey.trim() || !newLabel.trim()) return;

    const plans = newEligiblePlans.length > 0 ? newEligiblePlans : ['team_pass'];
    const newItem: RedemptionItemConfig = {
      key: newKey.trim().toLowerCase().replace(/\s+/g, '_'),
      label: newLabel.trim(),
      category: newCategory,
      maxCount: Number(newMaxAllowed) || 1,
      maxAllowed: Number(newMaxAllowed) || 1,
      stationName: newStationName.trim() || 'Distribution Counter',
      eligiblePlans: plans,
      isActive: true,
    };

    const updated = [...items, newItem];
    handleSaveItems(updated);
    setNewKey('');
    setNewLabel('');
    setNewEligiblePlans(['team_pass']);
    setShowAddModal(false);
  };

  const handleTogglePlanForPerk = (itemKey: string, planId: string) => {
    const item = items.find((entry) => entry.key === itemKey);
    if (!configReady || !item || savingConfig) return;
    const currentPlans = item.eligiblePlans || ['team_pass'];
    const nextPlans = currentPlans.includes(planId)
      ? currentPlans.filter((plan) => plan !== planId)
      : [...currentPlans, planId];
    if (nextPlans.length === 0) {
      setMsg({ type: 'error', text: 'Keep at least one plan assigned, or deactivate the perk instead.' });
      return;
    }
    const updated = items.map((entry) => entry.key === itemKey ? { ...entry, eligiblePlans: nextPlans } : entry);
    handleSaveItems(updated);
  };

  const handleToggleItem = (key: string) => {
    const updated = items.map((it) => (it.key === key ? { ...it, isActive: !it.isActive } : it));
    handleSaveItems(updated);
  };

  const handleDeleteItem = (key: string) => {
    if (!configReady || savingConfig) return;
    if (!confirm('Are you sure you want to delete this perk rule?')) return;
    const updated = items.filter((it) => it.key !== key);
    handleSaveItems(updated);
  };

  const handleExportCSV = () => {
    const recent = stats?.recentRedemptions || [];
    if (recent.length === 0) {
      // Fallback to exporting configured perks breakdown
      const headers = ['Perk Key', 'Label', 'Category', 'Eligible Plans', 'Quota', 'Station', 'Status', 'Total Claimed'];
      const rows = items.map((it) => [
        it.key,
        it.label,
        it.category,
        (it.eligiblePlans || ['team_pass']).join('; '),
        it.maxCount ?? it.maxAllowed ?? 1,
        it.stationName,
        it.isActive ? 'Active' : 'Paused',
        stats?.redemptions?.[it.key] || 0,
      ]);
      const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].map((e) => e.join(',')).join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `vayuthon_perks_config_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    const headers = ['Redemption ID', 'Participant ID', 'Item Key', 'Notes', 'Scanned At'];
    const rows = recent.map((r: any) => [
      r.id,
      r.participant_id,
      r.item_type,
      r.notes || '',
      new Date(r.redeemed_at).toISOString(),
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `vayuthon_claims_log_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const totalClaimedCount =
    typeof stats?.totalRedemptions === 'number'
      ? stats.totalRedemptions
      : Object.values(stats?.redemptions || {}).reduce((acc: number, val: any) => acc + (Number(val) || 0), 0);

  const displayedItems = items.filter((it) => {
    if (filterPlan === 'all') return true;
    return (it.eligiblePlans || ['team_pass']).includes(filterPlan) || (it.eligiblePlans || []).includes('*');
  });

  const headerActions = headerActionsHost && createPortal(
    <>
      <button
        type="button"
        onClick={handleExportCSV}
        className="btn-builder-white"
        style={{ padding: '7px 12px', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', borderRadius: '6px' }}
      >
        <span>⬇</span><span>Export CSV</span>
      </button>
      <button
        type="button"
        onClick={() => setShowAddModal(true)}
        disabled={!configReady || savingConfig}
        className="btn-builder"
        style={{ padding: '7px 12px', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', borderRadius: '6px' }}
      >
        <span>+</span><span>Add Plan Perk</span>
      </button>
    </>,
    headerActionsHost,
  );

  if (loading && !loaded) return <DashboardLoader>Loading redemptions…</DashboardLoader>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {headerActions}
      {configError && (
        <div>
          <p role="alert">Couldn’t load perk settings. Editing is unavailable until the current settings load.</p>
          <button type="button" className="btn-builder-white" onClick={loadData} disabled={loading}>Retry perk settings</button>
        </div>
      )}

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

      {/* Plan-First Architecture Banner */}
      <div style={{
        background: '#F8FAFC',
        border: '1px solid #CBD5E1',
        borderRadius: '12px',
        padding: '16px 20px',
        boxShadow: '2px 2px 0 #0B0F19',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px', color: '#FF5500', fontWeight: 800 }}>
              // PLAN ➔ PERKS ARCHITECTURE
            </span>
            <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, margin: '2px 0 0', color: '#0B0F19' }}>
              Registration Plans & Included Perks
            </h3>
          </div>
          <div style={{ fontSize: '12px', color: '#64748B' }}>
            When a volunteer scans a builder QR pass, only perks assigned to their plan are allowed.
          </div>
        </div>

        {/* Plan Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px', marginTop: '6px' }}>
          {AVAILABLE_PLANS.map((plan) => {
            const planPerksCount = items.filter(it => (it.eligiblePlans || ['team_pass']).includes(plan.id) || (it.eligiblePlans || []).includes('*')).length;
            const isSelectedFilter = filterPlan === plan.id;
            return (
              <div
                key={plan.id}
                onClick={() => setFilterPlan(isSelectedFilter ? 'all' : plan.id)}
                style={{
                  background: isSelectedFilter ? '#FFF7ED' : '#FFFFFF',
                  border: isSelectedFilter ? '2px solid #FF5500' : '1px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontWeight: 800, fontSize: '13.5px', color: '#0B0F19' }}>{plan.name}</span>
                    <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', background: '#E0F2FE', color: '#0369A1' }}>
                      {plan.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                    {plan.price} &bull; {plan.desc}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#FF5500' }}>{planPerksCount}</div>
                  <div style={{ fontSize: '10px', color: '#64748B' }}>Perks</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '14px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Total Claims</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19', marginTop: '4px', fontFamily: "'Space Grotesk', sans-serif" }}>
            {totalClaimedCount}
          </div>
          <div style={{ fontSize: '10.5px', color: '#166534', marginTop: '2px' }}>Across all stations</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '14px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Configured Perks</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#4F46E5', marginTop: '4px', fontFamily: "'Space Grotesk', sans-serif" }}>
            {items.length}
          </div>
          <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
            {items.filter(i => i.isActive).length} currently active
          </div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '14px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Stations Active</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#FF5500', marginTop: '4px', fontFamily: "'Space Grotesk', sans-serif" }}>
            {new Set(items.map(i => i.stationName)).size || 1}
          </div>
          <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>Distribution desks</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '14px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Filtered View</div>
          <div style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', marginTop: '8px' }}>
            {filterPlan === 'all' ? 'All Plans' : filterPlan === 'team_pass' ? 'Team Pass (₹499)' : 'Meals Pass'}
          </div>
          <button
            type="button"
            onClick={() => setFilterPlan('all')}
            style={{ fontSize: '10.5px', color: '#FF5500', background: 'none', border: 'none', padding: 0, cursor: 'pointer', marginTop: '2px' }}
          >
            {filterPlan === 'all' ? 'Showing all perks' : 'Reset to show all →'}
          </button>
        </div>
      </div>

      {/* Dynamic Perks Table */}
      <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '20px', boxShadow: '3px 3px 0 #0B0F19' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, color: '#0B0F19' }}>
              Perk Allowances & Station Routing
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
              Click on a plan badge in the table to quickly grant or revoke that perk for the plan.
            </p>
          </div>
          {savingConfig && (
            <span style={{ fontSize: '11px', color: '#D97706', fontWeight: 700 }}>
              Saving configuration changes…
            </span>
          )}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #E2E8F0', color: '#64748B', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: '10px 12px' }}>Perk / Slug</th>
                <th style={{ padding: '10px 12px' }}>Display Label</th>
                <th style={{ padding: '10px 12px' }}>Category</th>
                <th style={{ padding: '10px 12px' }}>Included in Plan(s)</th>
                <th style={{ padding: '10px 12px' }}>Quota</th>
                <th style={{ padding: '10px 12px' }}>Counter Station</th>
                <th style={{ padding: '10px 12px' }}>Claims</th>
                <th style={{ padding: '10px 12px' }}>Status</th>
                <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayedItems.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>
                    {configReady ? 'No perks configured for this filter. Click "+ Add Plan Perk" to create one.' : 'Perk settings unavailable.'}
                  </td>
                </tr>
              ) : (
                displayedItems.map((it) => {
                  const eligible = it.eligiblePlans || ['team_pass'];
                  const claimsCount = stats?.redemptions?.[it.key] || 0;
                  return (
                    <tr key={it.key} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: '#4F46E5' }}>
                        {it.key}
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0B0F19' }}>
                        {it.label}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          padding: '2px 7px',
                          borderRadius: '4px',
                          fontSize: '10.5px',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          background: it.category === 'meal' ? '#FEF3C7' : it.category === 'swag' ? '#F3E8FF' : it.category === 'snack' ? '#E0F2FE' : '#F1F5F9',
                          color: it.category === 'meal' ? '#92400E' : it.category === 'swag' ? '#7E22CE' : it.category === 'snack' ? '#0369A1' : '#475569',
                        }}>
                          {it.category}
                        </span>
                      </td>

                      {/* Interactive Plan Eligibility Pills */}
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                          {AVAILABLE_PLANS.map((p) => {
                            const isIncluded = eligible.includes(p.id) || eligible.includes('*');
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleTogglePlanForPerk(it.key, p.id)}
                                disabled={!configReady || savingConfig}
                                title={`Click to toggle for ${p.name}`}
                                style={{
                                  border: isIncluded ? '1px solid #10B981' : '1px solid #CBD5E1',
                                  background: isIncluded ? '#DCFCE7' : '#F8FAFC',
                                  color: isIncluded ? '#166534' : '#94A3B8',
                                  padding: '2px 6px',
                                  borderRadius: '4px',
                                  fontSize: '10px',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  textDecoration: isIncluded ? 'none' : 'line-through',
                                }}
                              >
                                {isIncluded ? '✓ ' : '✕ '} {p.name}
                              </button>
                            );
                          })}
                        </div>
                      </td>

                      <td style={{ padding: '10px 12px', fontWeight: 700 }}>
                        {it.maxCount ?? it.maxAllowed ?? 1} per builder
                      </td>

                      <td style={{ padding: '10px 12px', color: '#475569' }}>
                        {it.stationName}
                      </td>

                      <td style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: '#059669' }}>
                        {claimsCount} claimed
                      </td>

                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontSize: '10.5px',
                          fontWeight: 800,
                          background: it.isActive ? '#DCFCE7' : '#F1F5F9',
                          color: it.isActive ? '#166534' : '#64748B',
                        }}>
                          {it.isActive ? 'ACTIVE' : 'PAUSED'}
                        </span>
                      </td>

                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleItem(it.key)}
                                disabled={!configReady || savingConfig}
                          style={{
                            padding: '3px 8px',
                            background: '#F8FAFC',
                            border: '1px solid #CBD5E1',
                            borderRadius: '5px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            marginRight: '5px',
                          }}
                        >
                          {it.isActive ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(it.key)}
                                disabled={!configReady || savingConfig}
                          style={{
                            padding: '3px 8px',
                            background: '#FEF2F2',
                            border: '1px solid #FECACA',
                            color: '#DC2626',
                            borderRadius: '5px',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add New Plan Perk Modal */}
      {showAddModal && (
        <ModalPortal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          maxWidth="520px"
          ariaLabel="Configure New Plan Perk"
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
            <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800 }}>
              Add New Plan Perk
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
                  placeholder="e.g. welcome_badge or midnight_pizza"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Display Label (with emoji)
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
                    <option value="swag">Swag / Hardware Kit</option>
                    <option value="meal">Meal (Lunch / Dinner)</option>
                    <option value="snack">Snack / Beverage</option>
                    <option value="access">Access / Pass</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                    Quota per Builder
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

              {/* Plan Eligibility Selection */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  Included in which Registration Plan(s)?
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {AVAILABLE_PLANS.map((p) => {
                    const isChecked = newEligiblePlans.includes(p.id);
                    return (
                      <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) setNewEligiblePlans([...newEligiblePlans, p.id]);
                            else setNewEligiblePlans(newEligiblePlans.filter((id) => id !== p.id));
                          }}
                        />
                        <span style={{ fontWeight: 600 }}>{p.name} ({p.price})</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  Station / Counter Desk
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cafeteria Gate 2 or Ground Floor Desk"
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
                disabled={!configReady || savingConfig}
                className="btn-builder"
                style={{ padding: '8px 18px', background: '#FF5500', color: '#FFF', border: 'none', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 800 }}
              >
                {savingConfig ? 'Saving…' : 'Save & Publish Perk'}
              </button>
            </div>
          </form>
        </ModalPortal>
      )}
    </div>
  );
}
