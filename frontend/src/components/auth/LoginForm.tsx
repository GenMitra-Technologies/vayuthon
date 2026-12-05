import React from 'react';

interface LoginFormProps {
  email: string;
  setEmail: (val: string) => void;
  password: string;
  setPassword: (val: string) => void;
  loading: boolean;
  onSubmit: (e: React.SubmitEvent) => void;
  onForgotPassword?: () => void;
}

export default function LoginForm({
  email,
  setEmail,
  password,
  setPassword,
  loading,
  onSubmit,
  onForgotPassword,
}: LoginFormProps) {
  return (
    <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div>
        <label htmlFor="login-email" className="auth-label">
          EMAIL ADDRESS
        </label>
        <input
          id="login-email"
          type="email"
          required
          maxLength={150}
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="captain@example.com"
          className="auth-input"
        />
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <label htmlFor="login-password" className="auth-label" style={{ marginBottom: 0 }}>
            PASSWORD
          </label>
          {onForgotPassword && (
            <button
              type="button"
              onClick={onForgotPassword}
              style={{
                background: 'none',
                border: 'none',
                color: '#4F46E5',
                fontSize: '11px',
                fontFamily: 'JetBrains Mono, monospace',
                fontWeight: 700,
                cursor: 'pointer',
                padding: 0,
              }}
            >
              Forgot password?
            </button>
          )}
        </div>
        <input
          id="login-password"
          type="password"
          required
          minLength={6}
          maxLength={100}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="auth-input"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="btn-builder"
        style={{
          width: '100%',
          justifyContent: 'center',
          padding: '12px',
          marginTop: '6px',
          cursor: loading ? 'not-allowed' : 'pointer',
          opacity: loading ? 0.7 : 1,
        }}
      >
        {loading ? 'Authenticating...' : 'Sign In to Dashboard'}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </button>
    </form>
  );
}
