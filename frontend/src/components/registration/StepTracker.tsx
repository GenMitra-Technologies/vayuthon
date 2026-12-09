interface StepTrackerProps {
  currentStep: 1 | 2 | 3;
  deferCheckout?: boolean;
  participantsCount: number;
  onGoToStep: (step: 1 | 2 | 3) => void;
}

export default function StepTracker({ currentStep, deferCheckout, participantsCount, onGoToStep }: StepTrackerProps) {
  return (
    <div className="step-tracker">
      {/* Step 1 */}
      <button
        type="button"
        onClick={() => onGoToStep(1)}
        className={`step-tracker-item ${currentStep === 1 ? 'active' : ''}`}
      >
        <div
          className="step-tracker-badge"
          style={{
            background: currentStep === 1 ? '#FF5500' : currentStep > 1 ? '#0B0F19' : '#E2E8F0',
            color: currentStep === 1 || currentStep > 1 ? '#FFFFFF' : '#64748B',
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          {currentStep > 1 ? '✓' : '1'}
        </div>
        <div className="step-tracker-text">
          <div className="step-tracker-sub" style={{ color: currentStep === 1 ? '#FF5500' : '#64748B' }}>
            STEP 1
          </div>
          <div className="step-tracker-name" style={{ fontWeight: currentStep === 1 ? 800 : 600, color: currentStep === 1 ? '#0B0F19' : '#64748B' }}>
            <span className="step-name-full">Plan & Squad</span>
            <span className="step-name-short">Squad</span>
          </div>
        </div>
      </button>

      <div
        className="step-tracker-divider"
        style={{ background: currentStep > 1 ? '#0B0F19' : '#E2E8F0' }}
      />

      {/* Step 2 */}
      <button
        type="button"
        onClick={() => onGoToStep(2)}
        className={`step-tracker-item ${currentStep === 2 ? 'active' : ''}`}
      >
        <div
          className="step-tracker-badge"
          style={{
            background: currentStep === 2 ? '#FF5500' : currentStep > 2 ? '#0B0F19' : '#E2E8F0',
            color: currentStep === 2 || currentStep > 2 ? '#FFFFFF' : '#64748B',
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          {currentStep > 2 ? '✓' : '2'}
        </div>
        <div className="step-tracker-text">
          <div className="step-tracker-sub" style={{ color: currentStep === 2 ? '#FF5500' : '#64748B' }}>
            STEP 2
          </div>
          <div className="step-tracker-name" style={{ fontWeight: currentStep === 2 ? 800 : 600, color: currentStep === 2 ? '#0B0F19' : '#64748B' }}>
            <span className="step-name-full">Builder Details ({participantsCount})</span>
            <span className="step-name-short">Builders ({participantsCount})</span>
          </div>
        </div>
      </button>

      <div
        className="step-tracker-divider"
        style={{ background: currentStep > 2 ? '#0B0F19' : '#E2E8F0' }}
      />

      {/* Step 3 */}
      <button
        type="button"
        onClick={() => onGoToStep(3)}
        className={`step-tracker-item ${currentStep === 3 ? 'active' : ''}`}
      >
        <div
          className="step-tracker-badge"
          style={{
            background: currentStep === 3 ? '#FF5500' : '#E2E8F0',
            color: currentStep === 3 ? '#FFFFFF' : '#64748B',
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          3
        </div>
        <div className="step-tracker-text">
          <div className="step-tracker-sub" style={{ color: currentStep === 3 ? '#FF5500' : '#64748B' }}>
            STEP 3
          </div>
          <div className="step-tracker-name" style={{ fontWeight: currentStep === 3 ? 800 : 600, color: currentStep === 3 ? '#0B0F19' : '#64748B' }}>
            <span className="step-name-full">{deferCheckout ? 'Review & Save' : 'Review & Pay'}</span>
            <span className="step-name-short">{deferCheckout ? 'Review' : 'Pay'}</span>
          </div>
        </div>
      </button>
    </div>
  );
}
