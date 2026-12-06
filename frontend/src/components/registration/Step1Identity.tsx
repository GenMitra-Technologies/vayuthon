import type { SolutionMedium } from './types';

interface Step1IdentityProps {
  fieldPrefix: string;
  plan: 'team_pass' | 'team_pass_meals';
  planPrices: Partial<Record<'team_pass' | 'team_pass_meals', number>>;
  mealsSoldOut?: boolean;
  setPlan: (val: 'team_pass' | 'team_pass_meals') => void;
  teamName: string;
  setTeamName: (val: string) => void;
  solutionMedium: SolutionMedium;
  setSolutionMedium: (val: SolutionMedium) => void;
  onRetryReferralValidation?: () => void;
  referralCode?: string;
  setReferralCode?: (val: string) => void;
  referralValidation?: { status: 'idle' | 'checking' | 'valid' | 'invalid' | 'unavailable'; name?: string };
  problemTitle: string;
  setProblemTitle: (val: string) => void;
  hardwareDetails: string;
  setHardwareDetails: (val: string) => void;
  onNext: () => void;
  onCancel?: () => void;
}

export default function Step1Identity({
  fieldPrefix,
  plan,
  setPlan,
  planPrices,
  mealsSoldOut = false,
  teamName,
  setTeamName,
  solutionMedium,
  setSolutionMedium,
  onRetryReferralValidation,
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
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 24px' }}>
        <legend className="form-label" style={{ marginBottom: '10px' }}>
          CHOOSE SQUAD PASS * (FLAT RATE FOR 1–5 BUILDERS)
        </legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
          {[
            {
              id: 'team_pass' as const,
              title: 'Team Pass',
              price: planPrices.team_pass,
              badge: '★ RECOMMENDED',
              badgeBg: '#FFF7ED',
              badgeColor: '#C2410C',
              badgeBorder: '#FFEDD5',
              recommended: true,
              details: 'Full 24h venue access, power desk, Wi-Fi, mentors, swag & DJ/Campfire',
              food: 'Campus cafeteria & food stalls available on-site to pay as you eat',
            },
            {
              id: 'team_pass_meals' as const,
              title: 'Team Pass + Meals',
              price: planPrices.team_pass_meals,
              badge: 'MEALS INCLUDED',
              badgeBg: '#F1F5F9',
              badgeColor: '#475569',
              badgeBorder: '#CBD5E1',
              recommended: false,
              details: 'Everything in Team Pass, plus lunch and dinner on 19 Dec for all registered members',
              food: 'Lunch & dinner for all squad members (1 to 5)',
            },
          ].map((item) => {
            const isMeals = item.id === 'team_pass_meals';
            const unavailable = isMeals && mealsSoldOut;
            const isSelected = plan === item.id;
            return (
              <label
                key={item.id}
                style={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  border: isSelected ? '2px solid #0B0F19' : item.recommended ? '2px solid #FF5500' : '1px solid #CBD5E1',
                  borderRadius: 12,
                  padding: '18px 16px',
                  cursor: unavailable ? 'not-allowed' : 'pointer',
                  overflow: 'hidden',
                  background: isSelected || item.recommended ? '#FFFFFF' : '#F8FAFC',
                  boxShadow: isSelected || item.recommended ? '3px 3px 0 var(--brand-orange, #FF5500)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '10.5px',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '4px',
                        background: item.badgeBg,
                        color: item.badgeColor,
                        border: `1px solid ${item.badgeBorder}`,
                      }}
                    >
                      {item.badge}
                    </span>
                    <input
                      required
                      type="radio"
                      name="registration-plan"
                      value={item.id}
                      checked={isSelected}
                      disabled={unavailable}
                      onChange={() => !unavailable && setPlan(item.id)}
                      style={{ accentColor: '#FF5500', width: '16px', height: '16px', cursor: unavailable ? 'not-allowed' : 'pointer' }}
                    />
                  </div>
                  <strong style={{ fontSize: '17px', color: '#0B0F19', display: 'block', marginBottom: '4px' }}>
                    {item.title}
                  </strong>
                  <div style={{ fontSize: '26px', fontWeight: 900, fontFamily: "'Space Grotesk', sans-serif", color: isSelected || item.recommended ? 'var(--brand-orange, #FF5500)' : '#0B0F19', margin: '4px 0 10px' }}>
                    {item.price === undefined ? 'Price unavailable' : `₹${item.price.toLocaleString('en-IN')}`}{' '}
                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', fontFamily: 'inherit' }}>
                      / squad (1–5 builders)
                    </span>
                  </div>
                  <div style={{ fontSize: '12.5px', lineHeight: 1.5, color: '#334155', marginBottom: '8px' }}>
                    {item.details}
                  </div>
                </div>
                <div style={{ fontSize: '11.5px', color: '#64748B', borderTop: '1px solid #E2E8F0', paddingTop: '8px', marginTop: '6px' }}>
                  <strong>Catering:</strong> {item.food}
                </div>
                {unavailable && (
                  <div role="status" aria-label="Team Pass plus Meals is sold out" style={{
                    position: 'absolute', inset: 0, zIndex: 2, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '8px',
                    background: 'rgba(248, 250, 252, .78)', backdropFilter: 'blur(2px)', color: '#991B1B', textAlign: 'center',
                  }}>
                    <span style={{ padding: '6px 12px', border: '1px solid #FECACA', borderRadius: '999px', background: '#FFFFFF', fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: 800, letterSpacing: '.08em' }}>
                      MEAL SLOTS FILLED
                    </span>
                    <strong style={{ padding: '8px 22px', border: '2px solid #B91C1C', borderRadius: '6px', background: '#B91C1C', color: '#FFFFFF', fontSize: '22px', lineHeight: 1, letterSpacing: '.08em', transform: 'rotate(-4deg)', boxShadow: '3px 3px 0 rgba(127, 29, 29, .2)' }}>
                      SOLD OUT
                    </strong>
                  </div>
                )}
              </label>
            );
          })}
        </div>
        <p style={{ margin: '8px 0 0', fontSize: '12px', color: '#059669', fontWeight: 600 }}>
          ✓ One flat squad fee covers 1 to 5 members. Solo builders or teams of 5 pay the exact same price.
        </p>
      </fieldset>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '18px' }}>
        <div>
          <label className="form-label" htmlFor={`${fieldPrefix}-team-name`}>
            TEAM / SQUAD NAME *
          </label>
          <input
            id={`${fieldPrefix}-team-name`}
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
          <label className="form-label" htmlFor={`${fieldPrefix}-solution-medium`}>
            SOLUTION MEDIUM *
          </label>
          <select
            id={`${fieldPrefix}-solution-medium`}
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
          <label className="form-label" htmlFor={`${fieldPrefix}-referral-code`}>
            REFERRAL CODE (OPTIONAL)
          </label>
          <input
            id={`${fieldPrefix}-referral-code`}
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
            {referralValidation.status === 'unavailable' && 'Could not check this code right now. Your code is still entered.'}
            {referralValidation.status === 'idle' && 'Squad and ambassador codes are accepted. You can continue without one.'}
          </p>
          {referralValidation.status === 'unavailable' && onRetryReferralValidation && (
            <button type="button" className="btn-builder-white" onClick={onRetryReferralValidation}>Retry referral check</button>
          )}
        </div>

        <div style={{ gridColumn: '1 / -1' }}>
          <label className="form-label" htmlFor={`${fieldPrefix}-problem-title`}>
            PROBLEM STATEMENT / PROJECT TITLE *
          </label>
          <input
            id={`${fieldPrefix}-problem-title`}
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
            <label className="form-label" htmlFor={`${fieldPrefix}-hardware-details`}>
              HARDWARE / ROBOTICS / DRONE DETAILS (FOR ON-SITE SAFETY BENCH)
            </label>
            <textarea
              id={`${fieldPrefix}-hardware-details`}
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
