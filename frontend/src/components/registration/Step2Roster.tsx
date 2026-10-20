import React from 'react';
import type { Participant } from './types';
import { sanitizePhone } from '../../utils/validations';

interface Step2RosterProps {
  participants: Participant[];
  addParticipant: () => void;
  removeParticipant: (index: number) => void;
  updateParticipant: (index: number, field: keyof Participant, value: any) => void;
  onNext: () => void;
  onBack: () => void;
}

export default function Step2Roster({
  participants,
  addParticipant,
  removeParticipant,
  updateParticipant,
  onNext,
  onBack,
}: Step2RosterProps) {
  const handlePhoneInput = (index: number, raw: string) => {
    updateParticipant(index, 'phone', sanitizePhone(raw));
  };

  const handleEmailInput = (index: number, raw: string) => {
    updateParticipant(index, 'email', raw.replace(/\s/g, ''));
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
        <p style={{ fontSize: '13px', color: '#64748B', margin: 0 }}>
          Member 1 is designated as Squad Captain. Teams can consist of 1 to 5 builders.
        </p>
        {participants.length < 5 && (
          <button
            type="button"
            onClick={addParticipant}
            className="btn-builder-white"
            style={{ fontSize: '12px', padding: '7px 14px', cursor: 'pointer' }}
          >
            + Add Member
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {participants.map((p, idx) => (
          <div
            key={idx}
            className={`roster-card ${p.isCaptain ? 'roster-card-captain' : ''}`}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <span style={{
                fontFamily: "'Fira Code', monospace",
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
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vikram Rao"
                  value={p.name}
                  onChange={(e) => updateParticipant(idx, 'name', e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. vikram123@college.edu"
                  value={p.email}
                  onChange={(e) => handleEmailInput(idx, e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
                <span style={{ display: 'block', fontSize: '10px', color: '#64748B', marginTop: '3px' }}>
                  Supports letters, numbers & symbols
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Phone Number *
                </label>
                <input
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
                <span style={{ display: 'block', fontSize: '10px', color: '#64748B', marginTop: '3px' }}>
                  10 digits for India (starts with 6-9)
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  College / Institution *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Chalapathi University"
                  value={p.college}
                  onChange={(e) => updateParticipant(idx, 'college', e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Degree Program *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. B.Tech Computer Science"
                  value={p.degree}
                  onChange={(e) => updateParticipant(idx, 'degree', e.target.value)}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                  Graduation Year *
                </label>
                <select
                  value={p.graduationYear}
                  onChange={(e) => updateParticipant(idx, 'graduationYear', parseInt(e.target.value))}
                  className="form-input"
                  style={{ padding: '9px 12px', fontSize: '13px', background: '#FFFFFF' }}
                >
                  <option value={2025}>2025</option>
                  <option value={2026}>2026</option>
                  <option value={2027}>2027</option>
                  <option value={2028}>2028</option>
                  <option value={2029}>2029</option>
                </select>
              </div>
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
