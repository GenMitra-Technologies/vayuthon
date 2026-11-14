import React from 'react';
import type { SolutionMedium } from './types';

interface Step1IdentityProps {
  plan: 'team_pass' | 'team_pass_meals';
  setPlan: (val: 'team_pass' | 'team_pass_meals') => void;
  teamName: string;
  setTeamName: (val: string) => void;
  solutionMedium: SolutionMedium;
  setSolutionMedium: (val: SolutionMedium) => void;
  referralCode?: string;
  setReferralCode?: (val: string) => void;
  referralValidation?: { status: 'idle' | 'checking' | 'valid' | 'invalid'; name?: string };
  problemTitle: string;
  setProblemTitle: (val: string) => void;
  hardwareDetails: string;
  setHardwareDetails: (val: string) => void;
  onNext: () => void;
  onCancel?: () => void;
}

export default function Step1Identity({
  plan,
  setPlan,
  teamName,
  setTeamName,
  solutionMedium,
  setSolutionMedium,
  referralCode = '',
  setReferralCode,
  referralValidation = { status: 'idle' },
  problemTitle,
  setProblemTitle,
  hardwareDetails,
  setHardwareDetails,
  onNext,
  onCancel,
}: Step1IdentityProps) {
  return (
    <div>
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 20px' }}>
        <legend className="form-label">CHOOSE ONE TEAM PASS *</legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
          {[{ id: 'team_pass' as const, title: 'Team Pass', price: '₹499', details: 'Venue, Wi-Fi, power, mentors, swag', food: 'Stalls on-site, pay at stall' }, { id: 'team_pass_meals' as const, title: 'Team Pass + Meals', price: '₹1,199', details: 'Everything in Team Pass, plus lunch and dinner on 19 Dec for all registered members', food: 'Lunch and dinner included for the whole team', best: true }].map((item) => (
            <label key={item.id} style={{ position: 'relative', display: 'block', border: plan === item.id ? '2px solid #FF5500' : '1px solid #CBD5E1', borderRadius: 12, padding: 16, cursor: 'pointer', background: plan === item.id ? '#FFF7F2' : '#fff' }}>
              <input required type="radio" name="registration-plan" value={item.id} checked={plan === item.id} onChange={() => setPlan(item.id)} style={{ marginRight: 8 }} />
              <strong>{item.title}</strong>{item.best && <span style={{ float: 'right', fontSize: 11, fontWeight: 800, color: '#9A3412' }}>Best Value</span>}
              <div style={{ fontSize: 24, fontWeight: 900, margin: '10px 0' }}>{item.price} <span style={{ fontSize: 13, fontWeight: 700 }}>per team</span></div>
              <div style={{ fontSize: 13, lineHeight: 1.5 }}>{item.details}</div>
              <div style={{ fontSize: 12, marginTop: 8, color: '#475569' }}><strong>Food:</strong> {item.food}</div>
            </label>
          ))}
        </div>
        <p style={{ margin: '8px 0 0', fontSize: 13, color: '#475569' }}>Solo or a full team of 5, same price.</p>
      </fieldset>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '18px' }}>
        <div>
          <label className="form-label">
            TEAM / SQUAD NAME *
          </label>
          <input
            type="text"
            required
            minLength={3}
            maxLength={60}
            placeholder="e.g. AeroBuilders Alpha"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            className="form-input"
          />
        </div>

        <div>
          <label className="form-label">
            SOLUTION MEDIUM *
          </label>
          <select
            required
            value={solutionMedium}
            onChange={(e) => setSolutionMedium(e.target.value as SolutionMedium)}
            className="form-input"
            style={{ background: '#FFFFFF' }}
          >
            <option value="software">Software</option>
            <option value="hardware">Hardware</option>
            <option value="hybrid">Hybrid (Software + Hardware)</option>
            <option value="deeptech_other">Other</option>
          </select>
        </div>

        <div>
          <label className="form-label">
            REFERRAL CODE (OPTIONAL)
          </label>
          <input
            type="text"
            maxLength={50}
            placeholder="e.g. AMB-AP-01 or SQ-ABC123"
            value={referralCode}
            onChange={(e) => setReferralCode && setReferralCode(e.target.value)}
            className="form-input"
          />
          <p aria-live="polite" style={{ margin: '6px 0 0', fontSize: '12px', color: referralValidation.status === 'invalid' ? '#B91C1C' : referralValidation.status === 'valid' ? '#047857' : '#64748B' }}>
            {referralValidation.status === 'checking' && 'Checking referral code…'}
            {referralValidation.status === 'valid' && `Code recognized${referralValidation.name ? `: ${referralValidation.name}` : ''}. Referral credit is subject to payment and eligibility checks.`}
            {referralValidation.status === 'invalid' && 'We could not find this code. Check it for typos or continue without a referral.'}
            {referralValidation.status === 'idle' && 'Squad and ambassador codes are accepted. You can continue without one.'}
          </p>
        </div>

        <div style={{ gridColumn: '1 / -1' }}>
          <label className="form-label">
            PROBLEM STATEMENT / PROJECT TITLE *
          </label>
          <input
            type="text"
            required
            minLength={5}
            maxLength={250}
            placeholder="e.g. Autonomous high-voltage line inspection drone with edge vision"
            value={problemTitle}
            onChange={(e) => setProblemTitle(e.target.value)}
            className="form-input"
          />
          <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#64748B' }}>
            Define your original challenge. VAYUTHON 2026 is open innovation—bring any problem worth solving.
          </p>
        </div>

        {(solutionMedium === 'hardware' || solutionMedium === 'hybrid') && (
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="form-label">
              HARDWARE / ROBOTICS / DRONE DETAILS (FOR ON-SITE SAFETY BENCH)
            </label>
            <textarea
              placeholder="Mention key microcontrollers, batteries, drone propellers, or sensor shields you plan to bring..."
              value={hardwareDetails}
              onChange={(e) => setHardwareDetails(e.target.value)}
              maxLength={1000}
              rows={3}
              className="form-textarea"
            />
          </div>
        )}
      </div>

      {/* Step 1 Actions */}
      <div className="step-footer-actions">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="btn-builder-white"
            style={{ fontSize: '13px', padding: '10px 18px', cursor: 'pointer' }}
          >
            ✕ Cancel
          </button>
        ) : <div />}
        <button
          type="button"
          onClick={onNext}
          className="btn-builder-orange"
          style={{ fontSize: '14px', padding: '11px 24px', cursor: 'pointer', border: 'none' }}
        >
          Continue to Squad Roster →
        </button>
      </div>
    </div>
  );
}
