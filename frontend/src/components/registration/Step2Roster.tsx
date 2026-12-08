import type { Participant } from './types';
import { sanitizePhone } from '../../utils/validations';
import AffiliationFields from './AffiliationFields';

interface Step2RosterProps {
  sectionId: string;
  participants: Participant[];
  addParticipant: () => void;
  removeParticipant: (index: number) => void;
  updateParticipant: (index: number, field: keyof Participant, value: any) => void;
  onNext: () => void;
  onBack: () => void;
  apiBase?: string;
}

export default function Step2Roster({
  sectionId,
  participants,
  addParticipant,
  removeParticipant,
  updateParticipant,
  onNext,
  onBack,
  apiBase,
}: Step2RosterProps) {
  const handlePhoneInput = (index: number, raw: string) => {
    updateParticipant(index, 'phone', sanitizePhone(raw));
  };

  const handleEmailInput = (index: number, raw: string) => {
    updateParticipant(index, 'email', raw.replace(/\s/g, ''));
  };

  return (
    <div id={sectionId} tabIndex={-1}>
      {/* Friendly Solo / Team Notice */}
      <div style={{
        background: '#EFF6FF',
        border: '1.5px solid #BFDBFE',
        borderRadius: '10px',
        padding: '14px 16px',
        marginBottom: '20px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '12px',
      }}>
        <span style={{ fontSize: '18px', lineHeight: 1 }}>💡</span>
        <div style={{ fontSize: '13px', color: '#1E40AF', lineHeight: 1.5 }}>
          <strong>Registering solo or teammates not finalized today?</strong>
          <br />
          You only need to enter <strong>Member 1 (Squad Captain)</strong> now to lock in your squad. You can invite or add your teammates (up to 5 total) via an instant join link from your dashboard anytime before kickoff.
        </div>
      </div>

      <div className="roster-intro">
        <p style={{ fontSize: '13px', color: '#64748B', margin: 0 }}>
          Member 1 is designated as Squad Captain. You can add up to 4 more builders now or later.
        </p>
        {participants.length < 5 && (
          <button
            type="button"
            onClick={addParticipant}
            className="btn-builder-white"
            style={{ fontSize: '12px', padding: '7px 14px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
          >
            <span>+</span> Add Teammate Now
          </button>
        )}
      </div>

      <div className="roster-list">
        {participants.map((p, idx) => (
          <div
            key={idx}
            className={`roster-card ${p.isCaptain ? 'roster-card-captain' : ''}`}
          >
            <div className="roster-card-header">
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                fontWeight: 800,
                color: p.isCaptain ? '#FF5500' : '#4F46E5',
                background: p.isCaptain ? '#FFF1EB' : '#EEF2FF',
                border: `1px solid ${p.isCaptain ? '#FFD9CC' : '#C7D2FE'}`,
                padding: '3px 8px',
                borderRadius: '5px'
              }}>
                {p.isCaptain ? '★ SQUAD CAPTAIN' : `MEMBER #${idx + 1}`}
              </span>

              {participants.length > 1 && !p.isCaptain && (
                <button
                  type="button"
                  onClick={() => removeParticipant(idx)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#EF4444',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  ✕ Remove
                </button>
              )}
            </div>

            <div className="roster-grid">
              <div className="roster-field">
                <label className="roster-field-label" htmlFor={`${sectionId}-${idx}-name`}>
                  Full Name *
                </label>
                <input
                  id={`${sectionId}-${idx}-name`}
                  type="text"
                  required
                  minLength={2}
                  maxLength={70}
                  placeholder="e.g. Vikram Rao"
                  value={p.name}
                  onChange={(e) => updateParticipant(idx, 'name', e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
              </div>

              <div className="roster-field">
                <label className="roster-field-label" htmlFor={`${sectionId}-${idx}-email`}>
                  Email Address *
                </label>
                <input
                  id={`${sectionId}-${idx}-email`}
                  type="email"
                  required
                  maxLength={150}
                  placeholder="e.g. vikram123@college.edu"
                  value={p.email}
                  onChange={(e) => handleEmailInput(idx, e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
                <span className="roster-field-hint">
                  Supports letters, numbers & symbols
                </span>
              </div>

              <div className="roster-field">
                <label className="roster-field-label" htmlFor={`${sectionId}-${idx}-phone`}>
                  Phone Number *
                </label>
                <input
                  id={`${sectionId}-${idx}-phone`}
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[6-9][0-9]{9}"
                  required
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  value={p.phone}
                  onChange={(e) => handlePhoneInput(idx, e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
                <span className="roster-field-hint">
                  10 digits for India (starts with 6-9)
                </span>
              </div>

              <AffiliationFields value={p} apiBase={apiBase} onChange={changes => Object.entries(changes).forEach(([key, value]) => updateParticipant(idx, key as keyof Participant, value))} />
            </div>
          </div>
        ))}
      </div>

      {/* Step 2 Actions */}
      <div className="step-footer-actions">
        <button
          type="button"
          onClick={onBack}
          className="btn-builder-white"
          style={{ fontSize: '13px', padding: '10px 18px', cursor: 'pointer' }}
        >
          ← Back to Mission
        </button>
        <button
          type="button"
          onClick={onNext}
          className="btn-builder-orange"
          style={{ fontSize: '14px', padding: '11px 24px', cursor: 'pointer', border: 'none' }}
        >
          Continue to Review & Confirm →
        </button>
      </div>
    </div>
  );
}
