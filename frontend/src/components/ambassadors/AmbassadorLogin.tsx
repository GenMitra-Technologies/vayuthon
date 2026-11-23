import { resolveApiBase } from '../../utils/api-base';
import React, { useEffect, useState } from 'react';
import { validateEmail, sanitizeEmail } from '../../utils/validations';

const apiBase = resolveApiBase();

export default function AmbassadorLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [forgotEnabled, setForgotEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [resetRequested, setResetRequested] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    fetch(`${apiBase}/api/ambassadors/access-config`)
      .then((response) => response.json())
      .then((result) => setForgotEnabled(result.forgotPasswordEnabled === true))
      .catch(() => setForgotEnabled(false));
  }, []);

  const validate = () => {
    let valid = true;
    const cleanEmail = sanitizeEmail(email);
    const emailRes = validateEmail(cleanEmail);
    if (!emailRes.valid) {
      setEmailError(emailRes.error || 'Please enter a valid email address.');
      valid = false;
    } else {
      setEmailError('');
    }

    if (!password) {
      setPasswordError('Please enter your password.');
      valid = false;
    } else if (password.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      valid = false;
    } else {
      setPasswordError('');
    }

    return valid;
  };

  const signIn = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/ambassadors/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: sanitizeEmail(email), password }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error('Invalid email or password.');
      localStorage.setItem('vayuthon_token', result.session.access_token);
      localStorage.setItem('vayuthon_user', JSON.stringify(result.user));
      window.location.replace('/ambassadors/me');
    } catch {
      setError('Invalid email or password. Please verify your credentials or reset your password.');
    } finally {
      setLoading(false);
    }
  };

  const requestReset = async () => {
    const cleanEmail = sanitizeEmail(email);
    const emailRes = validateEmail(cleanEmail);
    if (!emailRes.valid) {
      setEmailError(emailRes.error || 'Please enter a valid email address to reset password.');
      return;
    }
    setEmailError('');
    setLoading(true);
    setError('');
    setMessage('');
    try {
      await fetch(`${apiBase}/api/ambassadors/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      setResetRequested(true);
    } catch {
      setResetRequested(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main style={cardStyle}>
      <span style={eyebrowStyle}>AMBASSADOR PORTAL</span>
      <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '8px 0', fontSize: 24, fontWeight: 800 }}>
        Sign in to Ambassador Portal
      </h1>
      <p style={{ color: '#64748B', marginTop: 0, fontSize: 13.5, lineHeight: 1.5 }}>
        Use the approved email address registered on your ambassador application.
      </p>

      {resetRequested ? (
        <section role="status" aria-live="polite" style={{ textAlign: 'center', padding: '16px 0' }}>
          <div
            style={{
              width: 50,
              height: 50,
              margin: '0 auto 12px',
              display: 'grid',
              placeItems: 'center',
              borderRadius: '50%',
              background: '#ECFDF5',
              color: '#15803D',
              fontSize: 24,
              fontWeight: 800,
            }}
          >
            ✓
          </div>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '0 0 8px', fontSize: 18 }}>
            Check your email
          </h2>
          <p style={{ color: '#475569', fontSize: 13, lineHeight: 1.6 }}>
            If an approved ambassador account exists for <strong>{sanitizeEmail(email)}</strong>, a password reset link will arrive in your inbox.
          </p>
          <button type="button" disabled={loading} onClick={requestReset} style={buttonStyle}>
            {loading ? 'Sending email…' : 'Send another reset email'}
          </button>
          <button
            type="button"
            onClick={() => {
              setResetRequested(false);
              setMessage('');
            }}
            style={linkButtonStyle}
          >
            ← Back to sign in
          </button>
        </section>
      ) : (
        <form onSubmit={signIn} noValidate style={{ display: 'grid', gap: 16 }}>
          <div>
            <label style={labelStyle}>
              Email Address
              <input
                type="email"
                autoComplete="username"
                required
                maxLength={150}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError('');
                }}
                onBlur={() => {
                  if (email) {
                    const res = validateEmail(email);
                    if (!res.valid) setEmailError(res.error || '');
                  }
                }}
                placeholder="you@college.edu"
                style={{
                  ...inputStyle,
                  borderColor: emailError ? '#EF4444' : '#CBD5E1',
                }}
              />
            </label>
            {emailError && <span style={errorTextStyle}>⚠️ {emailError}</span>}
          </div>

          <div>
            <label style={labelStyle}>
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                maxLength={100}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (passwordError) setPasswordError('');
                }}
                placeholder="••••••••"
                style={{
                  ...inputStyle,
                  borderColor: passwordError ? '#EF4444' : '#CBD5E1',
                }}
              />
            </label>
            {passwordError && <span style={errorTextStyle}>⚠️ {passwordError}</span>}
          </div>

          {error && (
            <p role="alert" style={{ color: '#B91C1C', margin: 0, fontSize: 13, background: '#FEF2F2', padding: '10px 12px', borderRadius: 8, border: '1px solid #FCA5A5' }}>
              ⚠️ {error}
            </p>
          )}

          {message && (
            <p role="status" style={{ color: '#047857', margin: 0, fontSize: 13, background: '#ECFDF5', padding: '10px 12px', borderRadius: 8 }}>
              {message}
            </p>
          )}

          <button disabled={loading} style={buttonStyle}>
            {loading ? 'Signing in…' : 'Sign in to ambassador portal →'}
          </button>
        </form>
      )}

      {forgotEnabled && !resetRequested && (
        <button
          type="button"
          disabled={loading}
          onClick={requestReset}
          style={linkButtonStyle}
        >
          Forgot your password? Reset here
        </button>
      )}

      <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid #E2E8F0', display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
        <a href="/ambassadors/apply/" style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'none' }}>
          Not yet an ambassador? Apply now →
        </a>
        <a href="/ambassadors/" style={{ color: '#64748B', textDecoration: 'none' }}>
          Live Leaderboard
        </a>
      </div>
    </main>
  );
}

const cardStyle: React.CSSProperties = {
  maxWidth: 460,
  margin: '40px auto 60px',
  padding: 32,
  border: '2px solid #0B0F19',
  borderRadius: 16,
  background: '#FFFFFF',
  boxShadow: '4px 4px 0 #0B0F19',
  fontFamily: 'Inter, sans-serif',
  color: '#0B0F19',
};
const eyebrowStyle: React.CSSProperties = {
  color: '#FF5500',
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '.08em',
  fontFamily: "'Space Grotesk', sans-serif",
};
const labelStyle: React.CSSProperties = {
  display: 'grid',
  gap: 6,
  fontSize: 12.5,
  fontWeight: 700,
  fontFamily: "'Space Grotesk', sans-serif",
  color: '#334155',
  textTransform: 'uppercase',
};
const inputStyle: React.CSSProperties = {
  border: '1.5px solid #CBD5E1',
  borderRadius: 8,
  padding: '11px 13px',
  font: 'inherit',
  fontSize: '14px',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};
const buttonStyle: React.CSSProperties = {
  border: 0,
  borderRadius: 8,
  padding: '13px 18px',
  background: '#FF5500',
  color: '#FFFFFF',
  fontWeight: 800,
  fontSize: '14px',
  fontFamily: "'Space Grotesk', sans-serif",
  cursor: 'pointer',
  boxShadow: '2px 2px 0 #0B0F19',
};
const linkButtonStyle: React.CSSProperties = {
  display: 'block',
  margin: '14px 0 0',
  border: 0,
  padding: 0,
  background: 'none',
  color: '#FF5500',
  fontWeight: 700,
  fontSize: '13px',
  cursor: 'pointer',
};
const errorTextStyle: React.CSSProperties = {
  color: '#EF4444',
  fontSize: '12px',
  marginTop: '4px',
  display: 'block',
  fontWeight: 600,
};
