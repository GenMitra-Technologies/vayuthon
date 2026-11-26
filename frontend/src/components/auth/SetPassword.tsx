import { resolveApiBase } from '../../utils/api-base';
import React, { useEffect, useState } from 'react';

const apiBase = resolveApiBase();

export default function SetPassword({ ambassador = false }: { ambassador?: boolean }) {
  const [credential, setCredential] = useState<{ tokenHash: string } | { accessToken: string } | null>(null);
  const signInUrl = ambassador ? '/login?redirect=/ambassadors/me' : '/login';
  const retryUrl = ambassador ? '/ambassadors/login' : '/login?mode=forgot';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    const tokenHash = hash.get('token_hash');
    const accessToken = hash.get('access_token') || query.get('access_token');
    const authError = hash.get('error_description') || query.get('error_description');
    const authType = hash.get('type') || query.get('type');
    if (authError) {
      setError('This password reset link is invalid or has expired.');
    } else if (tokenHash && authType === 'recovery') {
      setCredential({ tokenHash });
    } else if (accessToken && (authType === 'recovery' || (ambassador && (!authType || authType === 'invite')))) {
      setCredential({ accessToken });
    } else {
      setError('Open the reset link from your VAYUTHON email or request a new link.');
    }
    if (tokenHash || accessToken || authError) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, [ambassador]);

  const validate = () => {
    let valid = true;
    if (password.length < 8 || password.length > 100) {
      setPasswordError('Password must contain 8 to 100 characters.');
      valid = false;
    } else {
      setPasswordError('');
    }

    if (password !== confirmPassword) {
      setConfirmError('Passwords do not match.');
      valid = false;
    } else {
      setConfirmError('');
    }

    return valid;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!credential || !validate()) return;

    setLoading(true);
    try {
      const headers = new Headers({ 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' });
      const tokenHash = 'tokenHash' in credential ? credential.tokenHash : undefined;
      if ('accessToken' in credential) headers.set('Authorization', `Bearer ${credential.accessToken}`);
      const endpoint = tokenHash ? 'recover-password' : 'reset-password';
      const response = await fetch(`${apiBase}/api/auth/${endpoint}`, {
        method: 'POST', headers, body: JSON.stringify({ password, tokenHash }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        if (response.status === 400 || response.status === 401 || response.status === 403) setCredential(null);
        throw new Error(result.error || 'Could not change your password.');
      }
      setDone(true);
      setCredential(null);
      setPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setError(err.message || 'Password could not be updated. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section style={cardStyle}>
      <span style={eyebrowStyle}>{ambassador ? 'AMBASSADOR PORTAL' : 'VAYUTHON PORTAL'}</span>
      <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '8px 0', fontSize: 24, fontWeight: 800 }}>
        {ambassador ? 'Set Ambassador Password' : 'Reset Password'}
      </h1>
      {done ? (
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
          <p role="status" style={{ color: '#047857', fontWeight: 700, fontSize: 15, margin: '0 0 16px' }}>
            Password updated. Sign in with your new password.
          </p>
          <a href={signInUrl} style={buttonStyle}>
            Proceed to Sign In →
          </a>
        </section>
      ) : (
        <>
          <p style={{ color: '#64748B', marginTop: 0, fontSize: 13.5, lineHeight: 1.5 }}>
            Choose a new password for your VAYUTHON account.
          </p>
          {error && (
            <p role="alert" style={{ color: '#B91C1C', margin: '0 0 14px', fontSize: 13, background: '#FEF2F2', padding: '10px 12px', borderRadius: 8, border: '1px solid #FCA5A5' }}>
              ⚠️ {error}
            </p>
          )}
          {credential && (
            <form onSubmit={submit} noValidate style={{ display: 'grid', gap: 16 }}>
              <div>
                <label style={labelStyle}>
                  New Password (min 8 characters)
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={100}
                    required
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

              <div>
                <label style={labelStyle}>
                  Confirm New Password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={100}
                    required
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      if (confirmError) setConfirmError('');
                    }}
                    placeholder="••••••••"
                    style={{
                      ...inputStyle,
                      borderColor: confirmError ? '#EF4444' : '#CBD5E1',
                    }}
                  />
                </label>
                {confirmError && <span style={errorTextStyle}>⚠️ {confirmError}</span>}
              </div>

              <button disabled={loading} style={buttonStyle}>
                {loading ? 'Setting Password…' : 'Save Password →'}
              </button>
            </form>
          )}
          {!credential && (
            <div style={{ marginTop: 16 }}>
              <a href={retryUrl} style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'none', fontSize: 13 }}>
                Request a new reset link
              </a>
            </div>
          )}
        </>
      )}
    </section>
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
  display: 'inline-flex',
  justifyContent: 'center',
  border: 0,
  borderRadius: 8,
  padding: '13px 18px',
  background: '#FF5500',
  color: '#FFFFFF',
  fontWeight: 800,
  fontSize: '14px',
  fontFamily: "'Space Grotesk', sans-serif",
  cursor: 'pointer',
  textDecoration: 'none',
  boxShadow: '2px 2px 0 #0B0F19',
};
const errorTextStyle: React.CSSProperties = {
  color: '#EF4444',
  fontSize: '12px',
  marginTop: '4px',
  display: 'block',
  fontWeight: 600,
};
