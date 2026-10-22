import React, { useState, useEffect } from 'react';
import type {
  Participant,
  SolutionMedium,
  PaymentProvider,
  RegistrationFormProps,
  RegistrationSuccessData,
} from './registration/types';
import {
  sanitizePhone,
  validateTeamName,
  validateProblemTitle,
  validateSquadRoster,
} from '../utils/validations';
import StepTracker from './registration/StepTracker';
import Step1Identity from './registration/Step1Identity';
import Step2Roster from './registration/Step2Roster';
import Step3Review from './registration/Step3Review';
import RegistrationSuccess from './registration/RegistrationSuccess';
import './registration/registration.css';

export type { RegistrationFormProps, Participant, SolutionMedium, PaymentProvider };

type CashfreeCheckoutResult = {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: unknown;
};

type CashfreeCheckout = {
  checkout: (options: { paymentSessionId: string; redirectTarget: '_modal' }) => Promise<CashfreeCheckoutResult>;
};

type CashfreeFactory = (options: { mode: 'sandbox' | 'production' }) => CashfreeCheckout;

const CASHFREE_SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

function loadCashfreeCheckout(): Promise<CashfreeFactory> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Cashfree checkout is only available in a browser.'));

  const existing = (window as Window & { Cashfree?: CashfreeFactory }).Cashfree;
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const script = document.querySelector<HTMLScriptElement>('script[data-cashfree-checkout]') || document.createElement('script');
    const finish = () => {
      const factory = (window as Window & { Cashfree?: CashfreeFactory }).Cashfree;
      if (factory) resolve(factory);
      else reject(new Error('Cashfree checkout did not load. Please disable blocking extensions and try again.'));
    };

    if (script.dataset.cashfreeCheckout) {
      script.addEventListener('load', finish, { once: true });
      script.addEventListener('error', () => reject(new Error('Cashfree checkout could not be loaded.')), { once: true });
      return;
    }

    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.dataset.cashfreeCheckout = 'true';
    script.addEventListener('load', finish, { once: true });
    script.addEventListener('error', () => reject(new Error('Cashfree checkout could not be loaded.')), { once: true });
    document.head.appendChild(script);
  });
}

export default function RegistrationForm({
  initialCaptain,
  onSuccess,
  onCancel,
  isInsideDashboard,
  endpoint = '/api/registrations',
  authToken,
  registrationLabel = 'SQUAD REGISTRATION',
  spotPaymentMode,
}: RegistrationFormProps = {}) {
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [teamName, setTeamName] = useState('');
  const [problemTitle, setProblemTitle] = useState('');
  const [solutionMedium, setSolutionMedium] = useState<SolutionMedium>('software');
  const [hardwareDetails, setHardwareDetails] = useState('');
  const [preferredProvider, setPreferredProvider] = useState<PaymentProvider>('razorpay');
  const [consent, setConsent] = useState(false);

  const [participants, setParticipants] = useState<Participant[]>([
    {
      name: initialCaptain?.name || '',
      email: initialCaptain?.email || '',
      phone: sanitizePhone(initialCaptain?.phone),
      college: initialCaptain?.college || '',
      degree: 'B.Tech / B.E.',
      graduationYear: 2026,
      isCaptain: true,
    },
  ]);

  useEffect(() => {
    if (spotPaymentMode === 'cash') setPreferredProvider('cash_on_site');
  }, [spotPaymentMode]);

  useEffect(() => {
    if (initialCaptain) {
      setParticipants((prev) => {
        if (prev.length > 0) {
          const updated = [...prev];
          updated[0] = {
            ...updated[0],
            name: updated[0].name || initialCaptain.name || '',
            email: updated[0].email || initialCaptain.email || '',
            phone: updated[0].phone || sanitizePhone(initialCaptain.phone),
            college: updated[0].college || initialCaptain.college || '',
          };
          return updated;
        }
        return prev;
      });
    }
  }, [initialCaptain?.name, initialCaptain?.email, initialCaptain?.phone, initialCaptain?.college]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<RegistrationSuccessData | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  const addParticipant = () => {
    if (participants.length >= 5) return;
    setParticipants([
      ...participants,
      {
        name: '',
        email: '',
        phone: '',
        college: participants[0]?.college || '',
        degree: 'B.Tech / B.E.',
        graduationYear: 2026,
        isCaptain: false,
      },
    ]);
  };

  const removeParticipant = (index: number) => {
    if (participants.length <= 1) return;
    const updated = participants.filter((_, i) => i !== index);
    if (!updated.some((p) => p.isCaptain)) {
      updated[0].isCaptain = true;
    }
    setParticipants(updated);
  };

  const updateParticipant = (index: number, field: keyof Participant, value: any) => {
    const updated = [...participants];
    updated[index] = { ...updated[index], [field]: value };
    setParticipants(updated);
  };

  const validateStep1 = () => {
    setErrorMsg(null);
    const teamRes = validateTeamName(teamName);
    if (!teamRes.valid) {
      setErrorMsg(teamRes.error || 'Invalid Squad Name.');
      return false;
    }

    const problemRes = validateProblemTitle(problemTitle);
    if (!problemRes.valid) {
      setErrorMsg(problemRes.error || 'Invalid Problem Statement.');
      return false;
    }

    if ((solutionMedium === 'hardware' || solutionMedium === 'hybrid') && hardwareDetails.trim().length > 1000) {
      setErrorMsg('Hardware safety notes cannot exceed 1000 characters.');
      return false;
    }

    return true;
  };

  const validateStep2 = () => {
    setErrorMsg(null);
    const rosterRes = validateSquadRoster(participants);
    if (!rosterRes.valid) {
      setErrorMsg(rosterRes.error || 'Invalid squad member details.');
      return false;
    }
    return true;
  };

  const goToStep = (stepNumber: 1 | 2 | 3) => {
    if (stepNumber === 2 && currentStep === 1) {
      if (!validateStep1()) return;
    }
    if (stepNumber === 3) {
      if (currentStep === 1 && !validateStep1()) return;
      if (!validateStep2()) return;
    }
    setErrorMsg(null);
    setCurrentStep(stepNumber);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }
    if (!validateStep2()) {
      setCurrentStep(2);
      return;
    }
    if (!consent) {
      setErrorMsg('Please confirm Captain authorization by checking the verification box.');
      return;
    }

    setLoading(true);

    try {
      const apiBase =
        (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
        import.meta.env.PUBLIC_API_URL ||
        'https://vayuthonapi.genmitra.com';

      const token = authToken ?? (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

      const payload = {
        teamName: teamName.trim(),
        problemStatementTitle: problemTitle.trim(),
        solutionMedium,
        captainConsent: true,
        hardwareDetails: hardwareDetails.trim() || undefined,
        preferredProvider,
        participants: participants.map((p) => ({
          name: p.name.trim(),
          email: p.email.trim().toLowerCase(),
          phone: p.phone.trim(),
          college: p.college.trim(),
          degree: p.degree.trim(),
          graduationYear: p.graduationYear,
          isCaptain: p.isCaptain,
        })),
      };

      const res = await fetch(`${apiBase}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit squad registration.');
      }

      const result = data.data || data;
      setSuccessData(result);

      if (onSuccess && result.status === 'confirmed') {
        onSuccess(result);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchPayment = async () => {
    if (!successData?.payment) return;
    setVerifyingPayment(true);
    setErrorMsg(null);

    try {
      const apiBase =
        (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
        import.meta.env.PUBLIC_API_URL ||
        'https://vayuthonapi.genmitra.com';

      const orderId = successData.payment.orderId;

      if (!orderId) throw new Error('Payment order is missing. Please contact event administration.');

      if (successData.payment.provider === 'cashfree') {
        const paymentSessionId = successData.payment.paymentSessionId;
        if (!paymentSessionId) {
          throw new Error('Cashfree did not return a checkout session. Please try registering again or contact event administration.');
        }

        const Cashfree = await loadCashfreeCheckout();
        const mode = import.meta.env.PUBLIC_CASHFREE_MODE === 'production' ? 'production' : 'sandbox';
        const checkoutResult = await Cashfree({ mode }).checkout({
          paymentSessionId,
          redirectTarget: '_modal',
        });

        if (checkoutResult.error) {
          throw new Error(checkoutResult.error.message || 'Cashfree checkout could not be opened.');
        }

        // Closing the modal or an incomplete attempt is not a successful
        // payment. Leave the squad pending and let the captain retry safely.
        if (!checkoutResult.paymentDetails) return;
      }

      const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
      const verifyRes = await fetch(`${apiBase}/api/payments/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId,
          provider: successData.payment.provider,
        }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.error || 'Payment verification failed.');
      }

      const updated = {
        ...successData,
        status: 'confirmed',
        payment: { ...successData.payment, status: 'paid' },
      };
      setSuccessData(updated);

      if (onSuccess) {
        onSuccess(updated);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Payment processing error.');
    } finally {
      setVerifyingPayment(false);
    }
  };

  if (successData) {
    return (
      <RegistrationSuccess
        successData={successData}
        teamName={teamName}
        isInsideDashboard={isInsideDashboard}
        verifyingPayment={verifyingPayment}
        onLaunchPayment={handleLaunchPayment}
        onSuccess={onSuccess}
      />
    );
  }

  return (
    <div
      className={`reg-card ${
        isInsideDashboard ? 'reg-card-dashboard' : 'reg-card-standalone'
      }`}
    >
      {/* Container Header */}
      <div className="reg-header">
        <div>
          <span className="reg-tag">
            // {registrationLabel} • STEP {currentStep} OF 3
          </span>
          <h2 className="reg-title">
            {currentStep === 1 && 'Squad Identity & Challenge'}
            {currentStep === 2 && `Squad Roster (${participants.length} / 5)`}
            {currentStep === 3 && 'Review & Finalize Squad'}
          </h2>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="btn-builder-white"
            style={{ fontSize: '12px', padding: '6px 14px', cursor: 'pointer' }}
          >
            ✕ Close
          </button>
        )}
      </div>

      {/* Reusable Step Tracker */}
      <StepTracker
        currentStep={currentStep}
        participantsCount={participants.length}
        onGoToStep={goToStep}
      />

      {errorMsg && (
        <div className="reg-error-box">
          <span
            style={{
              background: '#FEE2E2',
              color: '#DC2626',
              width: '24px',
              height: '24px',
              borderRadius: '6px',
              border: '1px solid #FCA5A5',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            !
          </span>
          <span>{errorMsg}</span>
        </div>
      )}

      {currentStep === 1 && (
        <Step1Identity
          teamName={teamName}
          setTeamName={setTeamName}
          solutionMedium={solutionMedium}
          setSolutionMedium={setSolutionMedium}
          problemTitle={problemTitle}
          setProblemTitle={setProblemTitle}
          hardwareDetails={hardwareDetails}
          setHardwareDetails={setHardwareDetails}
          onNext={() => {
            if (validateStep1()) setCurrentStep(2);
          }}
          onCancel={onCancel}
        />
      )}

      {currentStep === 2 && (
        <Step2Roster
          participants={participants}
          addParticipant={addParticipant}
          removeParticipant={removeParticipant}
          updateParticipant={updateParticipant}
          onNext={() => {
            if (validateStep2()) setCurrentStep(3);
          }}
          onBack={() => setCurrentStep(1)}
        />
      )}

      {currentStep === 3 && (
        <Step3Review
          teamName={teamName}
          solutionMedium={solutionMedium}
          problemTitle={problemTitle}
          hardwareDetails={hardwareDetails}
          participants={participants}
          preferredProvider={preferredProvider}
          setPreferredProvider={setPreferredProvider}
          consent={consent}
          setConsent={setConsent}
          loading={loading}
          onSubmit={handleSubmit}
        onBack={() => setCurrentStep(2)}
          spotPaymentMode={spotPaymentMode}
        />
      )}
    </div>
  );
}
