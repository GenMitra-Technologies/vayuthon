import DashboardLoader from '../DashboardLoader';
import React, { useEffect, useState } from 'react';

interface OnboarderDeskProps {
  apiBase: string;
  token: string | null;
}

interface SpotRegistrationConfig {
  enabled: boolean;
  plans: { id: string; name: string; price: number }[];
  currency: string;
  minTeamSize: number;
  maxTeamSize: number;
  paymentMode: 'portal' | 'cash' | 'both';
}

export default function OnboarderDesk({ apiBase, token }: OnboarderDeskProps) {
  const [config, setConfig] = useState<SpotRegistrationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configAttempt, setConfigAttempt] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [captain, setCaptain] = useState({ fullName: '', email: '', phone: '', organization: '', password: '' });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setConfigError(null);
    const load = async () => {
      if (!token) {
        setConfigError('Your session has expired. Sign in again to use on-site registration.');
        setLoading(false);
        return;
      }
      try {
        const response = await fetch(`${apiBase}/api/onboarder/config`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.spotRegistration?.enabled !== 'boolean') {
          throw new Error(data.error || 'Unable to load on-site registration settings.');
        }
        if (!controller.signal.aborted) setConfig(data.spotRegistration);
      } catch (err: any) {
        if (!controller.signal.aborted) setConfigError(err.message || 'Unable to load on-site registration settings.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [apiBase, token, configAttempt]);

  if (loading) {
    return <section className="dashboard-panel"><DashboardLoader>Loading on-site registration settings…</DashboardLoader></section>;
  }

  if (configError) {
    return <section className="dashboard-panel">
      <h1 className="dashboard-panel-title">On-site registration unavailable</h1>
      <p className="dashboard-panel-copy" role="alert">{configError}</p>
      {token && <button type="button" className="btn-builder-white" onClick={() => setConfigAttempt((attempt) => attempt + 1)}>Retry registration settings</button>}
      {' '}<a href="/desk/consent">Open Desk Consent Station</a>
    </section>;
  }

  if (!config?.enabled) {
    return (
      <div style={{ display: 'grid', gap: '18px' }}>
        <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '20px', boxShadow: '2px 2px 0 #0B0F19', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div className="dashboard-eyebrow" style={{ color: '#9333EA' }}>// PARTICIPANT VERIFICATION & CONSENT</div>
            <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 700, margin: '4px 0', color: '#0B0F19' }}>
              In-Person Desk Consent & Parent Approval
            </h2>
            <p style={{ margin: 0, color: '#64748B', fontSize: '13px' }}>
              Process minor parent approval calls, verify paper forms, or record adult in-person consent at the dedicated station.
            </p>
          </div>
          <a
            href="/desk/consent"
            className="btn-builder-orange"
            style={{ textDecoration: 'none', padding: '10px 18px', fontSize: '13px', fontWeight: 700, borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            Open Desk Consent Station →
          </a>
        </section>
        <section className="dashboard-panel">
          <div className="dashboard-eyebrow">// ON-SITE REGISTRATION</div>
          <h1 className="dashboard-panel-title">Spot registration is closed</h1>
          <p className="dashboard-panel-copy">An administrator must enable on-site registration in Event Config before you can add squads after public registration closes.</p>
        </section>
      </div>
    );
  }

  const createCaptain = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true); setFormError(null); setNotice(null);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/captains`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(captain) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to create captain account.');
      setNotice(`Captain account created for ${captain.email}. Ask them to sign in and complete the squad registration themselves.`);
      setCaptain({ fullName: '', email: '', phone: '', organization: '', password: '' });
    } catch (err: any) { setFormError(err.message || 'Unable to create captain account.'); } finally { setSubmitting(false); }
  };

  return (
    <div style={{ display: 'grid', gap: '18px' }}>
      <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '20px', boxShadow: '2px 2px 0 #0B0F19', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div className="dashboard-eyebrow" style={{ color: '#9333EA' }}>// PARTICIPANT VERIFICATION & CONSENT</div>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 700, margin: '4px 0', color: '#0B0F19' }}>
            In-Person Desk Consent & Parent Approval
          </h2>
          <p style={{ margin: 0, color: '#64748B', fontSize: '13px' }}>
            Process minor parent approval calls, verify paper forms, or record adult in-person consent at the dedicated station.
          </p>
        </div>
        <a
          href="/desk/consent"
          className="btn-builder-orange"
          style={{ textDecoration: 'none', padding: '10px 18px', fontSize: '13px', fontWeight: 700, borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          Open Desk Consent Station →
        </a>
      </section>
      <section className="dashboard-panel">
        <div className="dashboard-eyebrow">// ON-SITE REGISTRATION</div>
        <h1 className="dashboard-panel-title">Provision a walk-in captain</h1>
        <p className="dashboard-panel-copy">Create only the captain’s account here. The captain signs in, enters their own squad roster, selects the allowed payment method, and accepts the authorization personally.</p>
        <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <span className="dashboard-status-pill dashboard-status-success">OPEN NOW</span>
           {config.plans?.map(plan => <span key={plan.id} className="dashboard-status-pill">{plan.name} · {config.currency === 'INR' ? '₹' : `${config.currency} `}{plan.price.toLocaleString('en-IN')} / squad</span>)}
          <span className="dashboard-status-pill">{config.minTeamSize}–{config.maxTeamSize} builders</span>
          <span className="dashboard-status-pill">{config.paymentMode === 'both' ? 'PORTAL OR CASH' : config.paymentMode === 'cash' ? 'CASH ONLY' : 'PORTAL ONLY'}</span>
        </div>
      </section>
      {formError && <section className="dashboard-panel" style={{ borderColor: '#FCA5A5' }}><p role="alert" className="dashboard-panel-copy" style={{ color: '#B91C1C' }}>{formError}</p></section>}
      {notice && <section className="dashboard-panel" style={{ borderColor: '#86EFAC' }}><p className="dashboard-panel-copy" style={{ color: '#15803D' }}>{notice}</p></section>}
      <form className="dashboard-panel" onSubmit={createCaptain} style={{ display: 'grid', gap: '13px' }}>
        <div className="dashboard-eyebrow">// CAPTAIN ACCOUNT</div>
        <h2 className="dashboard-panel-title">Create captain access</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          {([['fullName', 'Captain full name', 'text'], ['email', 'Email address', 'email'], ['phone', 'Phone number', 'tel'], ['organization', 'College / organization', 'text'], ['password', 'Temporary password', 'password']] as const).map(([field, label, type]) => <label key={field} className="form-label">{label}<input required={field !== 'organization'} minLength={field === 'password' ? 8 : field === 'fullName' ? 2 : undefined} maxLength={field === 'fullName' ? 70 : field === 'email' ? 254 : field === 'phone' ? 10 : field === 'organization' ? 120 : 128} pattern={field === 'fullName' ? "[A-Za-z][A-Za-z .'-]{1,69}" : field === 'phone' ? '[6-9][0-9]{9}' : undefined} inputMode={field === 'phone' ? 'numeric' : undefined} type={type} className="form-input" value={captain[field]} onChange={(event) => setCaptain({ ...captain, [field]: field === 'phone' ? event.target.value.replace(/\D/g, '').slice(0, 10) : event.target.value })} /></label>)}
        </div>
        <button className="btn-builder-orange" type="submit" disabled={submitting} style={{ justifySelf: 'start', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer' }}>{submitting ? 'Creating…' : 'Create captain account →'}</button>
      </form>
    </div>
  );
}
