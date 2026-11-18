import React, { useState } from 'react';

const apiBase =
  (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
  import.meta.env.PUBLIC_API_URL ||
  'https://vayuthonapi.genmitra.com';

export default function AmbassadorSignupForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [college, setCollege] = useState('');
  const [year, setYear] = useState('3rd Year');
  const [type, setType] = useState<'student_ambassador' | 'influencer'>('student_ambassador');
  const [instagram, setInstagram] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [twitter, setTwitter] = useState('');
  const [audienceSize, setAudienceSize] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const socialHandles: Record<string, string> = {};
      if (instagram.trim()) socialHandles.instagram = instagram.trim();
      if (linkedin.trim()) socialHandles.linkedin = linkedin.trim();
      if (twitter.trim()) socialHandles.twitter = twitter.trim();

      const res = await fetch(`${apiBase}/api/ambassadors/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editionSlug: '2026',
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          college: college.trim() || undefined,
          year: year.trim() || undefined,
          type,
          socialHandles,
          audienceSize: audienceSize.trim() || undefined,
          termsAccepted,
          termsVersion: '2026-11-09-v1',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit application.');
      }

      setSubmitSuccess(true);
      setSubmittedEmail(email.trim().toLowerCase());
    } catch (err: any) {
      setErrorMsg(err.message || 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '11px 14px',
    border: '1.5px solid #CBD5E1',
    borderRadius: '8px',
    fontSize: '14px',
    boxSizing: 'border-box',
    fontFamily: "Inter, sans-serif",
    color: '#0B0F19',
    background: '#FFFFFF',
    outline: 'none',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '11px',
    fontWeight: 800,
    color: '#475569',
    letterSpacing: '0.06em',
    marginBottom: '6px',
    textTransform: 'uppercase',
    fontFamily: "'Space Grotesk', sans-serif",
  };

  if (submitSuccess) {
    return (
      <div
        style={{
          background: '#FFFFFF',
          border: '2px solid #16A34A',
          borderRadius: 16,
          padding: '40px 28px',
          textAlign: 'center',
          boxShadow: '4px 4px 0 #15803D',
        }}
      >
        <div style={{ width: 56, height: 56, margin: '0 auto 16px', display: 'grid', placeItems: 'center', borderRadius: '50%', background: '#DCFCE7', color: '#15803D', fontSize: 26, fontWeight: 800 }}>
          ✓
        </div>
        <span style={{ color: '#15803D', font: "800 11px 'JetBrains Mono', monospace", letterSpacing: '.08em' }}>
          APPLICATION SUBMITTED SUCCESSFULLY
        </span>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 800, color: '#0B0F19', margin: '8px 0 10px' }}>
          You're on the Radar!
        </h2>
        <p style={{ color: '#475569', fontSize: 14.5, lineHeight: 1.6, margin: '0 auto 24px', maxWidth: 480 }}>
          We have received your ambassador application for <strong>{submittedEmail}</strong>. Our operations team will review your application and send your personalized referral code and dashboard credentials within <strong>24–48 hours</strong>.
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          <a
            href="/ambassadors/"
            style={{
              padding: '11px 22px',
              background: '#FF5500',
              color: '#FFFFFF',
              borderRadius: 8,
              fontWeight: 800,
              fontSize: 13.5,
              fontFamily: "'Space Grotesk', sans-serif",
              textDecoration: 'none',
              boxShadow: '2px 2px 0 #0B0F19',
            }}
          >
            View Live Standings →
          </a>
          <a
            href="/ambassadors/rules/"
            style={{
              padding: '11px 20px',
              background: '#FFFFFF',
              border: '1.5px solid #CBD5E1',
              color: '#0B0F19',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 13.5,
              fontFamily: "'Space Grotesk', sans-serif",
              textDecoration: 'none',
            }}
          >
            Review Contest Rules
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Category Selection Tabs */}
      <div style={{ marginBottom: 24 }}>
        <span style={labelStyle}>SELECT AMBASSADOR TRACK *</span>
        <div
          style={{
            display: 'flex',
            gap: 8,
            background: '#F1F5F9',
            borderRadius: 10,
            padding: 4,
          }}
        >
          {(['student_ambassador', 'influencer'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              style={{
                flex: 1,
                padding: '11px 14px',
                border: 'none',
                borderRadius: 8,
                fontWeight: 800,
                fontSize: 13,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                background: type === t ? '#0B0F19' : 'transparent',
                color: type === t ? '#FFFFFF' : '#64748B',
                transition: 'background 0.15s, color 0.15s',
              }}
            >
              {t === 'student_ambassador' ? '🎓 Student Ambassador (Campus)' : '📣 Creator / Influencer (Online)'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ padding: '12px 16px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, fontSize: 13, color: '#475569', lineHeight: 1.5, marginBottom: 24 }}>
        {type === 'student_ambassador'
          ? 'Lead the hackathon movement at your university campus. Earn referral credits, milestone badges, and exclusive certificates for student leadership.'
          : 'Share VAYUTHON with your tech community and followers. Track engagement, unlock milestone rewards, and earn recognition at India’s largest hardware sprint.'}
      </div>

      <form onSubmit={handleApply} style={{ display: 'grid', gap: 18 }}>
        {/* Full Name */}
        <div>
          <label style={labelStyle}>Full Name *</label>
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Aarav Sharma"
            style={inputStyle}
          />
        </div>

        {/* Email & Phone */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div>
            <label style={labelStyle}>Email Address *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@college.edu"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>WhatsApp / Phone Number *</label>
            <input
              type="tel"
              required
              minLength={10}
              maxLength={15}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9876543210"
              style={inputStyle}
            />
          </div>
        </div>

        {/* College & Year (Conditional) */}
        {type === 'student_ambassador' && (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}>
            <div>
              <label style={labelStyle}>College / University *</label>
              <input
                type="text"
                required={type === 'student_ambassador'}
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                placeholder="e.g. Chalapathi University"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Year of Study</label>
              <select
                value={year}
                onChange={(e) => setYear(e.target.value)}
                style={{ ...inputStyle, cursor: 'pointer' }}
              >
                <option value="1st Year">1st Year</option>
                <option value="2nd Year">2nd Year</option>
                <option value="3rd Year">3rd Year</option>
                <option value="4th Year">4th Year</option>
                <option value="Postgraduate">Postgraduate</option>
              </select>
            </div>
          </div>
        )}

        {/* Social Handles */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div>
            <label style={labelStyle}>Instagram Profile / Handle</label>
            <input
              type="text"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="@yourhandle"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>LinkedIn Profile URL</label>
            <input
              type="text"
              value={linkedin}
              onChange={(e) => setLinkedin(e.target.value)}
              placeholder="linkedin.com/in/username"
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div>
            <label style={labelStyle}>X / Twitter Handle</label>
            <input
              type="text"
              value={twitter}
              onChange={(e) => setTwitter(e.target.value)}
              placeholder="@yourhandle"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Estimated Network / Audience Reach</label>
            <input
              type="text"
              value={audienceSize}
              onChange={(e) => setAudienceSize(e.target.value)}
              placeholder="e.g. 500+ peers, 10K followers"
              style={inputStyle}
            />
          </div>
        </div>

        {/* Terms Agreement Checkbox */}
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            fontSize: 13,
            lineHeight: 1.6,
            color: '#334155',
            cursor: 'pointer',
            padding: '12px 14px',
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: 8,
          }}
        >
          <input
            type="checkbox"
            required
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            style={{ marginTop: 3, accentColor: '#FF5500', flexShrink: 0 }}
          />
          <span>
            I have read and agree to the{' '}
            <a href="/ambassadors/rules/" target="_blank" rel="noopener noreferrer" style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'underline' }}>
              Contest Rules
            </a>
            . I understand that approvals are at the discretion of VAYUTHON operations and self-referrals are strictly prohibited.
          </span>
        </label>

        {/* Error message alert */}
        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: '12px 16px',
              background: '#FEF2F2',
              border: '1px solid #FCA5A5',
              borderRadius: 8,
              color: '#B91C1C',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            ⚠️ {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '14px 24px',
            background: submitting ? '#94A3B8' : '#FF5500',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
            fontFamily: "'Space Grotesk', sans-serif",
            cursor: submitting ? 'not-allowed' : 'pointer',
            boxShadow: submitting ? 'none' : '3px 3px 0 #0B0F19',
            transition: 'all 0.15s ease',
          }}
        >
          {submitting ? 'Submitting Application…' : 'Submit Ambassador Application →'}
        </button>
      </form>
    </div>
  );
}
