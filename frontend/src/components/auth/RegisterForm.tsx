import React from 'react';
import { sanitizePhone } from '../../utils/validations';

interface RegisterFormProps {
  fullName: string;
  setFullName: (val: string) => void;
  email: string;
  setEmail: (val: string) => void;
  password: string;
  setPassword: (val: string) => void;
  phone: string;
  setPhone: (val: string) => void;
  role: 'participant' | 'captain';
  setRole: (val: 'participant' | 'captain') => void;
  organization: string;
  setOrganization: (val: string) => void;
  shareWithSponsors?: boolean;
  setShareWithSponsors?: (val: boolean) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export default function RegisterForm({
  fullName,
  setFullName,
  email,
  setEmail,
  password,
  setPassword,
  phone,
  setPhone,
  role,
  setRole,
  organization,
  setOrganization,
  shareWithSponsors = false,
  setShareWithSponsors,
  loading,
  onSubmit,
}: RegisterFormProps) {
  return (
    <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <label className="auth-label">
          FULL NAME
        </label>
        <input
          type="text"
          required
          minLength={2}
          maxLength={70}
          autoComplete="name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Ravi Teja"
          className="auth-input"
        />
      </div>

      <div>
        <label className="auth-label">
          EMAIL ADDRESS
        </label>
        <input
          type="email"
          required
          maxLength={150}
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ravi@university.edu"
          className="auth-input"
        />
      </div>

      <div>
        <label className="auth-label">
          PASSWORD (MIN 8 CHARS)
        </label>
        <input
          type="password"
          required
          minLength={8}
          maxLength={100}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Create a secure password"
          className="auth-input"
        />
      </div>

      <div className="auth-grid-2">
        <div>
          <label className="auth-label">
            PHONE NUMBER
          </label>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            pattern="[6-9][0-9]{9}"
            value={phone}
            onChange={(e) => setPhone(sanitizePhone(e.target.value))}
            placeholder="9876543210"
            className="auth-input"
          />
        </div>

        <div>
          <label className="auth-label">
            ROLE INTENT
          </label>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
            className="auth-select"
            style={{ background: '#FFFFFF' }}
          >
            <option value="participant">Participant</option>
            <option value="captain">Squad Captain</option>
          </select>
        </div>
      </div>

      <div>
        <label className="auth-label">
          COLLEGE / ORGANIZATION (OPTIONAL)
        </label>
        <input
          type="text"
          maxLength={150}
          value={organization}
          onChange={(e) => setOrganization(e.target.value)}
          placeholder="e.g. Chalapathi University"
          className="auth-input"
        />
      </div>

      <label style={{ display: 'flex', gap: '8px', alignItems: 'center', cursor: 'pointer', fontSize: '12px', color: '#64748B' }}>
        <input
          type="checkbox"
          checked={shareWithSponsors}
          onChange={(e) => setShareWithSponsors && setShareWithSponsors(e.target.checked)}
          style={{ width: '15px', height: '15px', accentColor: '#FF5500' }}
        />
        <span>Share profile for career, job & higher education / study abroad opportunities (Optional)</span>
      </label>

      <button
        type="submit"
        disabled={loading}
        className="btn-builder-orange"
        style={{
          width: '100%',
          justifyContent: 'center',
          padding: '12px',
          marginTop: '6px',
          cursor: loading ? 'not-allowed' : 'pointer',
          opacity: loading ? 0.7 : 1,
          border: 'none',
        }}
      >
        {loading ? 'Creating Profile...' : 'Complete Registration'}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </button>
    </form>
  );
}
