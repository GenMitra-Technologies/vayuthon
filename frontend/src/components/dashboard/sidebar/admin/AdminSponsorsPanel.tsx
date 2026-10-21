import React, { useState, useEffect } from 'react';

interface SponsorItem {
  id: string;
  name: string;
  tier: string;
  subtitle: string;
  logo_url?: string | null;
  website_url: string;
  display_order: number;
  is_active: boolean;
}

interface AdminSponsorsPanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminSponsorsPanel({ apiBase, token }: AdminSponsorsPanelProps) {
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingDisplaySetting, setSavingDisplaySetting] = useState(false);
  const [showPartnershipCategoriesWithSponsors, setShowPartnershipCategoriesWithSponsors] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [tier, setTier] = useState<'title' | 'diamond' | 'gold' | 'silver' | 'partner'>('gold');
  const [subtitle, setSubtitle] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('https://vayuthon.genmitra.com');
  const [displayOrder, setDisplayOrder] = useState(1);

  const authToken = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  useEffect(() => {
    fetchSponsors();
  }, []);

  const fetchSponsors = async () => {
    setLoading(true);
    try {
      const [sponsorsResponse, configResponse] = await Promise.all([
        fetch(`${apiBase}/api/admin/sponsors`, { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch(`${apiBase}/api/admin/config`, { headers: { Authorization: `Bearer ${authToken}` } }),
      ]);
      if (sponsorsResponse.ok) {
        const data = await sponsorsResponse.json();
        setSponsors(data.sponsors || []);
      }
      if (configResponse.ok) {
        const data = await configResponse.json();
        setShowPartnershipCategoriesWithSponsors(Boolean(data.config?.show_partnership_categories_with_sponsors));
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to load sponsors: ' + e.message });
    } finally {
      setLoading(false);
    }
  };

  const handlePlaceholderDisplayChange = async (enabled: boolean) => {
    setSavingDisplaySetting(true);
    setMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ show_partnership_categories_with_sponsors: enabled }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to save display setting.');
      setShowPartnershipCategoriesWithSponsors(enabled);
      setMsg({ type: 'success', text: enabled
        ? 'Partnership categories will remain visible with published sponsors.'
        : 'Partnership categories now appear only when no active sponsors are published.' });
    } catch (error: any) {
      setMsg({ type: 'error', text: error.message || 'Unable to save display setting.' });
    } finally {
      setSavingDisplaySetting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setMsg({ type: 'error', text: 'Sponsor name is required.' });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/sponsors`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name,
          tier,
          subtitle,
          logo_url: logoUrl || null,
          website_url: websiteUrl,
          display_order: Number(displayOrder),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setSponsors((prev) => [...prev, data.sponsor]);
        setMsg({ type: 'success', text: 'New sponsor partner added!' });
        setShowAddForm(false);
        setName('');
        setSubtitle('');
        setLogoUrl('');
      } else {
        const err = await res.json();
        setMsg({ type: 'error', text: err.error || 'Failed to add sponsor.' });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (s: SponsorItem) => {
    try {
      const nextActive = !s.is_active;
      const res = await fetch(`${apiBase}/api/admin/sponsors/${s.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (res.ok) {
        setSponsors((prev) => prev.map((item) => (item.id === s.id ? { ...item, is_active: nextActive } : item)));
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to toggle status: ' + e.message });
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this sponsor?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/sponsors/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setSponsors((prev) => prev.filter((item) => item.id !== id));
        setMsg({ type: 'success', text: 'Sponsor removed.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: 'Failed to delete: ' + e.message });
    }
  };

  const tierColors: Record<string, { bg: string; text: string; border: string }> = {
    title: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    diamond: { bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' },
    gold: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
    silver: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
    partner: { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' },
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
          Manage partners and sponsor tracks shown on <code style={{ fontFamily: "'Fira Code', monospace" }}>/sponsors</code> and the homepage marquee.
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
          {showAddForm ? '✕ Close Form' : '➕ Add Sponsor'}
        </button>
      </div>

      <section style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '13px 14px' }}>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '9px', cursor: savingDisplaySetting ? 'wait' : 'pointer' }}>
          <input
            type="checkbox"
            checked={showPartnershipCategoriesWithSponsors}
            disabled={savingDisplaySetting}
            onChange={(event) => handlePlaceholderDisplayChange(event.target.checked)}
            style={{ marginTop: '2px' }}
          />
          <span>
            <span style={{ display: 'block', fontSize: '12px', fontWeight: 800, color: '#0B0F19' }}>Keep partnership categories visible with active sponsors</span>
            <span style={{ display: 'block', marginTop: '3px', fontSize: '11px', color: '#64748B', lineHeight: 1.45 }}>
              Off by default: the public marquee shows these opportunity cards only until at least one active sponsor is published.
            </span>
          </span>
        </label>
      </section>

      {/* Add Sponsor Form */}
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
            New Partner / Sponsor Organization
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Partner / Brand Name</label>
              <input
                type="text"
                placeholder="e.g. Google Cloud / GenMitra"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Sponsorship Tier</label>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as any)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              >
                <option value="title">Title Sponsor</option>
                <option value="diamond">Diamond Partner</option>
                <option value="gold">Gold Partner</option>
                <option value="silver">Silver Partner</option>
                <option value="partner">Ecosystem / Community Partner</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Subtitle / Providing</label>
              <input
                type="text"
                placeholder="e.g. Cloud Infra & API Credits"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '10.5px', fontWeight: 700, color: '#475569', marginBottom: '3px' }}>Website URL</label>
              <input
                type="url"
                placeholder="https://example.com"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                style={{ width: '100%', padding: '7px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                required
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
              {saving ? 'Adding...' : 'Publish Partner'}
            </button>
          </div>
        </form>
      )}

      {/* Sponsor List */}
      {loading ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>Loading partners...</div>
      ) : sponsors.length === 0 ? (
        <div style={{ padding: '24px', textAlign: 'center', fontSize: '12px', color: '#64748B' }}>No sponsors added yet.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
          {sponsors.map((s) => {
            const tColor = tierColors[s.tier] || tierColors.partner;
            return (
              <div
                key={s.id}
                style={{
                  background: s.is_active ? '#FFFFFF' : '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  padding: '14px',
                  boxShadow: s.is_active ? '2px 2px 0 #0B0F19' : 'none',
                  opacity: s.is_active ? 1 : 0.65,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{
                      fontSize: '9px',
                      fontFamily: "'Fira Code', monospace",
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: tColor.bg,
                      color: tColor.text,
                      border: `1px solid ${tColor.border}`,
                    }}>
                      {s.tier}
                    </span>
                    <a
                      href={s.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '10.5px', color: '#4F46E5', textDecoration: 'none', fontWeight: 700 }}
                    >
                      Visit ↗
                    </a>
                  </div>

                  <div style={{ fontSize: '13px', fontWeight: 800, fontFamily: "'Syne', sans-serif", color: '#0B0F19' }}>
                    {s.name}
                  </div>
                  {s.subtitle && (
                    <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                      {s.subtitle}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', borderTop: '1px solid #F1F5F9', paddingTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(s)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '10px',
                      fontWeight: 700,
                      borderRadius: '4px',
                      border: '1px solid #CBD5E1',
                      background: s.is_active ? '#ECFDF5' : '#FEF2F2',
                      color: s.is_active ? '#065F46' : '#991B1B',
                      cursor: 'pointer',
                    }}
                  >
                    {s.is_active ? 'Active' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(s.id)}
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
