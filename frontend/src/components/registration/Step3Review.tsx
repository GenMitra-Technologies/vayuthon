import { SPOT_REGISTRATION_SURCHARGE_LABEL } from '../../../../shared/registration-plans';
import { affiliationSummary } from '../../../../shared/participant-affiliation';
import ConsentModal from '../privacy/ConsentModal';
import type { ConsentChoices } from '../../../../shared/consent';
import React from 'react';
import type { Participant, PaymentProvider, SolutionMedium } from './types';

interface Step3ReviewProps {
  planPrice?: number;
  spotSurcharge?: number;
  plan: 'team_pass' | 'team_pass_meals';
  teamName: string;
  solutionMedium: SolutionMedium;
  problemTitle: string;
  hardwareDetails: string;
  participants: Participant[];
  preferredProvider: PaymentProvider;
  setPreferredProvider: (val: PaymentProvider) => void;
  loading: boolean;
  onSubmit: (choices?: ConsentChoices) => void;
  onBack: () => void;
  deferCheckout?: boolean;
  spotPaymentMode?: 'portal' | 'cash' | 'both';
  enabledGateways?: Array<'razorpay' | 'cashfree'>;
  couponCode: string;
  setCouponCode: (value: string) => void;
}

export default function Step3Review({
  plan,
  planPrice,
  spotSurcharge = 0,
  teamName,
  solutionMedium,
  problemTitle,
  hardwareDetails,
  participants,
  preferredProvider,
  setPreferredProvider,
  loading,
  onSubmit,
  onBack,
  spotPaymentMode,
  deferCheckout,
  enabledGateways,
  couponCode,
  setCouponCode,
}: Step3ReviewProps) {
  const [modalOpen, setModalOpen] = React.useState(false);
  const mediumLabel: Record<SolutionMedium, string> = {
    software: 'Software',
    hardware: 'Hardware',
    hybrid: 'Hybrid',
    deeptech_other: 'Other',
  };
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
          <div><span style={{ fontSize: 11, color: '#64748B', fontWeight: 700 }}>SELECTED PLAN</span><div style={{ fontSize: 18, fontWeight: 800 }}>{plan === 'team_pass_meals' ? 'Team Pass + Meals' : 'Team Pass'}{planPrice === undefined ? ' · Price unavailable' : ` · ₹${planPrice.toLocaleString('en-IN')} per squad`}</div>{spotSurcharge > 0 && <small>Includes ₹{spotSurcharge.toLocaleString('en-IN')} {SPOT_REGISTRATION_SURCHARGE_LABEL}</small>}</div>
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
              {mediumLabel[solutionMedium]}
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
                  {affiliationSummary(p)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Payment Gateway Preference */}
      {!spotPaymentMode && <div style={{ marginBottom: 16 }}>
        <label className="form-label" htmlFor="registration-coupon">DISCOUNT COUPON (OPTIONAL)</label>
        <input id="registration-coupon" className="form-input" value={couponCode} onChange={event => setCouponCode(event.target.value.toUpperCase())} maxLength={40} autoComplete="off" placeholder="Enter coupon code" />
        <div style={{ color: '#64748B', fontSize: 12, marginTop: 5 }}>{deferCheckout ? 'The coupon and final amount will be checked when you save your squad.' : 'The coupon and final amount will be checked when you continue to payment.'}</div>
      </div>}
      {deferCheckout && <p style={{ fontSize: 13, color: '#475569' }}>Save your squad first, then choose how to pay in your dashboard. Your place is confirmed only after payment.</p>}
      {!deferCheckout && <div style={{ marginBottom: '20px' }}>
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
          {spotPaymentMode && spotPaymentMode !== 'portal' && <option value="cash_on_site">Cash or UPI at the desk</option>}
        </select>
      </div>}

      {modalOpen && <ConsentModal variant="adult_captain" onCancel={() => setModalOpen(false)} onAgree={({ optionalOpportunities }) => { setModalOpen(false); onSubmit({ event_processing: true, college_sharing: true, event_media: true, age_18_declaration: true, career_opportunities: optionalOpportunities, study_abroad_partners: optionalOpportunities }); }} />}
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
          disabled={loading || planPrice === undefined || (spotPaymentMode === 'portal' && !enabledGateways?.length)}
          onClick={() => setModalOpen(true)}
          className="btn-builder-orange"
          style={{
            fontSize: '15px',
            padding: '13px 32px',
            opacity: loading ? 0.7 : 1,
            cursor: loading ? 'not-allowed' : 'pointer',
            border: 'none',
          }}
        >
          {loading ? 'Submitting Registration...' : planPrice === undefined ? 'Price unavailable' : deferCheckout ? 'Save squad →' : `Confirm & Proceed to Payment (₹${planPrice.toLocaleString('en-IN')}) →`}
        </button>
      </div>
    </div>
  );
}
