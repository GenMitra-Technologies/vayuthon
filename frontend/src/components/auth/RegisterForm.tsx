import ConsentModal from '../privacy/ConsentModal';
import type { ConsentChoices } from '../../../../shared/consent';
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
  consents: ConsentChoices;
  setConsents: (val: ConsentChoices) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent, choices?: ConsentChoices) => void;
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
  consents,
  setConsents,
  loading,
  onSubmit,
}: RegisterFormProps) {
  const [modalOpen, setModalOpen] = React.useState(false);
  return (
    <form onSubmit={(e) => { e.preventDefault(); setModalOpen(true); }} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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

      {modalOpen && <ConsentModal variant="adult_captain" onCancel={() => setModalOpen(false)} onAgree={({ optionalOpportunities }) => { setModalOpen(false); const choices={ event_processing:true, college_sharing:true, event_media:true, age_18_declaration:true, career_opportunities:optionalOpportunities, study_abroad_partners:optionalOpportunities }; setConsents(choices); onSubmit({ preventDefault() {} } as React.FormEvent, choices); }} />}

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
