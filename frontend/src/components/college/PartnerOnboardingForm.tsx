import React, { useState, useEffect } from 'react';

export default function PartnerOnboardingForm() {
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegeResults, setCollegeResults] = useState<any[]>([]);
  const [selectedCollege, setSelectedCollege] = useState<any | null>(null);
  const [isNewCollege, setIsNewCollege] = useState(false);
  const [newCollegeName, setNewCollegeName] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Andhra Pradesh');
  const [principalName, setPrincipalName] = useState('');
  const [principalDesignation, setPrincipalDesignation] = useState('Principal');
  const [coordinatorName, setCoordinatorName] = useState('');
  const [coordinatorDesignation, setCoordinatorDesignation] = useState('Assistant Professor');
  const [coordinatorEmail, setCoordinatorEmail] = useState('');
  const [coordinatorPhone, setCoordinatorPhone] = useState('');
  const [milestoneTarget, setMilestoneTarget] = useState(25);
  const [logoUrl, setLogoUrl] = useState('');
  const [logoConsent, setLogoConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<any | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    'https://vayuthonapi.genmitra.com';

  useEffect(() => {
    if (!collegeSearch.trim() || selectedCollege) {
      setCollegeResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${apiBase}/api/colleges/search?q=${encodeURIComponent(collegeSearch.trim())}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            setCollegeResults(data.colleges || []);
          }
        }
      } catch (err) {
        console.error(err);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [collegeSearch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!logoConsent) {
      setErrorMsg('Please confirm consent for your college logo to be displayed on the Partner Colleges Wall.');
      return;
    }

    if (!isNewCollege && !selectedCollege) {
      setErrorMsg('Please select an existing college or choose "My college is not listed".');
      return;
    }

    if (isNewCollege && !newCollegeName.trim()) {
      setErrorMsg('Please provide the full legal name of your college.');
      return;
    }

    setLoading(true);

    try {
      const payload: any = {
        principal_name: principalName.trim(),
        principal_designation: principalDesignation.trim(),
        coordinator_name: coordinatorName.trim(),
        coordinator_designation: coordinatorDesignation.trim(),
        coordinator_email: coordinatorEmail.trim().toLowerCase(),
        coordinator_phone: coordinatorPhone.trim(),
        milestone_target: Number(milestoneTarget) || 25,
        logo_consent: true,
        logo_url: logoUrl.trim() || undefined,
      };

      if (isNewCollege) {
        payload.college_name = newCollegeName.trim();
        payload.city = city.trim();
        payload.state = state.trim();
      } else {
        payload.college_id = selectedCollege.id;
        payload.city = city.trim() || selectedCollege.city;
        payload.state = state.trim() || selectedCollege.state;
      }

      const res = await fetch(`${apiBase}/api/colleges/partner-onboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setSuccessData(data);
      } else {
        setErrorMsg(data.error || 'Failed to complete institutional onboarding.');
      }
    } catch (err: any) {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(label);
      setTimeout(() => setCopyStatus(null), 2500);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div style={{ maxWidth: '880px', margin: '0 auto', padding: '40px 16px 80px' }}>
      {/* Hero Header */}
      <div style={{ textAlign: 'center', marginBottom: '36px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#F0FDF4', border: '1.5px solid #BBF7D0', padding: '4px 14px', borderRadius: '9999px', marginBottom: '12px' }}>
          <span style={{ fontSize: '13px' }}>🤝</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#166534', letterSpacing: '0.05em' }}>
            OFFICIAL INSTITUTIONAL PARTNERSHIP
          </span>
        </div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 'clamp(28px, 5vw, 42px)', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
          Partner College Recognition Programme
        </h1>
        <p style={{ color: '#64748B', fontSize: '15.5px', maxWidth: '680px', margin: '0 auto', lineHeight: 1.55 }}>
          Register your university, engineering college, or polytechnic as an <strong>Official Partner Institution</strong> for VAYUTHON 2026 (19–20 Dec 2026 at Chalapathi University).
        </p>
      </div>

      {/* Benefits Overview Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '36px' }}>
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>🏆</div>
          <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Guaranteed Recognition</h3>
          <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            Every partner college is honored on our public Partner Wall and eligible for specialized institutional awards & trophies.
          </p>
        </div>
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>📜</div>
          <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Ready-to-Print OD Kit</h3>
          <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            Receive pre-drafted On-Duty (OD) approval circulars, student notice board circulars, and custom campus posters.
          </p>
        </div>
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>📊</div>
          <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Private Faculty Portal</h3>
          <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            Track verified students, registered squads, and milestone achievements in real time without public rank comparison.
          </p>
        </div>
      </div>

      {/* Success State */}
      {successData ? (
        <div
          style={{
            background: '#FFFFFF',
            border: '2.5px solid #0B0F19',
            borderRadius: '16px',
            padding: '32px',
            boxShadow: '8px 8px 0 #059669',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <span style={{ fontSize: '48px' }}>🎉</span>
            <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19', margin: '8px 0 4px' }}>
              Welcome to the Partner Programme!
            </h2>
            <p style={{ fontSize: '14.5px', color: '#059669', fontWeight: 700, margin: 0 }}>
              {successData.college?.name} is successfully onboarded as an Official Partner Institution.
            </p>
          </div>

          {/* Access Token & Link Box */}
          <div style={{ background: '#F8FAFC', border: '1.5px solid #CBD5E1', borderRadius: '12px', padding: '20px', marginBottom: '24px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: '0 0 8px' }}>
              🔑 Faculty Coordinator Private Magic Link
            </h3>
            <p style={{ fontSize: '12.5px', color: '#64748B', margin: '0 0 12px' }}>
              Bookmark this link to access your private dashboard, track registrations, and manage circulars:
            </p>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                readOnly
                value={`${typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com'}/college-portal?token=${successData.college?.coordinator_access_token}`}
                style={{ flex: 1, minWidth: '260px', padding: '10px 12px', fontSize: '12px', fontFamily: "'JetBrains Mono', monospace", background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '6px' }}
              />
              <button
                type="button"
                onClick={() =>
                  copyToClipboard(
                    `${typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com'}/college-portal?token=${successData.college?.coordinator_access_token}`,
                    'portal_link'
                  )
                }
                className="btn-builder-orange"
                style={{ padding: '10px 16px', fontSize: '12.5px', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                {copyStatus === 'portal_link' ? '✓ Link Copied' : '📋 Copy Link'}
              </button>
            </div>
          </div>

          {/* Circular Draft Box */}
          <div style={{ background: '#F8FAFC', border: '1.5px solid #CBD5E1', borderRadius: '12px', padding: '20px', marginBottom: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                📜 Download / Copy Official OD Circular Draft
              </h3>
              <button
                type="button"
                onClick={() => copyToClipboard(successData.circularKit?.circular_draft || '', 'circular')}
                className="btn-builder-white"
                style={{ padding: '6px 12px', fontSize: '11.5px', cursor: 'pointer' }}
              >
                {copyStatus === 'circular' ? '✓ Copied' : '📋 Copy Text'}
              </button>
            </div>
            <textarea
              readOnly
              rows={6}
              value={successData.circularKit?.circular_draft || ''}
              style={{ width: '100%', fontSize: '12px', fontFamily: 'monospace', padding: '10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#334155' }}
            />
          </div>

          <div style={{ textAlign: 'center' }}>
            <a
              href={`/college-portal?token=${successData.college?.coordinator_access_token}`}
              className="btn-builder-orange"
              style={{ padding: '12px 24px', fontSize: '14px', textDecoration: 'none', display: 'inline-block' }}
            >
              Open Faculty Dashboard Now →
            </a>
          </div>
        </div>
      ) : (
        /* Onboarding Form */
        <form
          onSubmit={handleSubmit}
          style={{
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '16px',
            padding: '32px',
            boxShadow: '6px 6px 0 #0B0F19',
          }}
        >
          <div style={{ borderBottom: '1px solid #E2E8F0', paddingBottom: '16px', marginBottom: '24px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0B0F19', margin: '0 0 4px' }}>
              Institutional Onboarding Form
            </h2>
            <div style={{ fontSize: '13px', color: '#64748B' }}>
              Please provide institutional leadership & nodal faculty contact details.
            </div>
          </div>

          {errorMsg && (
            <div style={{ background: '#FEE2E2', border: '1px solid #FCA5A5', color: '#DC2626', padding: '12px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '20px' }}>
              {errorMsg}
            </div>
          )}

          {/* Section 1: Institution Details */}
          <div style={{ marginBottom: '24px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: '0 0 12px', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
              1. Institution Identification
            </h3>

            {!isNewCollege ? (
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Select College / Institution *
                </label>
                <input
                  type="text"
                  placeholder="Type college name to search..."
                  value={selectedCollege ? selectedCollege.name : collegeSearch}
                  onChange={(e) => {
                    setSelectedCollege(null);
                    setCollegeSearch(e.target.value);
                  }}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13.5px' }}
                />

                {collegeResults.length > 0 && !selectedCollege && (
                  <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '8px', marginTop: '4px', maxHeight: '180px', overflowY: 'auto', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}>
                    {collegeResults.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => {
                          setSelectedCollege(c);
                          setCity(c.city || '');
                          setState(c.state || 'Andhra Pradesh');
                        }}
                        style={{ padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid #F1F5F9', fontSize: '13px' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#FFFFFF')}
                      >
                        <strong>{c.name}</strong>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {[c.city, c.state].filter(Boolean).join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewCollege(true);
                      setSelectedCollege(null);
                    }}
                    style={{ background: 'none', border: 'none', color: '#FF5500', fontSize: '12px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  >
                    + My college is not listed here
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                    Full Institution Name *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Chalapathi Institute of Technology"
                    value={newCollegeName}
                    onChange={(e) => setNewCollegeName(e.target.value)}
                    className="form-input"
                    style={{ width: '100%', padding: '10px 14px', fontSize: '13.5px' }}
                    required
                  />
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setIsNewCollege(false)}
                    style={{ background: 'none', border: 'none', color: '#64748B', fontSize: '12px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  >
                    ← Search existing list instead
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  City / Campus Location *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Guntur / Vijayawada"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  State *
                </label>
                <input
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
              </div>
            </div>
          </div>

          {/* Section 2: Leadership & Nodal Coordinator */}
          <div style={{ marginBottom: '24px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: '0 0 12px', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
              2. Institutional Leadership & Coordinator
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Principal / Director Name *
                </label>
                <input
                  type="text"
                  placeholder="Dr. K. ..."
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Principal Designation
                </label>
                <input
                  type="text"
                  placeholder="Principal"
                  value={principalDesignation}
                  onChange={(e) => setPrincipalDesignation(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Faculty Coordinator Name *
                </label>
                <input
                  type="text"
                  placeholder="Prof. / Dr. ..."
                  value={coordinatorName}
                  onChange={(e) => setCoordinatorName(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Coordinator Designation
                </label>
                <input
                  type="text"
                  placeholder="Associate Professor, CSE"
                  value={coordinatorDesignation}
                  onChange={(e) => setCoordinatorDesignation(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Coordinator Email (Official) *
                </label>
                <input
                  type="email"
                  placeholder="coordinator@college.ac.in"
                  value={coordinatorEmail}
                  onChange={(e) => setCoordinatorEmail(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Coordinator Phone / WhatsApp *
                </label>
                <input
                  type="tel"
                  placeholder="10-digit mobile number"
                  value={coordinatorPhone}
                  onChange={(e) => setCoordinatorPhone(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
              </div>
            </div>
          </div>

          {/* Section 3: Milestone Target & Logo */}
          <div style={{ marginBottom: '24px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: '0 0 12px', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
              3. Partnership Parameters & Logo
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Expected Builder Milestone Target
                </label>
                <input
                  type="number"
                  min="5"
                  max="1000"
                  value={milestoneTarget}
                  onChange={(e) => setMilestoneTarget(Number(e.target.value))}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                />
                <span style={{ fontSize: '11px', color: '#64748B' }}>Target number of verified student participants</span>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  College Logo Image URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://college.edu/logo.png"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                />
                <span style={{ fontSize: '11px', color: '#64748B' }}>High-res PNG or SVG logo</span>
              </div>
            </div>

            {/* Consent Checkbox */}
            <div style={{ background: '#FFFBEB', border: '1.5px solid #FDE68A', borderRadius: '8px', padding: '14px', marginTop: '12px' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer', margin: 0 }}>
                <input
                  type="checkbox"
                  checked={logoConsent}
                  onChange={(e) => setLogoConsent(e.target.checked)}
                  style={{ marginTop: '3px', cursor: 'pointer' }}
                  required
                />
                <span style={{ fontSize: '12.5px', color: '#78350F', lineHeight: 1.45 }}>
                  <strong>Mandatory Logo & Partnership Consent:</strong> I confirm on behalf of our institution that our college logo and name may be displayed on the official VAYUTHON 2026 Partner Colleges Wall, banners, and promotional circular materials.
                </span>
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-builder-orange"
            style={{ width: '100%', padding: '14px', fontSize: '15px', cursor: 'pointer' }}
          >
            {loading ? 'Registering Institutional Partnership...' : 'Complete Institutional Onboarding →'}
          </button>
        </form>
      )}
    </div>
  );
}
