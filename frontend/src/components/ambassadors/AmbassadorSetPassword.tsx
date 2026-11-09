import React, { useEffect, useState } from 'react';

const apiBase = import.meta.env.PUBLIC_API_URL || 'https://vayuthonapi.genmitra.com';

export default function AmbassadorSetPassword() {
  const [accessToken, setAccessToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const token = hash.get('access_token') || query.get('access_token') || '';
    const authError = hash.get('error_description') || query.get('error_description');
    const authType = hash.get('type') || query.get('type');
    if (authError) setError('This password setup link is invalid or has expired. Ask an administrator for a new link.');
    else if (!token || (authType && authType !== 'recovery' && authType !== 'invite')) setError('Open the one-time password setup link from your email or ask an administrator to resend it.');
    else setAccessToken(token);
    if (token) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (password !== confirmPassword) { setError('The passwords do not match.'); return; }
    setLoading(true);
    try {
      const response = await fetch(`${apiBase}/api/auth/reset-password`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ password }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error('This password setup link is invalid or has expired. Ask an administrator for a new link.');
      setDone(true);
      setAccessToken('');
      setPassword(''); setConfirmPassword('');
    } catch (err: any) {
      setError(err.message || 'Password could not be updated.');
    } finally { setLoading(false); }
  };

  return <main style={cardStyle}>
    <span style={eyebrowStyle}>AMBASSADOR PORTAL</span>
    <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '8px 0' }}>Set your password</h1>
    {done ? <><p role="status" style={{ color: '#047857' }}>Password set. You can now sign in to your ambassador portal.</p><a href="/ambassadors/login" style={buttonStyle}>Go to sign in</a></> : <>
      <p style={{ color: '#64748B', marginTop: 0 }}>Choose a password for your ambassador account. This one-time link expires after use.</p>
      {error && <p role="alert" style={{ color: '#B91C1C' }}>{error}</p>}
      {accessToken && <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <label style={labelStyle}>New password<input type="password" autoComplete="new-password" minLength={8} maxLength={100} required value={password} onChange={(event) => setPassword(event.target.value)} style={inputStyle} /></label>
        <label style={labelStyle}>Confirm password<input type="password" autoComplete="new-password" minLength={8} maxLength={100} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} style={inputStyle} /></label>
        <button disabled={loading} style={buttonStyle}>{loading ? 'Saving…' : 'Set password'}</button>
      </form>}
      {!accessToken && <a href="/ambassadors/login" style={{ color: '#C2410C', fontWeight: 700 }}>Back to sign in</a>}
    </>}
  </main>;
}

const cardStyle: React.CSSProperties = { maxWidth: 460, margin: '56px auto', padding: 26, border: '1px solid #E2E8F0', borderRadius: 16, background: '#FFFFFF', boxShadow: '0 12px 32px #0F172A0D', fontFamily: 'Inter, sans-serif', color: '#0B0F19' };
const eyebrowStyle: React.CSSProperties = { color: '#C2410C', fontSize: 11, fontWeight: 800, letterSpacing: '.08em' };
const labelStyle: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 700 };
const inputStyle: React.CSSProperties = { border: '1px solid #CBD5E1', borderRadius: 8, padding: '11px 12px', font: 'inherit' };
const buttonStyle: React.CSSProperties = { display: 'inline-flex', justifyContent: 'center', border: 0, borderRadius: 8, padding: 12, background: '#FF5500', color: '#FFFFFF', fontWeight: 800, cursor: 'pointer', textDecoration: 'none' };
