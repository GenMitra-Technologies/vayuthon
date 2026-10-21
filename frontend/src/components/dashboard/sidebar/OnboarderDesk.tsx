import React, { useEffect, useState } from 'react';
import RegistrationForm from '../../RegistrationForm';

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
}

export default function OnboarderDesk({ apiBase, token }: OnboarderDeskProps) {
  const [config, setConfig] = useState<SpotRegistrationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div style={{ display: 'grid', gap: '18px' }}>
      <section className="dashboard-panel">
        <div className="dashboard-eyebrow">// ON-SITE REGISTRATION</div>
        <h1 className="dashboard-panel-title">Register a walk-in squad</h1>
        <p className="dashboard-panel-copy">This staff-only desk remains available independently of the public registration window. The configured on-site fee is charged once per squad.</p>
        <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <span className="dashboard-status-pill dashboard-status-success">OPEN NOW</span>
          <span className="dashboard-status-pill">{config.currency === 'INR' ? '₹' : `${config.currency} `}{config.fee} / squad</span>
          <span className="dashboard-status-pill">{config.minTeamSize}–{config.maxTeamSize} builders</span>
        </div>
      </section>
      <RegistrationForm
        isInsideDashboard
        endpoint="/api/onboarder/registrations"
        authToken={token}
        registrationLabel="ON-SITE SQUAD REGISTRATION"
      />
    </div>
  );
}
