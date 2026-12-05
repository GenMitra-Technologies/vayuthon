import DashboardLoader from '../../DashboardLoader';
import ActionDialog from '../../ActionDialog';
import React, { useEffect, useState } from 'react';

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
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [updatingCouponId, setUpdatingCouponId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coupons`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load coupons.');
      setCoupons(data.coupons || []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load coupons.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [apiBase, token]);

  const update = (key: keyof typeof emptyForm, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setCreateError('');
    setMessage('');
    try {
      const body = {
        ...form,
        discount_value: Number(form.discount_value),
        max_redemptions: form.max_redemptions ? Number(form.max_redemptions) : null,
        eligible_email: form.eligible_email || null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      };
      const response = await fetch(`${apiBase}/api/admin/coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not create coupon.');
      setMessage(`Coupon ${data.coupon.code} created.`);
      setForm(emptyForm);
      setCreateOpen(false);
      await load();
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Could not create coupon.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (coupon: Coupon) => {
    if (updatingCouponId) return;
    setUpdatingCouponId(coupon.id);
    setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/admin/coupons/${coupon.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ is_active: !coupon.is_active }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update coupon.');
      setMessage(`Coupon ${coupon.code} ${coupon.is_active ? 'disabled' : 'enabled'}.`);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update coupon.');
    } finally {
      setUpdatingCouponId(null);
    }
  };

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
                <span className="admin-coupon-field-title">Expiration date<span className="admin-coupon-optional">Optional</span></span>
                <input type="datetime-local" value={form.expires_at} onChange={(event) => update('expires_at', event.target.value)} />
              </label>
              <label className="admin-coupon-field admin-coupon-note-field">
                <span className="admin-coupon-field-title">Internal note<span className="admin-coupon-optional">Optional</span></span>
                <input maxLength={300} value={form.admin_note} onChange={(event) => update('admin_note', event.target.value)} placeholder="For admin reference" />
              </label>
            </div>

            <div className="dashboard-form-actions">
              <button className="btn-builder-white" type="button" disabled={saving} onClick={() => setCreateOpen(false)}>Cancel</button>
              <button className="btn-builder-orange" type="submit" disabled={saving}>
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
            <button className="btn-builder-orange" type="button" aria-haspopup="dialog" onClick={() => { setCreateError(''); setCreateOpen(true); }}>Issue coupon</button>
          </div>
        </header>

        {loading && <DashboardLoader>Loading coupons…</DashboardLoader>}
        {loadError && (
          <div>
            <p className="dashboard-alert" role="alert">{loadError}</p>
            <button type="button" className="btn-builder-white" onClick={() => void load()}>Try again</button>
          </div>
        )}
        {!loading && !loadError && (coupons.length === 0 ? (
          <p className="dashboard-empty">No coupons have been issued yet.</p>
        ) : (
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
                  <button className="admin-coupon-toggle" type="button" disabled={updatingCouponId !== null} onClick={() => toggle(coupon)}>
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
