import { parseIstDateTimeLocal } from './ist-date-time';
import DashboardLoader from '../../DashboardLoader';
import ActionDialog from '../../ActionDialog';
import React, { useEffect, useRef, useState } from 'react';

type Coupon = {
  id: string;
  code: string;
  discount_type: 'fixed' | 'percent';
  discount_value: number;
  eligibility: 'anyone' | 'email';
  eligible_email?: string;
  max_redemptions?: number;
  is_active: boolean;
  discount_coupon_redemptions?: Array<{ status: string }>;
  admin_note?: string;
};

function isCoupon(value: unknown): value is Coupon {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string' && !!row.id && typeof row.code === 'string' &&
    (row.discount_type === 'fixed' || row.discount_type === 'percent') &&
    Number.isFinite(row.discount_value) &&
    (row.eligibility === 'anyone' || row.eligibility === 'email') &&
    typeof row.is_active === 'boolean' &&
    (row.discount_coupon_redemptions == null || (Array.isArray(row.discount_coupon_redemptions) &&
      row.discount_coupon_redemptions.every(item => item && typeof item.status === 'string')));
}

const emptyForm = {
  code: '',
  discount_type: 'fixed',
  discount_value: '100',
  eligibility: 'anyone',
  eligible_email: '',
  max_redemptions: '',
  expires_at: '',
  admin_note: '',
};

export default function AdminCouponsPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const read = useRef<AbortController | null>(null);
  const write = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [updatingCouponId, setUpdatingCouponId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    if (read.current || write.current) return;
    const request = new AbortController();
    read.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coupons`, {
        headers: { Authorization: `Bearer ${token}` }, signal: request.signal, cache: 'no-store',
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.coupons) ||
        !data.coupons.every(isCoupon)) {
        throw new Error(data?.error || 'Could not load coupons.');
      }
      if (read.current !== request) return;
      setCoupons(data.coupons);
      setHasSnapshot(true);
    } catch (error) {
      if (read.current === request) {
        setLoadError(error instanceof Error && !request.signal.aborted ? error.message : 'Could not load coupons.');
      }
    } finally {
      clearTimeout(timeout);
      if (read.current === request) {
        read.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setCoupons([]);
    setHasSnapshot(false);
    setSaving(false);
    setUpdatingCouponId(null);
    setCreateOpen(false);
    setMessage('');
    void load();
    return () => {
      read.current?.abort();
      read.current = null;
      write.current?.abort();
      write.current = null;
    };
  }, [apiBase, token]);

  const actionsDisabled = !hasSnapshot || loading || Boolean(loadError) || saving || Boolean(updatingCouponId);
  const update = (key: keyof typeof emptyForm, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const saveCoupon = async (
    path: string, method: 'POST' | 'PATCH', body: Record<string, unknown>, existing?: Coupon,
  ) => {
    if (actionsDisabled || write.current || read.current) return;
    const request = new AbortController();
    write.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    let refresh = false;
    if (existing) setUpdatingCouponId(existing.id);
    else { setSaving(true); setCreateError(''); }
    setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coupons${path}`, {
        method, signal: request.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (write.current !== request) return;
      const result: unknown = data?.coupon;
      if (!response.ok || data?.success !== true || !isCoupon(result) ||
        (existing ? result.id !== existing.id || result.is_active !== body.is_active :
          result.code !== String(body.code).trim().toUpperCase())) {
        throw new Error(data?.error || 'Could not confirm the coupon change.');
      }
      if (existing) {
        setCoupons(list => list.map(row => row.id === existing.id ? {
          ...row, ...result, discount_coupon_redemptions: result.discount_coupon_redemptions ?? row.discount_coupon_redemptions,
        } : row));
        setMessage(`Coupon ${result.code} ${result.is_active ? 'enabled' : 'disabled'}.`);
      } else {
        setCoupons(list => [result, ...list.filter(row => row.id !== result.id)]);
        setMessage(`Coupon ${result.code} created.`);
        setForm(emptyForm);
        setCreateOpen(false);
      }
      refresh = true;
    } catch (error) {
      if (write.current === request) {
        const message = error instanceof Error && !request.signal.aborted ? error.message : 'Could not confirm the coupon change.';
        if (existing) setMessage(message);
        else setCreateError(message);
        refresh = true;
      }
    } finally {
      clearTimeout(timeout);
      if (write.current === request) {
        write.current = null;
        setSaving(false);
        setUpdatingCouponId(null);
        if (refresh) void load();
      }
    }
  };

  const submit = (event: React.SubmitEvent) => {
    event.preventDefault();
    if (actionsDisabled) return;
    const expiration = form.expires_at ? parseIstDateTimeLocal(form.expires_at) : null;
    if (form.expires_at && !expiration) {
      setCreateError('Enter a valid expiration date.');
      return;
    }
    void saveCoupon('', 'POST', {
      ...form,
      discount_value: Number(form.discount_value),
      max_redemptions: form.max_redemptions ? Number(form.max_redemptions) : null,
      eligible_email: form.eligible_email || null,
      expires_at: expiration,
    });
  };

  const toggle = (coupon: Coupon) =>
    saveCoupon(`/${encodeURIComponent(coupon.id)}`, 'PATCH', { is_active: !coupon.is_active }, coupon);

  return (
    <div className="admin-coupons-page">
      {message && <p className="admin-coupon-message" role="status">{message}</p>}

      {createOpen && (
        <ActionDialog
          title="Issue a squad coupon"
          description="Coupons apply to public squad checkout. A reservation expires after 30 minutes and counts as redeemed once payment succeeds."
          maxWidth="780px"
          busy={saving}
          onClose={() => setCreateOpen(false)}
        >
          {createError && <p className="dashboard-alert" role="alert">{createError}</p>}
          <form onSubmit={submit} className="dashboard-form">
            <div className="admin-coupon-form-grid">
              <label className="admin-coupon-field">
                Coupon code
                <input data-dialog-initial-focus required maxLength={40} value={form.code} onChange={(event) => update('code', event.target.value.toUpperCase())} placeholder="e.g. VAYU100" />
              </label>
              <label className="admin-coupon-field">
                Discount type
                <select value={form.discount_type} onChange={(event) => update('discount_type', event.target.value)}>
                  <option value="fixed">Fixed amount (₹)</option>
                  <option value="percent">Percentage (%)</option>
                </select>
              </label>
              <label className="admin-coupon-field">
                Discount value {form.discount_type === 'fixed' ? '(₹)' : '(%)'}
                <input required type="number" min="0.01" max={form.discount_type === 'percent' ? 100 : undefined} step="0.01" value={form.discount_value} onChange={(event) => update('discount_value', event.target.value)} />
              </label>
              <label className="admin-coupon-field">
                Who can use it?
                <select value={form.eligibility} onChange={(event) => update('eligibility', event.target.value)}>
                  <option value="anyone">Anyone with the code</option>
                  <option value="email">Specific captain email</option>
                </select>
              </label>
              {form.eligibility === 'email' && (
                <label className="admin-coupon-field">
                  Eligible captain email
                  <input required type="email" value={form.eligible_email} onChange={(event) => update('eligible_email', event.target.value)} placeholder="captain@example.com" />
                </label>
              )}
              <label className="admin-coupon-field">
                <span className="admin-coupon-field-title">Maximum redemptions<span className="admin-coupon-optional">Optional</span></span>
                <input type="number" min="1" step="1" value={form.max_redemptions} onChange={(event) => update('max_redemptions', event.target.value)} placeholder="No limit" />
              </label>
              <label className="admin-coupon-field">
                <span className="admin-coupon-field-title">Expiration date (IST)<span className="admin-coupon-optional">Optional</span></span>
                <input type="datetime-local" value={form.expires_at} onChange={(event) => update('expires_at', event.target.value)} />
              </label>
              <label className="admin-coupon-field admin-coupon-note-field">
                <span className="admin-coupon-field-title">Internal note<span className="admin-coupon-optional">Optional</span></span>
                <input maxLength={300} value={form.admin_note} onChange={(event) => update('admin_note', event.target.value)} placeholder="For admin reference" />
              </label>
            </div>

            <div className="dashboard-form-actions">
              <button className="btn-builder-white" type="button" disabled={saving} onClick={() => setCreateOpen(false)}>Cancel</button>
              <button className="btn-builder-orange" type="submit" disabled={actionsDisabled}>
                {saving ? 'Creating coupon…' : 'Create coupon'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}

      <section className="admin-coupon-card admin-coupon-list-card">
        <header className="admin-coupon-list-heading">
          <div>
            <div className="dashboard-eyebrow">// ISSUED COUPONS</div>
            <h2 className="dashboard-panel-title">Coupon list</h2>
          </div>
          <div className="dashboard-form-actions">
            {!loading && !loadError && <span className="admin-coupon-count">{coupons.length} total</span>}
            <button className="btn-builder-orange" type="button" aria-haspopup="dialog" aria-disabled={actionsDisabled} onClick={() => { if (actionsDisabled || write.current) return; setCreateError(''); setCreateOpen(true); }}>Issue coupon</button>
          </div>
        </header>

        {loading && <DashboardLoader>Loading coupons…</DashboardLoader>}
        {loadError && (
          <div>
            <p className="dashboard-alert" role="alert">{loadError}</p>
            <button type="button" className="btn-builder-white" onClick={() => void load()}>Try again</button>
          </div>
        )}
        {hasSnapshot && (coupons.length === 0 ? (!loading && !loadError && (
          <p className="dashboard-empty">No coupons have been issued yet.</p>
        )) : (
          <div className="admin-coupon-list">
            {coupons.map((coupon) => {
              const redeemed = coupon.discount_coupon_redemptions?.filter((item) => item.status === 'redeemed').length || 0;
              const reserved = coupon.discount_coupon_redemptions?.filter((item) => item.status === 'reserved').length || 0;
              return (
                <article className="admin-coupon-row" key={coupon.id}>
                  <div className="admin-coupon-row-main">
                    <div className="admin-coupon-row-title">
                      <strong>{coupon.code}</strong>
                      <span className={`admin-coupon-status${coupon.is_active ? ' is-active' : ''}`}>{coupon.is_active ? 'Active' : 'Disabled'}</span>
                    </div>
                    <p>
                      {coupon.discount_type === 'fixed' ? `₹${coupon.discount_value}` : `${coupon.discount_value}%`}
                      {' · '}
                      {coupon.eligibility === 'email' ? coupon.eligible_email : 'Anyone with the code'}
                    </p>
                    {coupon.is_active && coupon.discount_type === 'percent' && Number(coupon.discount_value) >= 100 && <p role="alert" style={{ color: '#B91C1C', fontWeight: 800, margin: '6px 0' }}>Can provide free registration on either plan</p>}
                    {coupon.is_active && coupon.discount_type === 'fixed' && Number(coupon.discount_value) >= 1199 && <p role="alert" style={{ color: '#B91C1C', fontWeight: 800, margin: '6px 0' }}>Can provide free Team Pass + Meals registration</p>}
                    {coupon.is_active && coupon.discount_type === 'fixed' && Number(coupon.discount_value) >= 499 && Number(coupon.discount_value) < 1199 && <p role="alert" style={{ color: '#B91C1C', fontWeight: 800, margin: '6px 0' }}>Can provide free Team Pass registration</p>}
                    <div className="admin-coupon-row-meta">
                      <span>{redeemed} redeemed</span>
                      <span>{reserved} reserved</span>
                      {coupon.max_redemptions && <span>Limit {coupon.max_redemptions}</span>}
                      {coupon.admin_note && <span className="admin-coupon-admin-note">{coupon.admin_note}</span>}
                    </div>
                  </div>
                  <button className="admin-coupon-toggle" type="button" disabled={actionsDisabled} onClick={() => toggle(coupon)}>
                    {updatingCouponId === coupon.id ? 'Updating…' : coupon.is_active ? 'Disable coupon' : 'Enable coupon'}
                  </button>
                </article>
              );
            })}
          </div>
        ))}
      </section>
    </div>
  );
}
