import React from 'react';
import type { Participant, PaymentProvider, SolutionMedium } from './types';

interface Step3ReviewProps {
  teamName: string;
  solutionMedium: SolutionMedium;
  problemTitle: string;
  hardwareDetails: string;
  participants: Participant[];
  preferredProvider: PaymentProvider;
  setPreferredProvider: (val: PaymentProvider) => void;
  consent: boolean;
  setConsent: (val: boolean) => void;
  shareWithSponsors?: boolean;
  setShareWithSponsors?: (val: boolean) => void;
  loading: boolean;
  onSubmit: () => void;
  onBack: () => void;
  spotPaymentMode?: 'portal' | 'cash' | 'both';
  enabledGateways?: Array<'razorpay' | 'cashfree'>;
}

export default function Step3Review({
  teamName,
  solutionMedium,
  problemTitle,
  hardwareDetails,
  participants,
  preferredProvider,
  setPreferredProvider,
  consent,
  setConsent,
  shareWithSponsors = false,
  setShareWithSponsors,
  loading,
  onSubmit,
  onBack,
  spotPaymentMode,
  enabledGateways,
}: Step3ReviewProps) {
  return (
    <div>
      {/* Summary Block */}
      <div style={{
        background: '#F8FAFC',
        border: '1px solid #E2E8F0',
        borderRadius: '12px',
        padding: '20px',
        marginBottom: '20px',
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '16px' }}>
          <div>
            <span style={{ fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700 }}>
              SQUAD NAME
            </span>
            <div style={{ fontSize: '18px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
              {teamName || '—'}
            </div>
          </div>

          <div>
            <span style={{ fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700 }}>
              MEDIUM
            </span>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--brand-orange, #FF5500)', textTransform: 'capitalize' }}>
              {solutionMedium.replace('_', ' ')}
            </div>
          </div>
        </div>

        <div style={{ marginBottom: '14px' }}>
          <span style={{ fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700 }}>
            PROBLEM STATEMENT
          </span>
          <div style={{ fontSize: '13.5px', color: '#1E293B', marginTop: '2px', lineHeight: 1.5 }}>
            {problemTitle || '—'}
          </div>
        </div>

        {hardwareDetails && (
          <div style={{ marginBottom: '14px' }}>
            <span style={{ fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700 }}>
              HARDWARE NOTES
            </span>
            <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '2px' }}>
              {hardwareDetails}
            </div>
          </div>
        )}

        {/* Squad Members Roster */}
        <div>
          <span style={{ fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700, display: 'block', marginBottom: '8px' }}>
            CONFIRMED MEMBERS ({participants.length})
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {participants.map((p, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#FFFFFF', padding: '8px 12px', borderRadius: '8px', border: '1px solid #E2E8F0', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: p.isCaptain ? '#FFF1EB' : '#EEF2FF',
                    color: p.isCaptain ? '#FF5500' : '#4F46E5',
                    fontFamily: "'JetBrains Mono', monospace",
                  }}>
                    {p.isCaptain ? 'CAPTAIN' : `#${i + 1}`}
                  </span>
                  <strong style={{ fontSize: '13px', color: '#0B0F19' }}>{p.name}</strong>
                </div>
                <div style={{ fontSize: '12px', color: '#64748B' }}>
                  {p.college} • {p.degree} ({p.graduationYear})
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Payment Gateway Preference */}
      <div style={{ marginBottom: '20px' }}>
        <label className="form-label">
          PREFERRED PAYMENT GATEWAY (IF FEE ACTIVE)
        </label>
        <select
          value={preferredProvider}
          onChange={(e) => setPreferredProvider(e.target.value as PaymentProvider)}
          className="form-input"
          style={{ background: '#FFFFFF', fontSize: '13.5px' }}
        >
          {spotPaymentMode !== 'cash' && (
            <>
              {(!enabledGateways || enabledGateways.includes('razorpay')) && (
                <option value="razorpay">Razorpay (UPI / Cards / NetBanking)</option>
              )}
              {(!enabledGateways || enabledGateways.includes('cashfree')) && (
                <option value="cashfree">Cashfree (UPI / Cards / Wallets)</option>
              )}
            </>
          )}
          {spotPaymentMode && spotPaymentMode !== 'portal' && <option value="cash_on_site">Cash to Onboarder (confirmation at desk)</option>}
        </select>
      </div>

      {/* Captain Verification & Talent Network */}
      <div style={{
        background: '#FFFBEB',
        border: '1px solid #FDE68A',
        borderRadius: '12px',
        padding: '16px',
        marginBottom: '24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}>
        <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '1px', accentColor: '#FF5500' }}
          />
          <span style={{ fontSize: '13px', color: '#92400E', lineHeight: 1.45 }}>
            <strong>Captain Authorization:</strong> I verify that all listed participant details are accurate and that every member has given explicit consent to be registered for VAYUTHON 2026.
          </span>
        </label>

        <label style={{ display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer', borderTop: '1px dashed #FDE68A', paddingTop: '10px' }}>
          <input
            type="checkbox"
            checked={shareWithSponsors}
            onChange={(e) => setShareWithSponsors && setShareWithSponsors(e.target.checked)}
            style={{ width: '16px', height: '16px', accentColor: '#FF5500' }}
          />
          <span style={{ fontSize: '12.5px', color: '#78350F' }}>
            Share squad profile with sponsors for jobs, internships & higher education / study abroad opportunities (Optional)
          </span>
        </label>
      </div>

      {/* Step 3 Actions */}
      <div className="step-footer-actions">
        <button
          type="button"
          onClick={onBack}
          className="btn-builder-white"
          style={{ fontSize: '13px', padding: '10px 18px', cursor: 'pointer' }}
        >
          ← Edit Members
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={onSubmit}
          className="btn-builder-orange"
          style={{
            fontSize: '15px',
            padding: '13px 32px',
            opacity: loading ? 0.7 : 1,
            cursor: loading ? 'not-allowed' : 'pointer',
            border: 'none',
          }}
        >
          {loading ? 'Submitting Registration...' : 'Confirm & Register Squad →'}
        </button>
      </div>
    </div>
  );
}
