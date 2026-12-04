import CollegePageHeader from '../leaderboard/CollegePageHeader';
import { resolveApiBase } from '../../utils/api-base';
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

  const apiBase = resolveApiBase();

  useEffect(() => {
    if (!collegeSearch.trim() || selectedCollege) {
      setCollegeResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${apiBase}/api/colleges/search?q=${encodeURIComponent(collegeSearch.trim())}`, { signal: controller.signal });
        if (!res.ok) throw new Error('College search request failed');
        const data = await res.json();
        if (!controller.signal.aborted) setCollegeResults(data.success && Array.isArray(data.colleges) ? data.colleges : []);
      } catch {
        if (!controller.signal.aborted) setCollegeResults([]);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [apiBase, collegeSearch, selectedCollege]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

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
        principalName: principalName.trim(),
        principalDesignation: principalDesignation.trim(),
        coordinatorName: coordinatorName.trim(),
        coordinatorDesignation: coordinatorDesignation.trim(),
        coordinatorEmail: coordinatorEmail.trim().toLowerCase(),
        coordinatorPhone: coordinatorPhone.trim(),
        milestoneTarget: Number(milestoneTarget) || 25,
        logoConsent,
        logoUrl: logoUrl.trim() || undefined,
      };

      if (isNewCollege) {
        payload.collegeName = newCollegeName.trim();
        payload.city = city.trim();
        payload.state = state.trim();
      } else {
        payload.collegeId = selectedCollege.id;
        payload.collegeName = selectedCollege.name;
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
      setCopyStatus(`${label} copied to clipboard.`);
      setTimeout(() => setCopyStatus(null), 2500);
    } catch {
      setCopyStatus(`Could not copy ${label.toLowerCase()}. Select and copy the draft text instead.`);
      setTimeout(() => setCopyStatus(null), 5000);
    }
  };

  return (
    <div style={{ maxWidth: '880px', margin: '0 auto', padding: '40px 16px 80px' }}>
      <CollegePageHeader
        current="/partner-colleges/"
        title="Partner College Recognition Programme"
        description={<>Register your university, engineering college, or polytechnic as an <strong>Official Partner Institution</strong> for VAYUTHON 2026 (19–20 Dec 2026 at Chalapathi University).</>}
      />

      {/* Benefits Overview Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '36px' }}>
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>🏆</div>
          <h2 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Official Recognition</h2>
          <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            Every partner college is honored on our public Partner Wall and eligible for specialized institutional awards & trophies.
          </p>
        </div>
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>📜</div>
          <h2 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Ready-to-Print OD Kit</h2>
          <p style={{ margin: 0, fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            Pre-drafted On-Duty (OD) approval circulars, student notice board circulars, and custom campus posters are available on request.
          </p>
        </div>
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '18px', boxShadow: '4px 4px 0 #0B0F19' }}>
          <div style={{ fontSize: '24px', marginBottom: '8px' }}>📊</div>
          <h2 style={{ fontSize: '15px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Private Faculty Portal</h2>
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
              {successData.college?.name} has submitted a partnership application for review.
            </p>
          </div>

          <div style={{ background: '#F0FDF4', border: '1.5px solid #86EFAC', borderRadius: '12px', padding: '20px', marginBottom: '24px', textAlign: 'left' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 800, color: '#166534', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>🔒</span> Institutional SPOC Dashboard & OD Circular Access
            </h3>
            <p role="status" style={{ margin: '0 0 10px', fontSize: '13px', color: '#15803D', lineHeight: 1.5 }}>
              Application submitted for review. For institutional governance and integrity, official On-Duty (OD) Circular Drafts, student rosters, and broadcast packs are non-public.
            </p>
            <p style={{ margin: 0, fontSize: '13px', color: '#166534', lineHeight: 1.5 }}>
              After administrative approval, an organizer will provision your <strong>Institution SPOC Dashboard</strong> account and share secure sign-in instructions. You can then review, customize, and issue your official OD Circular from within your private coordinator dashboard.
            </p>
          </div>

          {successData.circularKit && (
            <section aria-labelledby="partner-circular-kit-title" style={{ background: '#FFFFFF', border: '1.5px solid #CBD5E1', borderRadius: '12px', padding: '20px', textAlign: 'left' }}>
              <h3 id="partner-circular-kit-title" style={{ fontSize: '16px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Your editable OD communication kit</h3>
              <p style={{ margin: '0 0 14px', fontSize: '12.5px', color: '#475569', lineHeight: 1.5 }}>These are drafts for your institution to review and adapt. They do not grant On-Duty permission; approval remains with your institution.</p>
              <div style={{ display: 'grid', gap: '14px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    <strong style={{ fontSize: '13px', color: '#0B0F19' }}>OD circular draft</strong>
                    <button type="button" className="btn-builder-white" onClick={() => void copyToClipboard(successData.circularKit.circular_draft, 'OD circular draft')} style={{ padding: '7px 10px', fontSize: '11px' }}>Copy draft</button>
                  </div>
                  <textarea readOnly aria-label="Editable OD circular draft" value={successData.circularKit.circular_draft} rows={12} onFocus={event => event.currentTarget.select()} style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '12px', border: '1px solid #CBD5E1', borderRadius: '8px', color: '#334155', font: '12px/1.55 var(--font-body)' }} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    <strong style={{ fontSize: '13px', color: '#0B0F19' }}>Student WhatsApp announcement</strong>
                    <button type="button" className="btn-builder-white" onClick={() => void copyToClipboard(successData.circularKit.whatsapp_message, 'WhatsApp announcement')} style={{ padding: '7px 10px', fontSize: '11px' }}>Copy message</button>
                  </div>
                  <textarea readOnly aria-label="Student WhatsApp announcement draft" value={successData.circularKit.whatsapp_message} rows={8} onFocus={event => event.currentTarget.select()} style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: '12px', border: '1px solid #CBD5E1', borderRadius: '8px', color: '#334155', font: '12px/1.55 var(--font-body)' }} />
                </div>
              </div>
              {copyStatus && <p role="status" aria-live="polite" style={{ margin: '10px 0 0', color: copyStatus.startsWith('Could not copy') ? '#B91C1C' : '#166534', fontSize: '12px' }}>{copyStatus}</p>}
            </section>
          )}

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
            <div role="alert" style={{ background: '#FEE2E2', border: '1px solid #FCA5A5', color: '#DC2626', padding: '12px 14px', borderRadius: '8px', fontSize: '13px', marginBottom: '20px' }}>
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
                <label htmlFor="partner-select-college-institution" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Select College / Institution *
                </label>
                <input id="partner-select-college-institution"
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
                      <button
                        type="button"
                        key={c.id}
                        onClick={() => {
                          setSelectedCollege(c);
                          setCity(c.city || '');
                          setState(c.state || 'Andhra Pradesh');
                        }}
                        style={{ display: 'block', width: '100%', padding: '10px 14px', border: 0, background: '#FFFFFF', color: '#0B0F19', cursor: 'pointer', textAlign: 'left', borderBottom: '1px solid #F1F5F9', fontSize: '13px' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#FFFFFF')}
                      >
                        <strong>{c.name}</strong>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {[c.city, c.state].filter(Boolean).join(', ')}
                        </div>
                      </button>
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
                    style={{ background: 'none', border: 'none', color: '#9A3412', fontSize: '12px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  >
                    + My college is not listed here
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label htmlFor="partner-full-institution-name" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Full Institution Name *
                </label>
                  <input id="partner-full-institution-name"
                    maxLength={200} minLength={2}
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
                <label htmlFor="partner-city-campus-location" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  City / Campus Location *
                </label>
                <input id="partner-city-campus-location"
                  maxLength={100}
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
                <label htmlFor="partner-state" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  State *
                </label>
                <input id="partner-state"
                  maxLength={100}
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

          {/* Section 2: Leadership & SPOC */}
          <div style={{ marginBottom: '24px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 800, color: '#0B0F19', margin: '0 0 12px', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
              2. Institutional Leadership & SPOC
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label htmlFor="partner-principal-director-name" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Principal / Director Name *
                </label>
                <input id="partner-principal-director-name"
                  maxLength={100} minLength={2}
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
                <label htmlFor="partner-principal-designation" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Principal Designation *
                </label>
                <input id="partner-principal-designation"
                  maxLength={100} minLength={2}
                  type="text"
                  placeholder="Principal"
                  value={principalDesignation}
                  required
                  onChange={(e) => setPrincipalDesignation(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label htmlFor="partner-institution-spoc-name" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Institution SPOC Name *
                </label>
                <input id="partner-institution-spoc-name"
                  maxLength={100} minLength={2}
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
                <label htmlFor="partner-spoc-designation" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  SPOC Designation
                </label>
                <input id="partner-spoc-designation"
                  maxLength={100}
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
                <label htmlFor="partner-coordinator-email" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  SPOC Email (Required) *
                </label>
                <input
                  maxLength={150}
                  id="partner-coordinator-email"
                  aria-describedby="partner-coordinator-email-help"
                  autoComplete="email"
                  type="email"
                  placeholder="spoc@college.ac.in"
                  value={coordinatorEmail}
                  onChange={(e) => setCoordinatorEmail(e.target.value)}
                  className="form-input"
                  style={{ width: '100%', padding: '10px 14px', fontSize: '13px' }}
                  required
                />
                <p id="partner-coordinator-email-help" style={{ fontSize: '11px', color: '#64748B', margin: '6px 0 0' }}>
                  Required. An administrator will use this email to create your Institution SPOC account after approval.
                </p>
              </div>
              <div>
                <label htmlFor="partner-spoc-phone-whatsapp" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  SPOC Phone / WhatsApp *
                </label>
                <input id="partner-spoc-phone-whatsapp"
                  inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} minLength={10}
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
                <label htmlFor="partner-expected-builder-milestone-target" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  Expected Builder Milestone Target
                </label>
                <input id="partner-expected-builder-milestone-target"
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
                <label htmlFor="partner-college-logo-image-url-optional" style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#0B0F19', marginBottom: '6px' }}>
                  College Logo Image URL (Optional)
                </label>
                <input id="partner-college-logo-image-url-optional"
                  maxLength={500}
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
                />
                <span style={{ fontSize: '12.5px', color: '#78350F', lineHeight: 1.45 }}>
                  <strong>Optional Logo Permission:</strong> I confirm on behalf of our institution that our college logo and name may be displayed on the official VAYUTHON 2026 Partner Colleges Wall, banners, and promotional circular materials.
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
