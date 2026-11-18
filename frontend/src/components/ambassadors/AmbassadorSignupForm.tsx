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
    padding: '10px 14px',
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
    fontWeight: 700,
    color: '#64748B',
    letterSpacing: '0.07em',
    marginBottom: '5px',
    textTransform: 'uppercase',
  };

  if (submitSuccess) {
    return (
      <div style={{
        maxWidth: 560,
        margin: '48px auto',
        background: '#FFFFFF',
        border: '2px solid #22C55E',
        borderRadius: 16,
        padding: '40px 32px',
        textAlign: 'center',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🎉</div>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 800, color: '#0B0F19', margin: '0 0 10px' }}>
          Application Received!
        </h2>
        <p style={{ color: '#334155', fontSize: 15, lineHeight: 1.6, margin: '0 0 20px' }}>
          We've received your ambassador application for{' '}
          <strong>{submittedEmail}</strong>. Our team will review it and
          send your approval + referral link to that email within 24–48 hours.
        </p>
        <a
          href="/ambassadors/rules/"
          style={{
            display: 'inline-block',
            padding: '10px 22px',
            background: '#FF5500',
            color: '#FFFFFF',
            borderRadius: 8,
            fontWeight: 700,
            fontSize: 14,
            fontFamily: "'Space Grotesk', sans-serif",
            textDecoration: 'none',
          }}
        >
          Read Contest Rules →
        </a>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      {/* Type Toggle */}
      <div style={{
        display: 'flex',
        gap: 8,
        marginBottom: 28,
        background: '#F1F5F9',
        borderRadius: 10,
        padding: 4,
      }}>
        {(['student_ambassador', 'influencer'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            style={{
              flex: 1,
              padding: '9px 0',
              border: 'none',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 13,
              fontFamily: "'Space Grotesk', sans-serif",
              cursor: 'pointer',
              background: type === t ? '#FF5500' : 'transparent',
              color: type === t ? '#FFFFFF' : '#64748B',
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            {t === 'student_ambassador' ? '🎓 Student Ambassador' : '📣 Influencer'}
          </button>
        ))}
      </div>

      <p style={{ fontSize: 13, color: '#64748B', lineHeight: 1.6, marginBottom: 24 }}>
        {type === 'student_ambassador'
          ? 'Spread the word at your college, earn referral credits, and unlock exclusive rewards. Perfect for student leaders, club heads, and campus reps.'
          : 'Promote VAYUTHON 2026 to your audience and earn milestone rewards for every paid squad you refer.'}
      </p>

      <form onSubmit={handleApply} style={{ display: 'grid', gap: 16 }}>
        {/* Name */}
        <div>
          <label style={labelStyle}>Full Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            style={inputStyle}
          />
        </div>

        {/* Email + Phone */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Email *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Phone *</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 XXXXX XXXXX"
              style={inputStyle}
            />
          </div>
        </div>

        {/* College + Year (student only) */}
        {type === 'student_ambassador' && (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>College / Institution *</label>
              <input
                type="text"
                required
                value={college}
                onChange={(e) => setCollege(e.target.value)}
                placeholder="Name of your college"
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
                <option>1st Year</option>
                <option>2nd Year</option>
                <option>3rd Year</option>
                <option>4th Year</option>
                <option>Postgraduate</option>
              </select>
            </div>
          </div>
        )}

        {/* Social handles */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Instagram Handle</label>
            <input
              type="text"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
              placeholder="@yourhandle"
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>LinkedIn Profile</label>
            <input
              type="text"
              value={linkedin}
              onChange={(e) => setLinkedin(e.target.value)}
              placeholder="linkedin.com/in/..."
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
            <label style={labelStyle}>Estimated Audience / Reach</label>
            <input
              type="text"
              value={audienceSize}
              onChange={(e) => setAudienceSize(e.target.value)}
              placeholder="e.g. 500 peers, 10K followers"
              style={inputStyle}
            />
          </div>
        </div>

        {/* Terms */}
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, lineHeight: 1.6, color: '#334155', cursor: 'pointer' }}>
          <input
            type="checkbox"
            required
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            style={{ marginTop: 3, accentColor: '#FF5500', flexShrink: 0 }}
          />
          <span>
            I have read and accept the{' '}
            <a href="/ambassadors/rules/" target="_blank" rel="noopener noreferrer" style={{ color: '#C2410C', fontWeight: 700 }}>
              Contest Rules
            </a>
            . I understand that approvals are at the organiser's discretion.
          </span>
        </label>

        {/* Error */}
        {errorMsg && (
          <div style={{
            padding: '12px 16px',
            background: '#FEF2F2',
            border: '1px solid #FCA5A5',
            borderRadius: 8,
            color: '#B91C1C',
            fontSize: 13,
          }}>
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '13px 20px',
            background: submitting ? '#94A3B8' : '#FF5500',
            color: '#FFFFFF',
            border: 'none',
            borderRadius: 8,
            fontWeight: 800,
            fontSize: 15,
            fontFamily: "'Space Grotesk', sans-serif",
            cursor: submitting ? 'not-allowed' : 'pointer',
            boxShadow: submitting ? 'none' : '3px 3px 0 #0B0F19',
            transition: 'background 0.15s, box-shadow 0.15s',
          }}
        >
          {submitting ? 'Submitting Application…' : 'Submit Ambassador Application →'}
        </button>
      </form>
    </div>
  );
}
