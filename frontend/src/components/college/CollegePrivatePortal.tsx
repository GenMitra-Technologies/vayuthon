import React, { useState, useEffect } from 'react';

export default function CollegePrivatePortal() {
  const [tokenInput, setTokenInput] = useState('');
  const [activeToken, setActiveToken] = useState<string | null>(null);
  const [portalData, setPortalData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    'https://vayuthonapi.genmitra.com';

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlToken = new URLSearchParams(window.location.hash.slice(1)).get('token') || params.get('token');
      if (urlToken) window.history.replaceState(null, '', '/college-portal');
      if (urlToken) {
        setTokenInput(urlToken);
        loadPortal(urlToken);
      }
    }
  }, []);

  const loadPortal = async (token: string) => {
    if (!token.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/colleges/portal`, { headers: { 'X-College-Token': token.trim() } });
      const data = await res.json();
      if (res.ok && data.success) {
        setPortalData(data);
        setActiveToken(token.trim());
      } else {
        setErrorMsg(data.error || 'Invalid or expired access token. Please verify the link provided by GenMitra.');
      }
    } catch (err: any) {
      setErrorMsg('Failed to connect to coordinator portal server.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleCircular = async () => {
    if (!activeToken || !portalData) return;
    setUpdatingStatus(true);
    try {
      const current = Boolean(portalData.college?.circularIssued);
      const res = await fetch(`${apiBase}/api/colleges/portal/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-College-Token': activeToken },
        body: JSON.stringify({ circularIssued: !current }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPortalData((prev: any) => ({
          ...prev,
          college: {
            ...prev.college,
            circular_issued: !current,
          },
        }));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(label);
      setTimeout(() => setCopyStatus(null), 2500);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '36px 16px 80px' }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#EEF2FF', border: '1.5px solid #C7D2FE', padding: '4px 14px', borderRadius: '9999px', marginBottom: '12px' }}>
          <span style={{ fontSize: '13px' }}>🔐</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#4338CA', letterSpacing: '0.05em' }}>
            NODAL FACULTY COORDINATOR PORTAL
          </span>
        </div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 'clamp(26px, 4.5vw, 40px)', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', letterSpacing: '-0.02em' }}>
          Campus Innovation Dashboard
        </h1>
        <p style={{ color: '#64748B', fontSize: '15px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.55 }}>
          Private, isolated institutional analytics and circular kit for authorized faculty coordinators of <strong>VAYUTHON 2026</strong>.
        </p>
      </div>

      {/* Access Token Input (if not loaded) */}
      {!portalData && (
        <div
          style={{
            maxWidth: '540px',
            margin: '0 auto 40px',
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '14px',
            padding: '28px',
            boxShadow: '6px 6px 0 #0B0F19',
          }}
        >
          <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0B0F19', margin: '0 0 8px' }}>
            Enter Coordinator Magic Token
          </h2>
          <p style={{ fontSize: '13px', color: '#64748B', margin: '0 0 16px', lineHeight: 1.5 }}>
            Access tokens are issued to appointed faculty coordinators upon partner college onboarding. If you do not have a token, register your college as an official partner.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadPortal(tokenInput);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <input
              type="text"
              placeholder="e.g. col_coord_sec_99a8b7c6..."
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="form-input"
              style={{ width: '100%', padding: '10px 14px', fontSize: '13.5px', fontFamily: "'JetBrains Mono', monospace" }}
              required
            />
            {errorMsg && (
              <div style={{ background: '#FEE2E2', border: '1px solid #FCA5A5', color: '#DC2626', padding: '10px 12px', borderRadius: '8px', fontSize: '12.5px' }}>
                {errorMsg}
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="btn-builder-orange"
              style={{ padding: '12px', fontSize: '14px', cursor: 'pointer' }}
            >
              {loading ? 'Authenticating...' : 'Access Private Dashboard →'}
            </button>
          </form>

          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #E2E8F0', textAlign: 'center' }}>
            <span style={{ fontSize: '12px', color: '#64748B' }}>Not registered yet? </span>
            <a href="/partner-colleges" style={{ fontSize: '12px', fontWeight: 700, color: '#FF5500', textDecoration: 'none' }}>
              Onboard Your Institution Now →
            </a>
          </div>
        </div>
      )}

      {/* Dashboard View */}
      {portalData && portalData.college && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Top College Profile Bar */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '16px',
              padding: '24px',
              boxShadow: '6px 6px 0 #0B0F19',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              {portalData.college.logo_url ? (
                <img
                  src={portalData.college.logo_url}
                  alt={portalData.college.name}
                  style={{
                    width: '64px',
                    height: '64px',
                    objectFit: 'contain',
                    background: '#FFFFFF',
                    borderRadius: '10px',
                    border: '1.5px solid #CBD5E1',
                    padding: '4px',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '64px',
                    height: '64px',
                    borderRadius: '10px',
                    background: '#0B0F19',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '28px',
                    fontWeight: 800,
                  }}
                >
                  🏛️
                </div>
              )}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '10px',
                      fontWeight: 800,
                      color: '#059669',
                      background: '#ECFDF5',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      textTransform: 'uppercase',
                    }}
                  >
                    PARTNER STATUS: {portalData.college.partner_status?.toUpperCase() || 'CONFIRMED'}
                  </span>
                  {portalData.college.circular_issued && (
                    <span
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '10px',
                        fontWeight: 800,
                        color: '#4338CA',
                        background: '#EEF2FF',
                        padding: '2px 8px',
                        borderRadius: '4px',
                      }}
                    >
                      ✓ OD CIRCULAR ISSUED
                    </span>
                  )}
                </div>
                <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#0B0F19', margin: '0 0 4px' }}>
                  {portalData.college.name}
                </h2>
                <div style={{ fontSize: '13px', color: '#64748B' }}>
                  Nodal Coordinator: <strong>{portalData.college.coordinator_name || 'Faculty Lead'}</strong> &bull; Principal: <strong>{portalData.college.principal_name || 'Principal'}</strong>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPortalData(null);
                setActiveToken(null);
              }}
              style={{
                background: '#F1F5F9',
                border: '1px solid #CBD5E1',
                padding: '6px 12px',
                borderRadius: '6px',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer',
                color: '#475569',
              }}
            >
              Sign Out
            </button>
          </div>

          {/* Key Metrics Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div style={{ background: '#ECFDF5', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                VERIFIED BUILDERS
              </div>
              <div style={{ fontSize: '32px', fontWeight: 900, color: '#0B0F19', margin: '6px 0 2px' }}>
                {portalData.metrics?.verified_builders || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#047857' }}>Individually verified via OTP</div>
            </div>

            <div style={{ background: '#EEF2FF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#3730A3', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                INNOVATION SQUADS
              </div>
              <div style={{ fontSize: '32px', fontWeight: 900, color: '#0B0F19', margin: '6px 0 2px' }}>
                {portalData.metrics?.total_teams || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#4338CA' }}>Active hacker teams registered</div>
            </div>

            <div style={{ background: '#FFF1EB', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#9A3412', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                INSTITUTIONAL POINTS
              </div>
              <div style={{ fontSize: '32px', fontWeight: 900, color: '#0B0F19', margin: '6px 0 2px' }}>
                {portalData.metrics?.score || 0}
              </div>
              <div style={{ fontSize: '12px', color: '#C2410C' }}>Points toward institutional awards</div>
            </div>
          </div>

          {/* Milestone Target Card */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '14px',
              padding: '22px 24px',
              boxShadow: '4px 4px 0 #0B0F19',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                  🎯 Campus Milestone Target: {portalData.metrics?.verified_builders || 0} / {portalData.college.milestone_target || 25} Verified Builders
                </h3>
                <div style={{ fontSize: '12.5px', color: '#64748B', marginTop: '2px' }}>
                  Achieving your milestone ensures your college receives the Official Partner Plaque at the Grand Finale.
                </div>
              </div>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: 800, color: '#FF5500' }}>
                {portalData.metrics?.milestone_progress_pct || 0}% ACHIEVED
              </span>
            </div>
            <div style={{ width: '100%', height: '14px', background: '#F1F5F9', borderRadius: '9999px', overflow: 'hidden', border: '1px solid #CBD5E1' }}>
              <div
                style={{
                  width: `${Math.min(100, portalData.metrics?.milestone_progress_pct || 0)}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #FF5500 0%, #EA580C 100%)',
                  borderRadius: '9999px',
                  transition: 'width 0.5s ease',
                }}
              ></div>
            </div>
          </div>

          {/* Theme Distribution & Eligible Awards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
            {/* Theme Breakdown */}
            <div
              style={{
                background: '#FFFFFF',
                border: '2px solid #0B0F19',
                borderRadius: '14px',
                padding: '22px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}
            >
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>💡</span> Registered Themes Distribution
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {Object.entries(portalData.theme_breakdown || {}).length === 0 ? (
                  <div style={{ color: '#64748B', fontSize: '13px' }}>No registrations recorded yet.</div>
                ) : (
                  Object.entries(portalData.theme_breakdown || {}).map(([theme, count]) => (
                    <div key={theme} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: '#F8FAFC', borderRadius: '6px', fontSize: '13px' }}>
                      <span style={{ color: '#334155', fontWeight: 600 }}>{theme}</span>
                      <strong style={{ color: '#0B0F19', fontFamily: "'JetBrains Mono', monospace" }}>{count as number}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Eligible Awards */}
            <div
              style={{
                background: '#FFFFFF',
                border: '2px solid #0B0F19',
                borderRadius: '14px',
                padding: '22px',
                boxShadow: '4px 4px 0 #0B0F19',
              }}
            >
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>🏆</span> Eligible Award Accolades
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {portalData.eligible_awards && portalData.eligible_awards.length > 0 ? (
                  portalData.eligible_awards.map((aw: any, idx: number) => (
                    <div key={idx} style={{ background: aw.status === 'leading' ? '#FEF3C7' : '#F8FAFC', border: `1.5px solid ${aw.status === 'leading' ? '#F59E0B' : '#E2E8F0'}`, borderRadius: '8px', padding: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                        <strong style={{ fontSize: '13.5px', color: '#0B0F19' }}>{aw.name}</strong>
                        <span style={{ fontSize: '10px', fontWeight: 800, color: aw.status === 'leading' ? '#92400E' : '#475569', background: aw.status === 'leading' ? '#FDE68A' : '#E2E8F0', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase' }}>
                          {aw.status === 'leading' ? '★ CURRENT LEADER' : 'ELIGIBLE'}
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#475569' }}>{aw.description}</div>
                    </div>
                  ))
                ) : (
                  <div style={{ color: '#64748B', fontSize: '13px' }}>
                    Institutional awards will calculate automatically as students verify registrations.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Circular & Promotional Kit Section */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '16px',
              padding: '26px',
              boxShadow: '6px 6px 0 #0B0F19',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '20px' }}>
              <div>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500', textTransform: 'uppercase' }}>
                  // INSTITUTIONAL ACTION KIT
                </span>
                <h3 style={{ fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 4px' }}>
                  Official On-Duty (OD) Circular & Campus Kit
                </h3>
                <p style={{ margin: 0, fontSize: '13.5px', color: '#64748B' }}>
                  Printable circular draft for institutional approval, WhatsApp announcement broadcasts, and student notice board templates.
                </p>
              </div>

              {/* Status Toggle Button */}
              <button
                type="button"
                onClick={handleToggleCircular}
                disabled={updatingStatus}
                style={{
                  background: portalData.college.circular_issued ? '#ECFDF5' : '#FFF1EB',
                  border: `2px solid ${portalData.college.circular_issued ? '#059669' : '#FF5500'}`,
                  borderRadius: '8px',
                  padding: '10px 16px',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  color: portalData.college.circular_issued ? '#065F46' : '#9A3412',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <span>{portalData.college.circular_issued ? '✓' : '📢'}</span>
                <span>
                  {portalData.college.circular_issued ? 'Circular Marked as Released' : 'Mark Circular as Released'}
                </span>
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
              {/* Circular Draft */}
              <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <strong style={{ fontSize: '13px', color: '#0B0F19' }}>📜 Official OD Circular Note:</strong>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(portalData.circular_kit?.circular_draft || '', 'circular')}
                    style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {copyStatus === 'circular' ? '✓ Copied' : '📋 Copy Draft'}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={portalData.circular_kit?.circular_draft || ''}
                  style={{ width: '100%', fontSize: '12px', fontFamily: 'monospace', padding: '10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155' }}
                />
              </div>

              {/* WhatsApp Broadcast */}
              <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <strong style={{ fontSize: '13px', color: '#0B0F19' }}>💬 WhatsApp Broadcast Message:</strong>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(portalData.circular_kit?.whatsapp_message || '', 'whatsapp')}
                    style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '4px', padding: '4px 8px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {copyStatus === 'whatsapp' ? '✓ Copied' : '📋 Copy Message'}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={portalData.circular_kit?.whatsapp_message || ''}
                  style={{ width: '100%', fontSize: '12px', fontFamily: 'monospace', padding: '10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155' }}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
