import React, { useEffect, useState } from 'react';

interface OnboarderDeskProps {
  apiBase: string;
  token: string | null;
}

interface SpotRegistrationConfig {
  enabled: boolean;
  fee: number;
  currency: string;
  minTeamSize: number;
  maxTeamSize: number;
  paymentMode: 'portal' | 'cash' | 'both';
}

export default function OnboarderDesk({ apiBase, token }: OnboarderDeskProps) {
  const [config, setConfig] = useState<SpotRegistrationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [captain, setCaptain] = useState({ fullName: '', email: '', phone: '', organization: '', password: '' });
  const [cashOrderId, setCashOrderId] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!token) {
        if (active) {
          setError('Your session has expired. Sign in again to use on-site registration.');
          setLoading(false);
        }
        return;
      }
      try {
        const response = await fetch(`${apiBase}/api/onboarder/config`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load on-site registration settings.');
        if (active) setConfig(data.spotRegistration);
      } catch (err: any) {
        if (active) setError(err.message || 'Unable to load on-site registration settings.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [apiBase, token]);

  if (loading) {
    return <section className="dashboard-panel"><p className="dashboard-panel-copy">Loading on-site registration settings…</p></section>;
  }

  if (error) {
    return <section className="dashboard-panel"><h1 className="dashboard-panel-title">On-site registration unavailable</h1><p className="dashboard-panel-copy">{error}</p></section>;
  }

  if (!config?.enabled) {
    return (
      <section className="dashboard-panel">
        <div className="dashboard-eyebrow">// ON-SITE REGISTRATION</div>
        <h1 className="dashboard-panel-title">Spot registration is closed</h1>
        <p className="dashboard-panel-copy">An administrator must enable on-site registration in Event Config before you can add squads after public registration closes.</p>
      </section>
    );
  }

  const createCaptain = async (event: React.FormEvent) => {
    event.preventDefault(); setSubmitting(true); setError(null); setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/captains`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(captain) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to create captain account.');
      setNotice(`Captain account created for ${captain.email}. Ask them to sign in and complete the squad registration themselves.`);
      setCaptain({ fullName: '', email: '', phone: '', organization: '', password: '' });
    } catch (err: any) { setError(err.message || 'Unable to create captain account.'); } finally { setSubmitting(false); }
  };

  const confirmCash = async (event: React.FormEvent) => {
    event.preventDefault(); setSubmitting(true); setError(null); setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/cash-payments/${encodeURIComponent(cashOrderId.trim())}/confirm`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to confirm cash payment.');
      setNotice(data.message); setCashOrderId('');
    } catch (err: any) { setError(err.message || 'Unable to confirm cash payment.'); } finally { setSubmitting(false); }
  };

  return (
    <div style={{ display: 'grid', gap: '18px' }}>
      <section className="dashboard-panel">
        <div className="dashboard-eyebrow">// ON-SITE REGISTRATION</div>
        <h1 className="dashboard-panel-title">Provision a walk-in captain</h1>
        <p className="dashboard-panel-copy">Create only the captain’s account here. The captain signs in, enters their own squad roster, selects the allowed payment method, and accepts the authorization personally.</p>
        <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <span className="dashboard-status-pill dashboard-status-success">OPEN NOW</span>
          <span className="dashboard-status-pill">{config.currency === 'INR' ? '₹' : `${config.currency} `}{config.fee} / squad</span>
          <span className="dashboard-status-pill">{config.minTeamSize}–{config.maxTeamSize} builders</span>
          <span className="dashboard-status-pill">{config.paymentMode === 'both' ? 'PORTAL OR CASH' : config.paymentMode === 'cash' ? 'CASH ONLY' : 'PORTAL ONLY'}</span>
        </div>
      </section>
      {error && <section className="dashboard-panel" style={{ borderColor: '#FCA5A5' }}><p className="dashboard-panel-copy" style={{ color: '#B91C1C' }}>{error}</p></section>}
      {notice && <section className="dashboard-panel" style={{ borderColor: '#86EFAC' }}><p className="dashboard-panel-copy" style={{ color: '#15803D' }}>{notice}</p></section>}
      <form className="dashboard-panel" onSubmit={createCaptain} style={{ display: 'grid', gap: '13px' }}>
        <div className="dashboard-eyebrow">// CAPTAIN ACCOUNT</div>
        <h2 className="dashboard-panel-title">Create captain access</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          {([['fullName', 'Captain full name', 'text'], ['email', 'Email address', 'email'], ['phone', 'Phone number', 'tel'], ['organization', 'College / organization', 'text'], ['password', 'Temporary password', 'password']] as const).map(([field, label, type]) => <label key={field} className="form-label">{label}<input required={field !== 'phone' && field !== 'organization'} minLength={field === 'password' ? 8 : undefined} type={type} className="form-input" value={captain[field]} onChange={(event) => setCaptain({ ...captain, [field]: event.target.value })} /></label>)}
        </div>
        <button className="btn-builder-orange" type="submit" disabled={submitting} style={{ justifySelf: 'start', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer' }}>{submitting ? 'Creating…' : 'Create captain account →'}</button>
      </form>
      {config.paymentMode !== 'portal' && <form className="dashboard-panel" onSubmit={confirmCash} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: '12px' }}>
        <div style={{ flex: '1 1 260px' }}><div className="dashboard-eyebrow">// CASH CONFIRMATION</div><h2 className="dashboard-panel-title">Confirm cash received</h2><label className="form-label">Cash receipt reference<input required className="form-input" placeholder="cash_…" value={cashOrderId} onChange={(event) => setCashOrderId(event.target.value)} /></label></div>
        <button className="btn-builder" type="submit" disabled={submitting} style={{ cursor: submitting ? 'not-allowed' : 'pointer' }}>Confirm payment</button>
      </form>}
    </div>
  );
}
