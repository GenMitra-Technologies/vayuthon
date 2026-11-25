import { resolveApiBase } from '../utils/api-base';
import { allChoices, type ConsentChoices } from '../../../shared/consent';
import React, { useState } from 'react';
import {
  validateEmail,
  validateIndianPhone,
  validateFullName,
} from '../utils/validations';
import LoginForm from './auth/LoginForm';
import RegisterForm from './auth/RegisterForm';
import './auth/auth.css';

interface AuthPortalProps {
  initialMode?: 'login' | 'register' | 'forgot';
}

function getRequestedDestination() {
  const redirect = new URLSearchParams(window.location.search).get('redirect');
  if (!redirect) return null;
  try {
    const destination = new URL(redirect, window.location.origin);
    return destination.origin === window.location.origin ? destination.href : null;
  } catch {
    return null;
  }
}

export default function AuthPortal({ initialMode = 'login' }: AuthPortalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(() => {
    const requested = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mode') : null;
    return requested === 'login' || requested === 'register' || requested === 'forgot' ? requested : initialMode;
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'participant' | 'captain'>('captain');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [consents, setConsents] = useState<ConsentChoices>({});

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<{ kind: 'account-created' | 'confirmation' | 'password-reset'; email: string } | null>(null);
  const [canResendConfirm, setCanResendConfirm] = useState(false);
  const [resending, setResending] = useState(false);

  const apiBase = resolveApiBase();

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setEmailNotice(null);

    const emailRes = validateEmail(email, 'Email Address');
    if (!emailRes.valid) {
      setErrorMsg(emailRes.error || 'Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const siteUrl = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com';
      const res = await fetch(`${apiBase}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          email: email.trim(),
          redirectTo: `${siteUrl}/login#recovery`,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to request password reset.');
      }

      setEmailNotice({ kind: 'password-reset', email: email.trim() });
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to request password reset. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setEmailNotice(null);
    setCanResendConfirm(false);

    const emailRes = validateEmail(email, 'Email Address');
    if (!emailRes.valid) {
      setErrorMsg(emailRes.error || 'Please enter a valid email address.');
      return;
    }

    if (!password) {
      setErrorMsg('Please enter your account password.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${apiBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.code === 'EMAIL_NOT_CONFIRMED' || (data.error && data.error.toLowerCase().includes('not confirmed'))) {
          setCanResendConfirm(true);
        }
        throw new Error(data.error || 'Failed to authenticate.');
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('vayuthon_token', data.session.access_token);
        localStorage.setItem('vayuthon_user', JSON.stringify(data.user));
      }

      const role = data.user?.role || 'participant';
      const roleDestinations: Record<string, string> = {
        super_admin: '/dashboard#admin',
        admin: '/dashboard#admin',
        judge: '/dashboard#judgeQueue',
        mentor: '/dashboard#mentorTickets',
        volunteer: '/dashboard',
        onboarder: '/dashboard#onboarderOverview',
        helpdesk: '/dashboard',
        coordinator: '/dashboard#coordinator',
        captain: '/dashboard',
        participant: '/dashboard',
        ambassador: '/dashboard?workspace=ambassador',
      };
      const dest = getRequestedDestination() || roleDestinations[role] || '/dashboard#squad';

      setSuccessMsg(`Welcome back, ${data.user.fullName}! Redirecting to your dashboard...`);
      setTimeout(() => {
        window.location.href = dest;
      }, 700);
    } catch (err: any) {
      setErrorMsg(err.message || 'Login error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent, modalChoices = consents) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setEmailNotice(null);
    setCanResendConfirm(false);
    setLoading(true);

    const nameRes = validateFullName(fullName, 'Full Name');
    if (!nameRes.valid) {
      setErrorMsg(nameRes.error || 'Please enter your Full Name.');
      setLoading(false);
      return;
    }

    const emailRes = validateEmail(email, 'Email Address');
    if (!emailRes.valid) {
      setErrorMsg(emailRes.error || 'Please enter a valid email address.');
      setLoading(false);
      return;
    }

    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      setLoading(false);
      return;
    }

    if (password.length > 100) {
      setErrorMsg('Password cannot exceed 100 characters.');
      setLoading(false);
      return;
    }

    if (phone.trim()) {
      const phoneRes = validateIndianPhone(phone, 'Phone Number');
      if (!phoneRes.valid) {
        setErrorMsg(phoneRes.error || 'Invalid Indian phone number.');
        setLoading(false);
        return;
      }
    }

    if (linkedinUrl.trim()) {
      if (linkedinUrl.trim().length > 300) {
        setErrorMsg('LinkedIn URL cannot exceed 300 characters.');
        setLoading(false);
        return;
      }
      try {
        new URL(linkedinUrl.trim());
      } catch {
        setErrorMsg('Please enter a valid LinkedIn URL.');
        setLoading(false);
        return;
      }
    }

    if (githubUrl.trim()) {
      if (githubUrl.trim().length > 300) {
        setErrorMsg('GitHub URL cannot exceed 300 characters.');
        setLoading(false);
        return;
      }
      try {
        new URL(githubUrl.trim());
      } catch {
        setErrorMsg('Please enter a valid GitHub URL.');
        setLoading(false);
        return;
      }
    }

    if (!modalChoices.event_processing || !modalChoices.age_18_declaration) { setErrorMsg('Consent is required.'); setLoading(false); return; }
    try {
      const res = await fetch(`${apiBase}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          role,
          consents: allChoices(modalChoices),
          linkedinUrl: linkedinUrl.trim() || undefined,
          githubUrl: githubUrl.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Account registration failed.');
      }

      if (data.session?.access_token) {
        if (typeof window !== 'undefined') {
          localStorage.setItem('vayuthon_token', data.session.access_token);
          localStorage.setItem('vayuthon_user', JSON.stringify(data.user));
        }
        setSuccessMsg(`Account created for ${data.user.fullName}! Initializing dashboard...`);
        setTimeout(() => {
          window.location.href = getRequestedDestination() || '/dashboard#squad';
        }, 700);
      } else {
        setEmailNotice({ kind: 'account-created', email: data.user?.email || email.trim() });
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      {/* Mode Switcher Tabs */}
      {!emailNotice && <div className="auth-tabs">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setErrorMsg(null);
            setSuccessMsg(null);
          }}
          className={`auth-tab-btn ${mode === 'login' ? 'active' : ''}`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setErrorMsg(null);
            setSuccessMsg(null);
          }}
          className={`auth-tab-btn ${mode === 'register' ? 'active' : ''}`}
        >
          Create Account
        </button>
      </div>}

      {/* Main Card */}
      <div className="auth-card">
        {errorMsg && (
          <div className="auth-alert-error" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{errorMsg}</span>
            </div>
            {canResendConfirm && (
              <button
                type="button"
                disabled={resending}
                onClick={async () => {
                  setResending(true);
                  try {
                    const res = await fetch(`${apiBase}/api/auth/resend-confirmation`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                      body: JSON.stringify({ email: email.trim() }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) throw new Error(data.error);
                    setEmailNotice({ kind: 'confirmation', email: email.trim() });
                    setErrorMsg(null);
                    setCanResendConfirm(false);
                  } catch (e: any) {
                    setErrorMsg(e.message || 'Failed to resend confirmation email.');
                  } finally {
                    setResending(false);
                  }
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#DC2626',
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: '11px',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  padding: 0,
                  marginTop: '2px',
                }}
              >
                {resending ? 'Dispatching link...' : 'Resend confirmation email →'}
              </button>
            )}
          </div>
        )}

        {successMsg && !emailNotice && (
          <div className="auth-alert-success">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{successMsg}</span>
          </div>
        )}

        {emailNotice ? (
          <section className="auth-confirmation-state" role="status" aria-live="polite">
            <div className="auth-confirmation-icon" aria-hidden="true">✓</div>
            <p className="auth-confirmation-eyebrow">{emailNotice.kind === 'account-created' ? 'ACCOUNT CREATED' : 'EMAIL REQUEST COMPLETE'}</p>
            <h3>{emailNotice.kind === 'account-created' ? 'Your account is ready' : emailNotice.kind === 'password-reset' ? 'Check your email' : 'Verification email requested'}</h3>
            <p>{emailNotice.kind === 'account-created'
              ? <>We sent a verification email to <strong>{emailNotice.email}</strong>. Open it and verify your address before signing in.</>
              : emailNotice.kind === 'password-reset'
                ? <>If an account exists for <strong>{emailNotice.email}</strong>, a password reset link will arrive there. For security, we can’t confirm whether the address is registered.</>
                : <>A verification email was requested for <strong>{emailNotice.email}</strong>. Check your inbox and spam folder before signing in.</>}</p>
            <button
              type="button"
              className="btn-builder"
              disabled={resending}
              onClick={async () => {
                setResending(true);
                setErrorMsg(null);
                setSuccessMsg(null);
                try {
                  const isPasswordReset = emailNotice.kind === 'password-reset';
                  const res = await fetch(`${apiBase}/api/auth/${isPasswordReset ? 'forgot-password' : 'resend-confirmation'}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                    body: JSON.stringify(isPasswordReset
                      ? { email: emailNotice.email, redirectTo: `${window.location.origin}/login#recovery` }
                      : { email: emailNotice.email }),
                  });
                  const data = await res.json();
                  if (!res.ok || !data.success) throw new Error(data.error || 'Unable to send the email.');
                  setSuccessMsg(isPasswordReset
                    ? 'If an account exists for this email, another password reset link has been requested.'
                    : `Another verification email has been requested for ${emailNotice.email}.`);
                } catch (err: any) {
                  setErrorMsg(err.message || 'Unable to send the email.');
                } finally {
                  setResending(false);
                }
              }}
            >
              {resending ? 'Sending email…' : emailNotice.kind === 'password-reset' ? 'Send another reset email' : 'Resend verification email'}
            </button>
            {successMsg && <p className="auth-confirmation-resend-success">{successMsg}</p>}
            <button
              type="button"
              className="auth-confirmation-back"
              onClick={() => {
                setEmailNotice(null);
                setMode('login');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
            >
              Continue to sign in →
            </button>
          </section>
        ) : mode === 'forgot' ? (
          <div>
            <div style={{ marginBottom: '20px' }}>
              <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '10px', fontWeight: 800, color: '#FF5500', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '4px' }}>
                // RECOVERY ACCESS
              </div>
              <h3 style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '18px', fontWeight: 800, margin: '0 0 6px', color: '#0B0F19' }}>
                Reset your password
              </h3>
              <p style={{ fontSize: '13px', color: '#64748B', margin: 0, lineHeight: 1.5 }}>
                Enter the email address registered with your VAYUTHON account. We will send a secure password reset link to your inbox.
              </p>
            </div>

            <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="auth-label">EMAIL ADDRESS</label>
                <input
                  maxLength={150}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="builder@university.edu"
                  className="auth-input"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-builder"
                style={{ width: '100%', justifyContent: 'center', padding: '12px', marginTop: '4px' }}
              >
                {loading ? 'Sending Recovery Link...' : 'Send Recovery Link →'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#64748B',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '4px 0',
                  textAlign: 'center',
                }}
              >
                ← Back to Sign In
              </button>
            </form>
          </div>
        ) : mode === 'login' ? (
          <LoginForm
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            loading={loading}
            onSubmit={handleLogin}
            onForgotPassword={() => {
              setMode('forgot');
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
          />
        ) : (
          <>
            <p className="auth-registration-note">Registering a squad? <a href="/register/">Start squad registration</a>.</p>
            <RegisterForm
              fullName={fullName}
              setFullName={setFullName}
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              phone={phone}
              setPhone={setPhone}
              role={role}
              setRole={setRole}
              consents={consents}
              setConsents={setConsents}
              loading={loading}
              onSubmit={handleRegister}
            />
          </>
        )}
      </div>
    </div>
  );
}
