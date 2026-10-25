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
  initialMode?: 'login' | 'register';
}

export default function AuthPortal({ initialMode = 'login' }: AuthPortalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'participant' | 'captain'>('participant');
  const [organization, setOrganization] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    'https://vayuthonapi.genmitra.com';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const res = await fetch(`${apiBase}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to authenticate.');
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('vayuthon_token', data.session.access_token);
        localStorage.setItem('vayuthon_user', JSON.stringify(data.user));
      }

      const role = data.user?.role || 'participant';
      const roleDestinations: Record<string, string> = {
        admin: '/dashboard#admin',
        judge: '/dashboard#judge',
        mentor: '/dashboard#mentor',
        volunteer: '/dashboard#volunteer',
        onboarder: '/dashboard#onboarderOverview',
        coordinator: '/dashboard#coordinator',
        captain: '/dashboard#squad',
        participant: '/dashboard#squad',
      };
      const dest = roleDestinations[role] || '/dashboard#squad';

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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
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

    if (phone.trim()) {
      const phoneRes = validateIndianPhone(phone, 'Phone Number');
      if (!phoneRes.valid) {
        setErrorMsg(phoneRes.error || 'Invalid Indian phone number.');
        setLoading(false);
        return;
      }
    }

    try {
      const res = await fetch(`${apiBase}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          role,
          organization: organization.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Account registration failed.');
      }

      if (typeof window !== 'undefined' && data.session?.access_token) {
        localStorage.setItem('vayuthon_token', data.session.access_token);
        localStorage.setItem('vayuthon_user', JSON.stringify(data.user));
      }

      setSuccessMsg(`Account created for ${data.user.fullName}! Initializing dashboard...`);
      setTimeout(() => {
        window.location.href = '/dashboard#squad';
      }, 700);
    } catch (err: any) {
      setErrorMsg(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-wrapper">
      {/* Mode Switcher Tabs */}
      <div className="auth-tabs">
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
      </div>

      {/* Main Card */}
      <div className="auth-card">
        {errorMsg && (
          <div className="auth-alert-error">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="auth-alert-success">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{successMsg}</span>
          </div>
        )}

        {mode === 'login' ? (
          <LoginForm
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            loading={loading}
            onSubmit={handleLogin}
          />
        ) : (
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
            organization={organization}
            setOrganization={setOrganization}
            loading={loading}
            onSubmit={handleRegister}
          />
        )}
      </div>
    </div>
  );
}
