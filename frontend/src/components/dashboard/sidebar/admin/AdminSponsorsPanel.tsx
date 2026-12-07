import { parseIstDateTimeLocal, toIstDateTimeLocal } from './ist-date-time';
import DashboardLoader from '../../DashboardLoader';
import React, { useCallback, useEffect, useRef, useState } from 'react';

type Tier = 'title' | 'platinum' | 'diamond' | 'gold' | 'silver' | 'associate' | 'partner' | 'technology' | 'prize' | 'hardware' | 'knowledge' | 'community';

interface SponsorItem {
  id: string;
  name: string;
  tier: Tier;
  category?: string;
  subtitle?: string;
  logo_url?: string | null;
  website_url?: string | null;
  display_order: number;
  is_active: boolean;
  is_confirmed?: boolean;
  is_approved?: boolean;
  is_featured?: boolean;
  featured_message?: string;
  banner_url?: string | null;
  offer_url?: string | null;
  offer_label?: string | null;
  offer_description?: string | null;
  offer_instructions?: string | null;
  benefit_claim_url?: string | null;
  offer_is_approved?: boolean;
  published_from?: string | null;
  published_until?: string | null;
}

interface SponsorInquiry {
  id: string;
  name: string;
  organization?: string | null;
  email: string;
  phone?: string | null;
  subject?: string | null;
  message: string;
  sponsorship_tier?: string | null;
  status: string;
  created_at: string;
}

type SponsorForm = Omit<SponsorItem, 'id'>;

const blank = (): SponsorForm => ({
  name: '',
  tier: 'partner',
  category: 'partner',
  subtitle: '',
  logo_url: '',
  website_url: '',
  display_order: 0,
  is_active: true,
  is_confirmed: true,
  is_approved: true,
  is_featured: false,
  featured_message: '',
  banner_url: '',
  offer_url: '',
  offer_label: '',
  offer_description: '',
  offer_instructions: '',
  benefit_claim_url: '',
  offer_is_approved: false,
  published_from: null,
  published_until: null,
});

const publicationDate = (input: string | null | undefined, original: string | null) => {
  if ((input || '') === toIstDateTimeLocal(original)) return undefined;
  if (!input) return null;
  const timestamp = parseIstDateTimeLocal(input);
  if (!timestamp) throw new Error('Enter valid publication times in IST.');
  return timestamp;
};

const publicationStatus = (sponsor: SponsorItem) => {
  if (!sponsor.is_active || !sponsor.is_confirmed || !sponsor.is_approved) return 'Draft';
  const now = Date.now();
  if (sponsor.published_until && Date.parse(sponsor.published_until) < now) return 'Expired';
  if (sponsor.published_from && Date.parse(sponsor.published_from) > now) return 'Scheduled';
  return 'Live on Site';
};

function useSponsorRead<T>(apiBase: string, auth: string | null, path: string, parse: (body: any) => T | undefined) {
  const [value, setValue] = useState<T>();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const active = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setState('loading');
    try {
      const response = await fetch(`${apiBase}${path}`, {
        headers: { Authorization: `Bearer ${auth}` },
        cache: 'no-store', signal: request.signal,
      });
      const data = await response.json();
      const next = response.ok && data?.success === true ? parse(data) : undefined;
      if (next === undefined) throw new Error('Unavailable');
      if (active.current === request) {
        setValue(next);
        setState('ready');
      }
    } catch {
      if (active.current === request) setState('error');
    } finally {
      clearTimeout(timeout);
      if (active.current === request) active.current = null;
    }
  }, [apiBase, auth, path, parse]);
  useEffect(() => {
    setValue(undefined);
    void reload();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [reload]);
  return { value, setValue, state, reload };
}

const parseSponsors = (data: any): SponsorItem[] | undefined =>
  Array.isArray(data.sponsors) && data.sponsors.every((row: any) => row &&
    typeof row.id === 'string' && typeof row.name === 'string' && typeof row.tier === 'string')
    ? data.sponsors : undefined;

const parseInquiries = (data: any): SponsorInquiry[] | undefined =>
  Array.isArray(data.inquiries) && data.inquiries.every((row: any) => row &&
    typeof row.id === 'string' && typeof row.name === 'string' && typeof row.email === 'string' &&
    typeof row.message === 'string' && typeof row.created_at === 'string' &&
    [row.organization, row.phone, row.sponsorship_tier].every(field => field == null || typeof field === 'string'))
    ? data.inquiries : undefined;

const parseCategories = (data: any): boolean | undefined => {
  const value = data.config?.show_partnership_categories_with_sponsors;
  return typeof value === 'boolean' ? value : undefined;
};

export default function AdminSponsorsPanel({ apiBase, token }: { apiBase: string; token?: string | null }) {
  const [form, setForm] = useState<SponsorForm>(blank());
  const originalWindow = useRef<{ from: string | null; until: string | null }>({ from: null, until: null });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const deletePending = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const categoryWrite = useRef<AbortController | null>(null);
  const [savingCategories, setSavingCategories] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [exportingTalent, setExportingTalent] = useState(false);

  const auth = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);
  const sponsorRead = useSponsorRead(apiBase, auth, '/api/admin/sponsors', parseSponsors);
  const inquiryRead = useSponsorRead(apiBase, auth, '/api/admin/sponsor-inquiries', parseInquiries);
  const categoryRead = useSponsorRead(apiBase, auth, '/api/admin/config', parseCategories);
  const sponsors = sponsorRead.value ?? [];
  const inquiries = inquiryRead.value ?? [];
  const sponsorsReady = sponsorRead.state === 'ready';

  useEffect(() => {
    setSavingCategories(false);
    return () => {
      categoryWrite.current?.abort();
      categoryWrite.current = null;
    };
  }, [apiBase, auth]);


  const input: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 9px',
    border: '1px solid #CBD5E1',
    borderRadius: 6,
    fontSize: 12,
    background: '#fff',
  };

  const field: React.CSSProperties = {
    display: 'grid',
    gap: 4,
    minWidth: 0,
    fontSize: 10.5,
    fontWeight: 700,
    color: '#475569',
  };

  const change = (key: keyof SponsorForm, value: any) => setForm((current) => ({ ...current, [key]: value }));

  const reset = () => {
    originalWindow.current = { from: null, until: null };
    setForm(blank());
    setEditingId(null);
    setOpen(false);
  };

  const edit = (sponsor: SponsorItem) => {
    const { id, ...data } = sponsor;
    setEditingId(id);
    originalWindow.current = { from: data.published_from ?? null, until: data.published_until ?? null };
    setForm({
      ...blank(),
      ...data,
      published_from: toIstDateTimeLocal(data.published_from),
      published_until: toIstDateTimeLocal(data.published_until),
    } as SponsorForm);
    setOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (!sponsorsReady || saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload = {
        ...form,
        subtitle: form.subtitle || '',
        category: form.category || 'partner',
        featured_message: form.featured_message || '',
        published_from: publicationDate(form.published_from, originalWindow.current.from),
        published_until: publicationDate(form.published_until, originalWindow.current.until),
      };
      const response = await fetch(`${apiBase}/api/admin/sponsors${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save sponsor.');
      sponsorRead.setValue(current => editingId ? (current ?? []).map(s => s.id === editingId ? data.sponsor : s) : [...(current ?? []), data.sponsor]);
      setMessage({ type: 'success', text: `Sponsor saved (${publicationStatus(data.sponsor)}).` });
      reset();
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Unable to save sponsor.' });
    } finally {
      setSaving(false);
    }
  };

  const update = async (sponsor: SponsorItem, changes: Record<string, unknown>) => {
    if (!sponsorsReady) return;
    try {
      const response = await fetch(`${apiBase}/api/admin/sponsors/${sponsor.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth}`,
        },
        body: JSON.stringify(changes),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to update sponsor.');
      sponsorRead.setValue(current => (current ?? []).map(item => item.id === sponsor.id ? data.sponsor : item));
      setMessage({ type: 'success', text: 'Sponsor status updated successfully.' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Unable to update sponsor.' });
    }
  };

  const remove = async (id: string) => {
    if (!sponsorsReady || deletePending.current || !confirm('Remove this sponsor record permanently?')) return;
    deletePending.current = true;
    setDeleting(true);
    setMessage(null);
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch(`${apiBase}/api/admin/sponsors/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${auth}` },
        signal: request.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true) throw new Error('Removal not confirmed');
      sponsorRead.setValue(current => (current ?? []).filter(item => item.id !== id));
      setMessage({ type: 'success', text: 'Sponsor removed.' });
    } catch {
      setMessage({ type: 'error', text: 'Couldn’t confirm sponsor removal. Reload the list before trying again.' });
    } finally {
      clearTimeout(timeout);
      deletePending.current = false;
      setDeleting(false);
    }
  };

  const setCategories = async (enabled: boolean) => {
    if (categoryRead.state !== 'ready' || categoryRead.value === undefined || categoryWrite.current) return;
    const request = new AbortController();
    categoryWrite.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setSavingCategories(true);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH', signal: request.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: JSON.stringify({ show_partnership_categories_with_sponsors: enabled }),
      });
      const data = await response.json();
      if (categoryWrite.current !== request) return;
      if (!response.ok || data?.success !== true || parseCategories(data) !== enabled) throw new Error('Unconfirmed setting');
      categoryRead.setValue(enabled);
      setMessage({ type: 'success', text: 'Partnership categories display preference saved.' });
    } catch {
      if (categoryWrite.current === request) {
        setMessage({ type: 'error', text: 'Couldn’t confirm the partnership display preference. Checking the saved setting.' });
        void categoryRead.reload();
      }
    } finally {
      clearTimeout(timeout);
      if (categoryWrite.current === request) {
        categoryWrite.current = null;
        setSavingCategories(false);
      }
    }
  };

  const handleExportTalent = async () => {
    if (!auth) return;
    setExportingTalent(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/export/sponsor-talent/csv`, {
        headers: { Authorization: `Bearer ${auth}` },
      });
      if (!res.ok) throw new Error('Talent export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vayuthon_2026_talent_directory.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert('Failed to export talent directory: ' + e.message);
    } finally {
      setExportingTalent(false);
    }
  };


  return (
    <div className="dashboard-workspace">
      {message && <p role={message.type === 'error' ? 'alert' : 'status'} className="dashboard-alert">{message.text}</p>}

      {/* Top action row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <p className="dashboard-panel-copy" style={{ margin: 0 }}>
          Manage official sponsor brands, tier recognition, and website publication status.
        </p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className="btn-builder-white"
            onClick={handleExportTalent}
            disabled={exportingTalent}
            style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 14px' }}
          >
            <span>⬇</span>
            <span>{exportingTalent ? 'Exporting...' : 'Export Talent CSV'}</span>
          </button>
          <button
            type="button"
            className="btn-builder-orange"
            disabled={!sponsorsReady}
            onClick={() => {
              reset();
              setOpen(true);
            }}
            style={{ border: 0, cursor: 'pointer', padding: '8px 16px', fontWeight: 800 }}
          >
            + Add Sponsor
          </button>
        </div>
      </div>

      {/* Option toggle */}
      {categoryRead.state === 'loading' ? <p role="status">Loading partnership display preference…</p> :
        categoryRead.state === 'error' ? (
          <div role="alert">
            <p>Couldn’t load the partnership display preference.</p>
            <button type="button" className="btn-builder-white" onClick={() => void categoryRead.reload()}>Retry display preference</button>
          </div>
        ) : (
      <label
        style={{
          ...field,
          padding: 13,
          border: '1px solid #CBD5E1',
          borderRadius: 10,
          background: '#F8FAFC',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          cursor: 'pointer',
          marginBottom: 16,
        }}
      >
        <input type="checkbox" checked={categoryRead.value === true} disabled={savingCategories} onChange={(event) => setCategories(event.target.checked)} />
        <span>
          <strong style={{ color: '#0B0F19' }}>Keep partnership opportunity cards with confirmed sponsors</strong>
          <br />
          <span style={{ fontWeight: 500 }}>
            Off by default: opportunity cards are shown when no sponsors are published, or alongside confirmed sponsors when checked.
          </span>
        </span>
      </label>
      )}

      {/* Add / Edit Form Modal */}
      {open && (
        <form onSubmit={submit} className="dashboard-panel" style={{ padding: 18, marginBottom: 20 }}>
          <div className="dashboard-eyebrow">// {editingId ? 'EDIT SPONSOR' : 'NEW SPONSOR'}</div>
          <h2 className="dashboard-panel-title">{editingId ? form.name : 'Sponsor details'}</h2>
          <p className="dashboard-panel-copy">
            Confirmed and approved sponsors appear live on the homepage and sponsors directory.
          </p>

          <div className="dashboard-form-grid" style={{ marginTop: 16 }}>
            <label style={field}>
              Sponsor name *
              <input required style={input} value={form.name} onChange={(e) => change('name', e.target.value)} placeholder="e.g. Chalapathi University" />
            </label>

            <label style={field}>
              Tier *
              <select style={input} value={form.tier} onChange={(e) => change('tier', e.target.value)}>
                {(['title', 'platinum', 'diamond', 'gold', 'silver', 'associate', 'technology', 'prize', 'hardware', 'knowledge', 'community', 'partner'] as Tier[]).map((tier) => (
                  <option key={tier} value={tier}>
                    {tier.replace('-', ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </label>

            <label style={field}>
              Contribution category
              <input style={input} value={form.category || ''} onChange={(e) => change('category', e.target.value)} placeholder="e.g. venue partner, cloud, hardware" />
            </label>

            <label style={field}>
              Display priority
              <input style={input} type="number" min="0" value={form.display_order} onChange={(e) => change('display_order', Number(e.target.value))} />
            </label>

            <label style={{ ...field, gridColumn: '1 / -1' }}>
              Short approved description
              <input style={input} value={form.subtitle || ''} onChange={(e) => change('subtitle', e.target.value)} placeholder="e.g. Official Venue Partner — Mothadaka, Guntur" />
            </label>

            <label style={field}>
              Logo URL or site asset path
              <input style={input} value={form.logo_url || ''} onChange={(e) => change('logo_url', e.target.value)} placeholder="https://… or /assets/logo.svg" />
            </label>

            <label style={field}>
              Official website
              <input style={input} type="url" value={form.website_url || ''} onChange={(e) => change('website_url', e.target.value)} placeholder="https://…" />
            </label>

            <label style={field}>
              Featured banner artwork
              <input style={input} value={form.banner_url || ''} onChange={(e) => change('banner_url', e.target.value)} placeholder="https://… or /assets/banner.jpg" />
            </label>

            <label style={field}>
              Featured message
              <input style={input} value={form.featured_message || ''} onChange={(e) => change('featured_message', e.target.value)} />
            </label>

            <label style={field}>
              Offer / resource URL
              <input style={input} type="url" value={form.offer_url || ''} onChange={(e) => change('offer_url', e.target.value)} placeholder="https://…" />
            </label>

            <label style={field}>
              Offer CTA label
              <input style={input} value={form.offer_label || ''} onChange={(e) => change('offer_label', e.target.value)} placeholder="Explore resource" />
            </label>

            <label style={field}>
              Confirmed squad benefit claim URL
              <input style={input} type="url" value={form.benefit_claim_url || ''} onChange={(e) => change('benefit_claim_url', e.target.value)} placeholder="https://…" />
            </label>

            <label style={{ ...field, gridColumn: '1 / -1' }}>
              Offer description
              <textarea style={{ ...input, minHeight: 70 }} value={form.offer_description || ''} onChange={(e) => change('offer_description', e.target.value)} />
            </label>

            <label style={{ ...field, gridColumn: '1 / -1' }}>
              Eligibility / redemption instructions
              <textarea style={{ ...input, minHeight: 70 }} value={form.offer_instructions || ''} onChange={(e) => change('offer_instructions', e.target.value)} />
            </label>

            <label style={field}>
              Publication start (IST)
              <input style={input} type="datetime-local" value={form.published_from || ''} onChange={(e) => change('published_from', e.target.value)} />
            </label>

            <label style={field}>
              Publication end (IST)
              <input style={input} type="datetime-local" value={form.published_until || ''} onChange={(e) => change('published_until', e.target.value)} />
            </label>
          </div>

          <fieldset style={{ border: '1px solid #E2E8F0', borderRadius: 8, padding: '12px 14px', margin: '16px 0 0', display: 'flex', flexWrap: 'wrap', gap: 18, background: '#F8FAFC' }}>
            <legend style={{ fontSize: 11, fontWeight: 800, color: '#334155', padding: '0 6px' }}>PUBLICATION & VISIBILITY</legend>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!form.is_active} onChange={(e) => change('is_active', e.target.checked)} />
              <span>Active</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!form.is_confirmed} onChange={(e) => change('is_confirmed', e.target.checked)} />
              <span>Confirmed Partner</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!form.is_approved} onChange={(e) => change('is_approved', e.target.checked)} />
              <span>Approved for Public Site</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!form.is_featured} onChange={(e) => change('is_featured', e.target.checked)} />
              <span>Featured Banner</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!form.offer_is_approved} onChange={(e) => change('offer_is_approved', e.target.checked)} />
              <span>Offer Approved</span>
            </label>
          </fieldset>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
            <button type="button" className="btn-builder-white" onClick={reset}>
              Cancel
            </button>
            <button type="submit" className="btn-builder-orange" disabled={saving || !sponsorsReady} style={{ border: 0, cursor: saving ? 'wait' : 'pointer' }}>
              {saving ? 'Saving…' : editingId ? 'Save Sponsor' : 'Save & Publish'}
            </button>
          </div>
        </form>
      )}

      {/* Sponsor Records List */}
      {sponsorRead.state === 'loading' ? (
        <DashboardLoader>Loading sponsor records…</DashboardLoader>
      ) : sponsorRead.state === 'error' ? (
        <div role="alert">
          <p>Couldn’t load sponsor records.</p>
          <button type="button" className="btn-builder-white" onClick={() => void sponsorRead.reload()}>Retry sponsor records</button>
        </div>
      ) : (
          <div className="dashboard-list-stack">
            {sponsors.length === 0 ? (
              <p className="dashboard-empty">No sponsor records. Add a sponsor when an organization is ready for review.</p>
            ) : (
              sponsors.map((sponsor) => {
                const status = publicationStatus(sponsor);
                return (
                  <article key={sponsor.id} className="dashboard-list-card">
                    <div className="dashboard-list-card-copy">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{sponsor.name}</strong>
                        {status === 'Live on Site' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#DCFCE7', color: '#166534', border: '1px solid #BBF7D0', padding: '2px 8px', borderRadius: 4, fontWeight: 700, fontSize: 11 }}>
                            🟢 Live on Site
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#F1F5F9', color: '#64748B', border: '1px solid #E2E8F0', padding: '2px 8px', borderRadius: 4, fontWeight: 600, fontSize: 11 }}>
                            {status}
                          </span>
                        )}
                      </div>
                      <span style={{ color: '#475569', fontSize: 12 }}>
                        {sponsor.tier.toUpperCase()} · {sponsor.category || 'partner'} {sponsor.subtitle ? `· ${sponsor.subtitle}` : ''}
                      </span>
                      <span>{sponsor.offer_url ? (sponsor.offer_is_approved ? 'Approved offer' : 'Offer awaiting approval') : 'No offer'}</span>
                    </div>

                    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button type="button" className="btn-builder-white" onClick={() => edit(sponsor)}>
                        Edit
                      </button>

                      {status !== 'Draft' ? (
                        <button
                          type="button"
                          className="btn-builder-white"
                          onClick={() => update(sponsor, { is_active: false })}
                          title="Hide from public site"
                        >
                          Unpublish
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-builder"
                          style={{ background: '#16A34A', color: '#FFFFFF', border: 'none', padding: '6px 14px', borderRadius: 6, fontSize: 12, fontWeight: 800, cursor: 'pointer' }}
                          onClick={() => update(sponsor, { is_active: true, is_confirmed: true, is_approved: true })}
                          title="Enable publication according to the sponsor's publication dates"
                        >
                          ✓ Enable Publication
                        </button>
                      )}

                      <button type="button" className="btn-builder-white" disabled={deleting} onClick={() => remove(sponsor.id)}>
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
      )}

          <section className="dashboard-panel" style={{ marginTop: 22, padding: 18 }}>
            <div className="dashboard-eyebrow">// SPONSORSHIP INQUIRIES</div>
            <h2 className="dashboard-panel-title">Incoming leads{inquiryRead.state === 'ready' ? ` (${inquiries.length})` : ''}</h2>
            <p className="dashboard-panel-copy">Submitted sponsorship requests are visible only to administrators.</p>
            <div className="dashboard-list-stack" style={{ marginTop: 14 }}>
              {inquiryRead.state === 'loading' ? <DashboardLoader>Loading sponsorship inquiries…</DashboardLoader> :
                inquiryRead.state === 'error' ? (
                  <div role="alert">
                    <p>Couldn’t load sponsorship inquiries.</p>
                    <button type="button" className="btn-builder-white" onClick={() => void inquiryRead.reload()}>Retry sponsorship inquiries</button>
                  </div>
                ) : inquiries.length === 0 ? (
                <p className="dashboard-empty">No sponsorship inquiries yet.</p>
              ) : (
                inquiries.map((inquiry) => (
                  <article key={inquiry.id} className="dashboard-list-card">
                    <div className="dashboard-list-card-copy">
                      <strong>
                        {inquiry.organization || 'Independent inquiry'} · {inquiry.sponsorship_tier || 'custom'}
                      </strong>
                      <span>
                        {inquiry.name} · <a href={`mailto:${inquiry.email}`}>{inquiry.email}</a>
                        {inquiry.phone ? (
                          <>
                            {' '}
                            · <a href={`tel:${inquiry.phone}`}>{inquiry.phone}</a>
                          </>
                        ) : null}
                      </span>
                      <span style={{ whiteSpace: 'pre-wrap' }}>{inquiry.message}</span>
                      <span>Received {new Date(inquiry.created_at).toLocaleString()}</span>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
    </div>
  );
}
