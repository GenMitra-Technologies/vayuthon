import React, { useEffect, useState } from 'react';

const apiBase = import.meta.env.PUBLIC_API_URL || 'https://vayuthonapi.genmitra.com';

export default function AmbassadorLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotEnabled, setForgotEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [resetRequested, setResetRequested] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${apiBase}/api/ambassadors/access-config`)
      .then((response) => response.json())
      .then((result) => setForgotEnabled(result.forgotPasswordEnabled === true))
      .catch(() => setForgotEnabled(false));
  }, []);

  const signIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/ambassadors/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error('Invalid email or password.');
      localStorage.setItem('vayuthon_token', result.session.access_token);
      localStorage.setItem('vayuthon_user', JSON.stringify(result.user));
      window.location.replace('/ambassadors/me');
    } catch {
      setError('Invalid email or password.');
    } finally { setLoading(false); }
  };

  const requestReset = async () => {
    setLoading(true); setError(''); setMessage('');
    try {
      await fetch(`${apiBase}/api/ambassadors/forgot-password`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }),
      });
      setResetRequested(true);
    } catch {
      setResetRequested(true);
    } finally { setLoading(false); }
  };

  return <main style={cardStyle}>
    <span style={eyebrowStyle}>AMBASSADOR PORTAL</span>
    <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '8px 0' }}>Sign in</h1>
    <p style={{ color: '#64748B', marginTop: 0 }}>Use the email address on your approved ambassador application.</p>
    {resetRequested ? (
      <section role="status" aria-live="polite" style={{ textAlign: 'center', padding: '12px 0' }}>
        <div style={{ width: 50, height: 50, margin: '0 auto 12px', display: 'grid', placeItems: 'center', borderRadius: '50%', background: '#ECFDF5', color: '#15803D', fontSize: 24, fontWeight: 800 }}>✓</div>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '0 0 8px' }}>Check your email</h2>
        <p style={{ color: '#475569', fontSize: 13, lineHeight: 1.6 }}>If an approved ambassador account exists for <strong>{email.trim()}</strong>, a password reset link will arrive there. For security, we can’t confirm whether the address is registered.</p>
        <button type="button" disabled={loading} onClick={requestReset} style={buttonStyle}>{loading ? 'Sending email…' : 'Send another reset email'}</button>
        <button type="button" onClick={() => { setResetRequested(false); setMessage(''); }} style={linkButtonStyle}>← Back to sign in</button>
      </section>
    ) : <form onSubmit={signIn} style={{ display: 'grid', gap: 14 }}>
      <label style={labelStyle}>Email<input type="email" autoComplete="username" required maxLength={150} value={email} onChange={(event) => setEmail(event.target.value)} style={inputStyle} /></label>
      <label style={labelStyle}>Password<input type="password" autoComplete="current-password" required maxLength={100} value={password} onChange={(event) => setPassword(event.target.value)} style={inputStyle} /></label>
      {error && <p role="alert" style={{ color: '#B91C1C', margin: 0 }}>{error}</p>}
      {message && <p role="status" style={{ color: '#047857', margin: 0 }}>{message}</p>}
      <button disabled={loading} style={buttonStyle}>{loading ? 'Please wait…' : 'Sign in to ambassador portal'}</button>
    </form>}
    {forgotEnabled && <button type="button" disabled={loading || !email.trim()} onClick={requestReset} style={linkButtonStyle}>Forgot password?</button>}
    <p style={{ marginBottom: 0, color: '#64748B', fontSize: 13 }}>Need access? Your application must be approved first.</p>
  </main>;
}

const cardStyle: React.CSSProperties = { maxWidth: 460, margin: '56px auto', padding: 26, border: '1px solid #E2E8F0', borderRadius: 16, background: '#FFFFFF', boxShadow: '0 12px 32px #0F172A0D', fontFamily: 'Inter, sans-serif', color: '#0B0F19' };
const eyebrowStyle: React.CSSProperties = { color: '#C2410C', fontSize: 11, fontWeight: 800, letterSpacing: '.08em' };
const labelStyle: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 };
const inputStyle: React.CSSProperties = { border: '1px solid #CBD5E1', borderRadius: 8, padding: '11px 12px', font: 'inherit' };
const buttonStyle: React.CSSProperties = { border: 0, borderRadius: 8, padding: 12, background: '#FF5500', color: '#FFFFFF', fontWeight: 800, cursor: 'pointer' };
const linkButtonStyle: React.CSSProperties = { display: 'block', margin: '14px 0', border: 0, padding: 0, background: 'none', color: '#C2410C', fontWeight: 700, cursor: 'pointer' };
