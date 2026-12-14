import { isPublicRegistrationClosed, NEXT_EDITION_INTEREST_HREF, NEXT_EDITION_INTEREST_LABEL } from '../utils/runtime-config';
import { REGISTRATION_PLANS, type RegistrationPlan } from '../../../shared/registration-plans';
import { resolveApiBase } from '../utils/api-base';
import { publicCapacityMessage, CAPACITY_FULL_MESSAGE, isRegistrationCapacityFailure, type RegistrationCapacity } from '../../../shared/registration-capacity';
import { allChoices, type ConsentChoices } from '../../../shared/consent';
import React, { useState, useEffect, useRef, useId } from 'react';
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
import { getCashfreeMode, loadCashfreeCheckout } from '../utils/cashfree';
import { openRazorpayCheckout } from '../utils/razorpay';
import './registration/registration.css';

export type { RegistrationFormProps, Participant, SolutionMedium, PaymentProvider };

type OwnWaitlist = { status: 'waiting'; position: number } | { status: 'registered' | 'closed' | 'account_preview' };

type RegistrationDraft = {
  teamName: string;
  plan: 'team_pass' | 'team_pass_meals';
  problemTitle: string;
  solutionMedium: SolutionMedium;
  hardwareDetails: string;
  preferredProvider: PaymentProvider;
  couponCode: string;
  theme: string;
  referralCode: string;
  participants: Participant[];
  currentStep: 1 | 2;
};

function readRegistrationDraft(key: string): RegistrationDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !value.draft || !Array.isArray(value.draft.participants)) return null;
    return value.draft as RegistrationDraft;
  } catch {
    return null;
  }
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
  enabledGateways: propGateways,
}: RegistrationFormProps = {}) {
  const deferCheckout = endpoint === '/api/registrations';
  const [publicRegistrationClosed, setPublicRegistrationClosed] = useState(false);
  const draftKey = `vayuthon-registration-draft-v1:${endpoint}:${spotPaymentMode || 'public'}`;
  const [draftReady, setDraftReady] = useState(false);
  const hasRestoredDraft = useRef(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [registrationCapacity, setRegistrationCapacity] = useState<RegistrationCapacity | null>(null);
  const [completingPaymentCount, setCompletingPaymentCount] = useState<number | null>(null);
  const [blockedAtCheckout, setBlockedAtCheckout] = useState(false);
  const [waitlistSubmitted, setWaitlistSubmitted] = useState(false);
  const [waitlistLookup, setWaitlistLookup] = useState<{ token: string; allowed: boolean; waitlist: OwnWaitlist | null; error?: boolean } | null>(null);
  const [waitlistRefresh, setWaitlistRefresh] = useState(0);
  const canCheckGrant = Boolean(isInsideDashboard && authToken && deferCheckout);
  const privateWaitlist = canCheckGrant && waitlistLookup?.token === authToken ? waitlistLookup : null;
  const hasWaitlistGrant = privateWaitlist?.allowed === true;
  const ownWaitlist = privateWaitlist?.waitlist;
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);
  const [waitlistName, setWaitlistName] = useState(initialCaptain?.name || '');
  const [waitlistEmail, setWaitlistEmail] = useState(initialCaptain?.email || '');
  const [waitlistPhone, setWaitlistPhone] = useState(initialCaptain?.phone || '');
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [teamName, setTeamName] = useState('');
  const [plan, setPlan] = useState<'team_pass' | 'team_pass_meals'>('team_pass');
  const [spotPlans, setSpotPlans] = useState<(RegistrationPlan & { surcharge: number })[]>([]);
  const [mealsSoldOut, setMealsSoldOut] = useState(false);
  const planPrices = spotPaymentMode
    ? Object.fromEntries(spotPlans.map(item => [item.id, item.price]))
    : { team_pass: REGISTRATION_PLANS.team_pass.price, team_pass_meals: REGISTRATION_PLANS.team_pass_meals.price };
  const [problemTitle, setProblemTitle] = useState('');
  const [solutionMedium, setSolutionMedium] = useState<SolutionMedium>('software');
  const [hardwareDetails, setHardwareDetails] = useState('');
  const [preferredProvider, setPreferredProvider] = useState<PaymentProvider>('razorpay');
  const [couponCode, setCouponCode] = useState('');
  const [theme, setTheme] = useState('Open Innovation');
  const [referralCode, setReferralCode] = useState('');
  const [referralValidation, setReferralValidation] = useState<{ status: 'idle' | 'checking' | 'valid' | 'invalid' | 'unavailable'; name?: string }>({ status: 'idle' });
  const [referralRetryVersion, setReferralRetryVersion] = useState(0);
  const [consents] = useState<ConsentChoices>({});
  const [gateways, setGateways] = useState<Array<'razorpay' | 'cashfree'>>(
    propGateways || ['razorpay', 'cashfree']
  );

  const apiBase = resolveApiBase();

  useEffect(() => {
    const code = referralCode.trim().toUpperCase();
    if (!code) {
      setReferralValidation({ status: 'idle' });
      return;
    }
    setReferralValidation({ status: 'checking' });
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`${apiBase}/api/referrals/validate/${encodeURIComponent(code)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.valid !== 'boolean') throw new Error('Referral validation unavailable');
        if (!controller.signal.aborted) {
          setReferralValidation(data.valid
            ? { status: 'valid', name: data.name }
            : { status: 'invalid' });
        }
      } catch {
        if (!controller.signal.aborted) setReferralValidation({ status: 'unavailable' });
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [referralCode, apiBase, referralRetryVersion]);

  useEffect(() => {
    if (propGateways && propGateways.length > 0) {
      setGateways(propGateways);
    }
    const controller = new AbortController();
    let lastAttempt = -Infinity;
    let cutoffTimer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const loadConfig = async () => {
      const now = performance.now();
      if (document.hidden || inFlight || now - lastAttempt < 20_000) return;
      lastAttempt = now;
      inFlight = true;
      try {
        const res = await fetch(`${apiBase}/api/config`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        });
        if (res.ok) {
          const data = await res.json();
          if (controller.signal.aborted) return;
          clearTimeout(cutoffTimer);
          const registration = data.config;
          const syncClosure = () => setPublicRegistrationClosed(isPublicRegistrationClosed(registration));
          syncClosure();
          const cutoffDelay = Date.parse(registration?.registrationCloseAt || '') - Date.now();
          if (Number.isFinite(cutoffDelay) && cutoffDelay > 0 && cutoffDelay <= 2_147_483_647) {
            cutoffTimer = setTimeout(syncClosure, cutoffDelay);
          }
          setRegistrationCapacity(data.config?.registrationCapacity || null);
          const configuredMealsPlan = Array.isArray(data.config?.registrationPlans)
            ? data.config.registrationPlans.find((item: any) => item.id === 'team_pass_meals')
            : null;
          const soldOut = configuredMealsPlan?.active === false;
          setMealsSoldOut(soldOut);
          if (soldOut) setPlan(current => current === 'team_pass_meals' ? 'team_pass' : current);
          if (data.config?.completingPaymentCount !== undefined) {
            setCompletingPaymentCount(data.config.completingPaymentCount);
          }
          if (spotPaymentMode) {
            setSpotPlans(data.config?.spotRegistrationPlans || []);
            setGateways(data.config?.publicCheckoutEnabled
              ? (data.config?.enabledPaymentGateways || []).filter((gateway: string) => gateway === 'razorpay' || gateway === 'cashfree')
              : []);
          } else if (!propGateways?.length && Array.isArray(data.config?.enabledPaymentGateways)) {
            const valid = data.config.enabledPaymentGateways.filter(
              (g: string) => g === 'razorpay' || g === 'cashfree'
            );
            if (valid.length > 0) {
              setGateways(valid);
            }
          }
        }
      } catch { } finally { inFlight = false; }
    };
    void loadConfig();
    window.addEventListener('focus', loadConfig);
    return () => {
      controller.abort();
      window.removeEventListener('focus', loadConfig);
      clearTimeout(cutoffTimer);
    };
  }, [propGateways, spotPaymentMode]);

  useEffect(() => {
    if (!canCheckGrant || !authToken || (!registrationCapacity?.full && !blockedAtCheckout)) return;
    const controller = new AbortController();
    setWaitlistLookup(current => current?.token === authToken && (current.waitlist || current.allowed) ? current : null);
    let lastCheck = 0;
    const check = async () => {
      lastCheck = Date.now();
      try {
        const response = await fetch(`${apiBase}/api/registrations/waitlist-access`, {
          headers: { Authorization: `Bearer ${authToken}` }, signal: controller.signal, cache: 'no-store',
        });
        const result = await response.json();
        if (!response.ok || result.success !== true) throw new Error('Waitlist status unavailable');
        const entry = result.waitlist;
        const valid = entry?.status === 'registered' || entry?.status === 'closed' || entry?.status === 'account_preview'
          || (entry?.status === 'waiting' && Number.isSafeInteger(entry.position) && entry.position > 0);
        // Missing status must not open the signup form. An explicit grant
        // can still open registration if an older API omits queue status.
        if (entry !== null && !valid && result.allowed !== true) throw new Error('Waitlist status unavailable');
        if (!controller.signal.aborted) setWaitlistLookup({ token: authToken, allowed: result.allowed === true, waitlist: valid ? entry : null });
      } catch {
        if (!controller.signal.aborted) setWaitlistLookup({ token: authToken, allowed: false, waitlist: null, error: true });
      }
    };
    const refreshOnReturn = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck >= 5000) {
        lastCheck = Date.now();
        setWaitlistRefresh(value => value + 1);
      }
    };
    void check();
    window.addEventListener('focus', refreshOnReturn);
    window.addEventListener('pageshow', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refreshOnReturn);
      window.removeEventListener('pageshow', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [canCheckGrant, authToken, apiBase, registrationCapacity?.full, blockedAtCheckout, waitlistRefresh]);

  useEffect(() => {
    if (mealsSoldOut && plan === 'team_pass_meals') setPlan('team_pass');
  }, [mealsSoldOut, plan]);

  useEffect(() => {
    if (spotPaymentMode === 'cash' || (spotPaymentMode === 'both' && (!gateways.length || preferredProvider === 'cash_on_site'))) {
      setPreferredProvider('cash_on_site');
    } else if (gateways.length > 0 && !gateways.includes(preferredProvider as any)) {
      setPreferredProvider(gateways[0]);
    }
  }, [spotPaymentMode, gateways, preferredProvider]);

  const [participants, setParticipants] = useState<Participant[]>([
    {
      name: initialCaptain?.name || '',
      email: initialCaptain?.email || '',
      phone: sanitizePhone(initialCaptain?.phone),
      participantStatus: initialCaptain?.participantStatus || 'student',
      college: initialCaptain?.college || '',
      collegeId: initialCaptain?.collegeId || undefined,
      degree: initialCaptain?.degree || 'B.Tech / B.E.',
      graduationYear: initialCaptain?.graduationYear ?? 2026,
      organization: initialCaptain?.organization || '',
      jobRole: initialCaptain?.jobRole || '',
      isCaptain: true,
    },
  ]);

  useEffect(() => {
    if (!draftReady || hasRestoredDraft.current) return;
    const draft = readRegistrationDraft(draftKey);
    if (draft) {
      hasRestoredDraft.current = true;
      setTeamName(typeof draft.teamName === 'string' ? draft.teamName : '');
      if (draft.plan === 'team_pass' || draft.plan === 'team_pass_meals') setPlan(draft.plan);
      setProblemTitle(typeof draft.problemTitle === 'string' ? draft.problemTitle : '');
      if (['software', 'hardware', 'hybrid', 'deeptech_other'].includes(draft.solutionMedium)) setSolutionMedium(draft.solutionMedium);
      setHardwareDetails(typeof draft.hardwareDetails === 'string' ? draft.hardwareDetails : '');
      if (['razorpay', 'cashfree', 'cash_on_site'].includes(draft.preferredProvider)) setPreferredProvider(draft.preferredProvider);
      setCouponCode(typeof draft.couponCode === 'string' ? draft.couponCode : '');
      setTheme(typeof draft.theme === 'string' ? draft.theme : 'Open Innovation');
      setReferralCode(typeof draft.referralCode === 'string' ? draft.referralCode : '');
      const roster = draft.participants.filter((participant: any) => participant && typeof participant === 'object' && typeof participant.name === 'string');
      if (roster.length > 0 && roster.length <= 5) setParticipants(roster);
      setCurrentStep(draft.currentStep === 2 ? 2 : 1);
      setDraftSaved(true);
    }
  }, [draftKey, draftReady]);

  useEffect(() => {
    if (!draftReady || hasRestoredDraft.current) return;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const colId = params.get('college');
      const colName = params.get('name') || params.get('collegeName');
      const ref = params.get('ref');
      const th = params.get('theme');
      const p = params.get('plan');
      if (p === 'team_pass_meals' || p === 'team_pass') {
        setPlan(p);
      }
      if (ref) {
        setReferralCode(ref.trim().toUpperCase());
      } else {
        const storedRef = localStorage.getItem('vayuthon_ref');
        if (storedRef) {
          setReferralCode(storedRef.trim().toUpperCase());
        } else {
          const cookieMatch = document.cookie.match(/(?:^|;\s*)vayuthon_ref=([^;]+)/);
          if (cookieMatch && cookieMatch[1]) {
            setReferralCode(decodeURIComponent(cookieMatch[1]).trim().toUpperCase());
          }
        }
      }
      if (th) setTheme(th);
      if (colId || colName) {
        setParticipants((prev) => {
          if (prev.length > 0) {
            const updated = [...prev];
            updated[0] = {
              ...updated[0],
              college: colName || updated[0].college,
              collegeId: colId || updated[0].collegeId,
            };
            return updated;
          }
          return prev;
        });
      }
    }
  }, [draftKey, draftReady]);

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
            participantStatus: updated[0].participantStatus || initialCaptain.participantStatus || 'student',
            college: updated[0].college || initialCaptain.college || '',
            collegeId: updated[0].collegeId || initialCaptain.collegeId || undefined,
            degree: updated[0].degree || initialCaptain.degree || 'B.Tech / B.E.',
            graduationYear: updated[0].graduationYear ?? initialCaptain.graduationYear ?? 2026,
            organization: updated[0].organization || initialCaptain.organization || '',
            jobRole: updated[0].jobRole || initialCaptain.jobRole || '',
          };
          return updated;
        }
        return prev;
      });
    }
  }, [
    initialCaptain?.name,
    initialCaptain?.email,
    initialCaptain?.phone,
    initialCaptain?.participantStatus,
    initialCaptain?.college,
    initialCaptain?.collegeId,
    initialCaptain?.degree,
    initialCaptain?.graduationYear,
    initialCaptain?.organization,
    initialCaptain?.jobRole,
  ]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fieldPrefix = useId();
  const [errorField, setErrorField] = useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (errorMsg) errorSummaryRef.current?.focus();
  }, [errorMsg]);
  const [successData, setSuccessData] = useState<RegistrationSuccessData | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  useEffect(() => {
    // Let the restore effect below read and apply any draft first. Setting
    // hasRestoredDraft here caused that effect to mistake saved data for an
    // already-applied draft and skip restoration entirely.
    setDraftReady(true);
  }, [draftKey]);

  // Persist details in this browser; consent must be given again after resume.
  useEffect(() => {
    if (!draftReady || successData || typeof window === 'undefined') return;
    setDraftSaved(false);
    const timer = window.setTimeout(() => {
      const draft: RegistrationDraft = {
        teamName, plan, problemTitle, solutionMedium, hardwareDetails,
        preferredProvider, couponCode, theme, referralCode, participants,
        currentStep: currentStep === 2 ? 2 : 1,
      };
      try {
        window.localStorage.setItem(draftKey, JSON.stringify({ version: 1, savedAt: new Date().toISOString(), draft }));
        setDraftSaved(true);
      } catch {
        setDraftSaved(false);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [draftKey, draftReady, teamName, plan, problemTitle, solutionMedium, hardwareDetails, preferredProvider, couponCode, theme, referralCode, participants, currentStep, successData]);

  const addParticipant = () => {
    if (participants.length >= 5) return;
    setErrorMsg(null);
    setErrorField(null);
    setParticipants([
      ...participants,
      {
        name: '',
        email: '',
        phone: '',
        participantStatus: 'student',
        organization: '',
        jobRole: '',
        college: participants[0]?.college || '',
        collegeId: participants[0]?.collegeId,
        degree: 'B.Tech / B.E.',
        graduationYear: 2026,
        isCaptain: false,
      },
    ]);
  };

  const removeParticipant = (index: number) => {
    if (participants.length <= 1) return;
    setErrorMsg(null);
    setErrorField(null);
    const updated = participants.filter((_, i) => i !== index);
    if (!updated.some((p) => p.isCaptain)) {
      updated[0].isCaptain = true;
    }
    setParticipants(updated);
  };

  const updateParticipant = (index: number, field: keyof Participant, value: any) => {
    // Clear stale roster validation as soon as the user corrects any field.
    setErrorMsg(null);
    setErrorField(null);
    setParticipants(previous => previous.map((participant, i) => i === index ? { ...participant, [field]: value } : participant));
  };

  const validateStep1 = () => {
    setErrorMsg(null);
    setErrorField(null);
    const teamRes = validateTeamName(teamName);
    if (!teamRes.valid) {
      setErrorField(`${fieldPrefix}-team-name`);
      setErrorMsg(teamRes.error || 'Invalid Squad Name.');
      return false;
    }

    const problemRes = validateProblemTitle(problemTitle);
    if (!problemRes.valid) {
      setErrorField(`${fieldPrefix}-problem-title`);
      setErrorMsg(problemRes.error || 'Invalid Problem Statement.');
      return false;
    }

    if ((solutionMedium === 'hardware' || solutionMedium === 'hybrid') && hardwareDetails.trim().length > 1000) {
      setErrorField(`${fieldPrefix}-hardware-details`);
      setErrorMsg('Hardware safety notes cannot exceed 1000 characters.');
      return false;
    }

    return true;
  };

  const validateStep2 = () => {
    setErrorMsg(null);
    setErrorField(null);
    const rosterRes = validateSquadRoster(participants);
    if (!rosterRes.valid) {
      setErrorField(`${fieldPrefix}-roster`);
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

  const handleSubmit = async (choices = consents) => {
    setErrorMsg(null);

    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }
    if (!validateStep2()) {
      setCurrentStep(2);
      return;
    }
    if (!choices.event_processing || !choices.age_18_declaration) { setErrorMsg('Consent is required.'); return; }

    if (spotPaymentMode && planPrices[plan] === undefined) {
      setErrorMsg('Spot prices are unavailable. Refresh and try again.');
      return;
    }
    if (spotPaymentMode === 'portal' && gateways.length === 0) {
      setErrorMsg('No online payment gateway is enabled for spot registration.');
      return;
    }
    if (registrationCapacity?.full && !hasWaitlistGrant) { setErrorMsg(CAPACITY_FULL_MESSAGE); return; }
    setLoading(true);

    try {
      const token = authToken ?? (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

      let attribution: Record<string, any> | undefined = undefined;
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('vayuthon_attribution');
          if (raw) attribution = JSON.parse(raw);
        } catch (_) { }
        if (!attribution) {
          const match = document.cookie.match(/(?:^|;\s*)vayuthon_attr=([^;]+)/);
          if (match && match[1]) {
            try {
              attribution = JSON.parse(decodeURIComponent(match[1]));
            } catch (_) { }
          }
        }
        if (!attribution) {
          const sp = new URLSearchParams(window.location.search);
          if (sp.get('utm_source') || sp.get('utm_campaign')) {
            attribution = {
              utmSource: sp.get('utm_source') || undefined,
              utmMedium: sp.get('utm_medium') || undefined,
              utmCampaign: sp.get('utm_campaign') || undefined,
              referrer: document.referrer || undefined,
              landingPath: window.location.pathname,
            };
          }
        }
      }

      const payload = {
        plan,
        expectedPrice: planPrices[plan],
        teamName: teamName.trim(),
        problemStatementTitle: problemTitle.trim(),
        solutionMedium,
        captainConsent: true,
        consents: allChoices(choices),
        hardwareDetails: hardwareDetails.trim() || undefined,
        preferredProvider: deferCheckout ? undefined : preferredProvider,
        couponCode: couponCode.trim() || undefined,
        theme: theme.trim() || undefined,
        referralCode: referralCode.trim() || undefined,
        attribution,
        participants: participants.map((p) => ({
          name: p.name.trim(),
          email: p.email.trim().toLowerCase(),
          phone: p.phone.trim(),
          participantStatus: p.participantStatus || 'student',
          organization: p.organization?.trim() || '',
          jobRole: p.jobRole?.trim() || '',
          college: p.college.trim(),
          collegeId: p.collegeId || undefined,
          degree: p.degree.trim(),
          graduationYear: p.graduationYear,
          isCaptain: p.isCaptain,
          theme: theme.trim() || undefined,
          referralCode: referralCode.trim() || undefined,

        })),
      };

      const res = await fetch(`${apiBase}${hasWaitlistGrant ? '/api/registrations/waitlist-register' : endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        if (res.status === 409 && data?.code === 'SQUAD_NAME_TAKEN') {
          setCurrentStep(1);
          setErrorField(`${fieldPrefix}-team-name`);
          setErrorMsg('This squad name is already taken. Choose a different name.');
          return;
        }
        if (isRegistrationCapacityFailure(data)) {
          setBlockedAtCheckout(true);
          setRegistrationCapacity(prev => prev ? { ...prev, full: true } : { limit: null, confirmed: 0, remaining: 0, full: true });
          throw new Error('Registration full. Join the waitlist');
        }
        // The registration API returns Zod's flattened validation errors. Keep
        // those visible so a server-side rejection identifies the field the
        // captain needs to correct instead of showing only "Validation failed".
        const validationDetails = data?.details;
        if (data?.error === 'Validation failed' && validationDetails) {
          const fieldMessages = Object.entries(validationDetails.fieldErrors || {})
            .flatMap(([field, messages]) => {
              const label = field === 'participants' ? 'Member details' : field;
              return Array.isArray(messages) ? messages.map((message) => `${label}: ${message}`) : [];
            });
          const formMessages = Array.isArray(validationDetails.formErrors)
            ? validationDetails.formErrors
            : [];
          const messages = [...fieldMessages, ...formMessages];
          if (messages.length) throw new Error(messages.join(' '));
        }
        // The API keeps a stable top-level error label for registration
        // failures and includes the actionable server reason in `message`.
        // Show that reason instead of masking every failure as "Registration failed".
        const serverReason = ['Registration failed', 'Spot registration failed'].includes(data?.error)
          ? data.message
          : data?.error || data?.message;
        throw new Error(serverReason || `Registration request failed (${res.status}). Please try again.`);
      }

      const result = data.data || data;
      setSuccessData(result);
      try { window.localStorage.removeItem(draftKey); } catch { }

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
    setCheckoutNotice(null);

    try {
      const orderId = successData.payment.orderId;
      let paymentId: string | undefined;
      let signature: string | undefined;

      if (!orderId) throw new Error('Payment order is missing. Please contact event administration.');

      const isSimulated = orderId.startsWith('cf_sim_') || orderId.startsWith('order_sim_') || Boolean(successData.payment.paymentSessionId?.startsWith('session_sim_'));

      if (isSimulated) {
        paymentId = `sim_pay_${orderId}`;
        signature = `sim_sig_${orderId}`;
      } else if (successData.payment.provider === 'razorpay') {
        const checkoutKeyId = successData.payment.checkoutKeyId;
        if (!checkoutKeyId) throw new Error('Razorpay checkout is not configured. Please contact event administration.');
        const amountSubunits = Number(successData.payment.amountSubunits);
        if (!Number.isInteger(amountSubunits) || amountSubunits <= 0) throw new Error('Razorpay checkout amount is invalid. Please contact event administration.');
        const checkoutResult = await openRazorpayCheckout({
          keyId: checkoutKeyId,
          orderId,
          amountSubunits,
          currency: successData.payment.currency || 'INR',
          customer: {
            name: participants[0]?.name,
            email: participants[0]?.email,
            phone: participants[0]?.phone,
          },
        });
        if (!checkoutResult) {
          setCheckoutNotice('Checkout closed. Your registration is still saved and payment is pending.');
          return;
        }
        if (checkoutResult.razorpay_order_id !== orderId) throw new Error('Razorpay returned an unexpected order. Payment was not confirmed.');
        paymentId = checkoutResult.razorpay_payment_id;
        signature = checkoutResult.razorpay_signature;
      } else if (successData.payment.provider === 'cashfree') {
        const paymentSessionId = successData.payment.paymentSessionId;
        if (!paymentSessionId) {
          throw new Error('Cashfree did not return a checkout session. Please try registering again or contact event administration.');
        }

        const Cashfree = await loadCashfreeCheckout();
        const checkoutResult = await Cashfree({ mode: getCashfreeMode() }).checkout({
          paymentSessionId,
          redirectTarget: '_modal',
        });

        if (checkoutResult.error) {
          throw new Error(checkoutResult.error.message || 'Cashfree checkout could not be opened.');
        }

        // Closing the modal or an incomplete attempt is not a successful
        // payment. Leave the squad pending and let the captain retry safely.
        if (!checkoutResult.paymentDetails) {
          setCheckoutNotice('Checkout closed. Your registration is still saved. Check your payment status if you already paid.');
          return;
        }
      }

      const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
      const verifyRes = await fetch(`${apiBase}/api/payments/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId,
          provider: successData.payment.provider,
          paymentId,
          signature,
        }),
      });

      const verifyData = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok || !verifyData?.success) {
        if (isRegistrationCapacityFailure(verifyData)) {
          setBlockedAtCheckout(true);
          setRegistrationCapacity(prev => prev ? { ...prev, full: true } : { limit: null, confirmed: 0, remaining: 0, full: true });
          throw new Error('Registration full. Join the waitlist');
        }
        throw new Error(verifyData?.error || 'Payment verification failed.');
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
      setCheckoutNotice('Your registration is saved. If you completed payment, check its status before trying again.');
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleJoinWaitlist = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (waitlistLoading || waitlistSubmitted || (canCheckGrant && (!privateWaitlist || privateWaitlist.error || ownWaitlist))) return;
    setWaitlistLoading(true);
    setWaitlistMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/registrations/waitlist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(canCheckGrant ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          name: waitlistName || participants[0]?.name || 'Builder',
          email: canCheckGrant ? initialCaptain?.email : (waitlistEmail || participants[0]?.email),
          phone: waitlistPhone || participants[0]?.phone,
          squadDetails: {
            teamName: teamName || undefined,
            problemTitle: problemTitle || undefined,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWaitlistSubmitted(true);
        if (canCheckGrant) setWaitlistRefresh(value => value + 1);
      } else {
        setWaitlistMsg(data.error || 'Failed to join waitlist. Please try again.');
      }
    } catch (err: any) {
      setWaitlistMsg(err.message || 'Network error joining waitlist.');
    } finally {
      setWaitlistLoading(false);
    }
  };

  if (successData && !blockedAtCheckout) {
    return (
      <RegistrationSuccess
        successData={successData}
        teamName={teamName}
        isInsideDashboard={isInsideDashboard}
        verifyingPayment={verifyingPayment}
        paymentError={errorMsg}
        checkoutNotice={checkoutNotice}
        onLaunchPayment={handleLaunchPayment}
        onSuccess={onSuccess}
        blockedAtCheckout={blockedAtCheckout}
        onJoinWaitlist={() => setBlockedAtCheckout(true)}
      />
    );
  }

  if (deferCheckout && publicRegistrationClosed) {
    return (
      <div className="reg-card">
        <h2>Registration for the 2026 edition is closed</h2>
        <p>Leave your email if you’d like registration news for the next VAYUTHON. This doesn’t reserve a place.</p>
        <a className="btn-builder-orange" href={NEXT_EDITION_INTEREST_HREF}>{NEXT_EDITION_INTEREST_LABEL}</a>
        {onCancel && <button type="button" className="btn-builder-white" onClick={onCancel}>Back to dashboard</button>}
      </div>
    );
  }

  if ((registrationCapacity?.full && !hasWaitlistGrant) || blockedAtCheckout) {
    return (
      <div className="reg-card" role="status">
        <h2>{ownWaitlist || waitlistSubmitted ? 'Your waitlist status' : 'Registration full. Join the waitlist'}</h2>
        <p style={{ color: '#9A3412', fontWeight: 700, margin: '8px 0 16px' }}>
          {registrationCapacity ? publicCapacityMessage(registrationCapacity) : 'The confirmed-squad limit has been reached.'}
        </p>
        <p style={{ fontSize: '13.5px', color: '#475569', marginBottom: '20px', lineHeight: 1.5 }}>
          {ownWaitlist || waitlistSubmitted
            ? 'A waitlist entry does not reserve a squad spot. A spot is confirmed only after payment.'
            : 'All squad spots are currently taken. Join the waitlist to be notified if registration opens again.'}
        </p>

        {canCheckGrant && !privateWaitlist ? (
          <p>Checking your waitlist status…</p>
        ) : privateWaitlist?.error ? (
          <div role="alert"><p>Couldn’t check your waitlist status.</p><button type="button" className="btn-builder-white" onClick={() => setWaitlistRefresh(value => value + 1)}>Retry waitlist status</button></div>
        ) : ownWaitlist?.status === 'account_preview' ? (
          <div className="reg-alert">
            <h3>Waitlist status is unavailable in account preview</h3>
            <p>Captains can see their queue position by signing in directly. Staff can check the entry under Admin → Registration Follow-up → Waitlist.</p>
          </div>
        ) : ownWaitlist ? (
          <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: 12, padding: 20, textAlign: 'left' }}>
            {ownWaitlist.status === 'waiting' ? <>
              <h3>You’re on the waitlist</h3>
              <p><strong>Queue position: #{ownWaitlist.position}</strong></p>
              <p>Your position can change as squads register or receive access.</p>
            </> : ownWaitlist.status === 'registered' ? <>
              <h3>You already belong to a squad</h3>
              <p>Go to your squad dashboard to check registration or payment.</p>
            </> : <p>This waitlist entry is no longer active. Contact Helpdesk if you need help.</p>}
            <button type="button" className="btn-builder-white" onClick={() => setWaitlistRefresh(value => value + 1)}>Refresh waitlist status</button>
          </div>
        ) : waitlistSubmitted ? (
          <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', padding: '16px', borderRadius: '8px', fontWeight: 700, textAlign: 'center' }}>
            ✓ You have been added to the waitlist! We will email you immediately if registration places open up.
          </div>
        ) : (
          <form onSubmit={handleJoinWaitlist} style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: '#F8FAFC', padding: '20px', borderRadius: '12px', border: '1px solid #CBD5E1', textAlign: 'left' }}>
            <h3 style={{ margin: '0 0 4px', fontSize: '16px', color: '#0B0F19' }}>Priority Waitlist Application</h3>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#475569' }}>Full Name *</label>
              <input type="text" required value={waitlistName || participants[0]?.name || ''} onChange={e => setWaitlistName(e.target.value)} placeholder="Full Name" style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#475569' }}>Email Address *</label>
              <input type="email" required readOnly={canCheckGrant} value={canCheckGrant ? (initialCaptain?.email || '') : (waitlistEmail || participants[0]?.email || '')} onChange={e => setWaitlistEmail(e.target.value)} placeholder="name@domain.com" style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#475569' }}>Phone Number *</label>
              <input type="tel" required value={waitlistPhone || participants[0]?.phone || ''} onChange={e => setWaitlistPhone(e.target.value)} placeholder="10-digit mobile number" style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#475569' }}>Squad Name</label>
              <input type="text" value={teamName} onChange={e => setTeamName(e.target.value)} placeholder="Proposed Squad Name" style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', boxSizing: 'border-box' }} />
            </div>
            {waitlistMsg && <div style={{ color: '#DC2626', fontSize: '12px', fontWeight: 700 }}>{waitlistMsg}</div>}
            <button type="submit" disabled={waitlistLoading} className="btn-builder-orange" style={{ padding: '10px 20px', cursor: 'pointer', marginTop: '8px' }}>
              {waitlistLoading ? 'Submitting…' : 'Join Priority Waitlist →'}
            </button>
          </form>
        )}

        <div style={{ marginTop: '20px', display: 'flex', gap: '12px', justifyContent: 'center' }}>
          {onCancel && <button type="button" className="btn-builder-white" onClick={onCancel}>Back to dashboard</button>}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`reg-card ${isInsideDashboard ? 'reg-card-dashboard' : 'reg-card-standalone'
        }`}
    >
      {/* Container Header */}
      <div className="reg-header">
        <div>
          <span className="reg-tag">
            // {registrationLabel} • STEP {currentStep} OF 3
          </span>
          <h2 className="reg-title">
            {currentStep === 1 && '1. Choose Pass & Name Your Squad'}
            {currentStep === 2 && `2. Builder Details (${participants.length} of 5)`}
            {currentStep === 3 && '3. Review & Confirm Squad'}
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

      {completingPaymentCount !== null && completingPaymentCount > 0 && (
        <p role="status" style={{ padding: '10px 14px', background: '#FEF3C7', color: '#92400E', borderRadius: '8px', fontSize: '12.5px', fontWeight: 700, margin: '0 0 10px' }}>
          ⚡ {completingPaymentCount} {completingPaymentCount === 1 ? 'squad is' : 'squads are'} completing payment right now. Places are confirmed only after payment.
        </p>
      )}

      {hasWaitlistGrant && <p className="reg-alert" role="status">You have approval to register one squad before the registration deadline. Your spot is confirmed only after payment.</p>}
      {!hasWaitlistGrant && registrationCapacity?.limit != null && <p role="status" style={{ padding: '12px 14px', background: '#FFF7ED', color: '#9A3412', borderRadius: '8px', fontSize: '13px', fontWeight: 700, margin: '0 0 10px' }}>{publicCapacityMessage(registrationCapacity)}</p>}

      <p style={{ padding: '8px 12px', background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#475569', borderRadius: '6px', fontSize: '12px', fontWeight: 600, margin: '0 0 14px' }}>
        ⚠️ Your place is confirmed only after payment.
      </p>
      <p role="status" aria-live="polite" style={{ color: '#64748B', fontSize: '11px', margin: '-6px 0 12px', textAlign: 'right' }}>
        {draftSaved ? 'Draft saved on this device' : 'Saving draft…'}
      </p>

      {/* Reusable Step Tracker */}
      <StepTracker
        currentStep={currentStep}
        deferCheckout={deferCheckout}
        participantsCount={participants.length}
        onGoToStep={goToStep}
      />

      {errorMsg && (
        <div className="reg-error-box" ref={errorSummaryRef} tabIndex={-1} role="alert">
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
          <div>
            <span>{errorMsg}</span>
            {errorField && (
              <>{' '}<a href={`#${errorField}`} onClick={(event) => {
                event.preventDefault();
                document.getElementById(errorField)?.focus();
              }}>Go to field</a></>
            )}
          </div>
        </div>
      )}

      {currentStep === 1 && (
        <Step1Identity
          fieldPrefix={fieldPrefix}
          plan={plan}
          setPlan={setPlan}
          planPrices={planPrices}
          mealsSoldOut={mealsSoldOut}
          teamName={teamName}
          setTeamName={setTeamName}
          solutionMedium={solutionMedium}
          setSolutionMedium={setSolutionMedium}
          referralCode={referralCode}
          setReferralCode={setReferralCode}
          referralValidation={referralValidation}
          onRetryReferralValidation={() => setReferralRetryVersion(version => version + 1)}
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
          sectionId={`${fieldPrefix}-roster`}
          participants={participants}
          addParticipant={addParticipant}
          removeParticipant={removeParticipant}
          updateParticipant={updateParticipant}
          apiBase={apiBase}
          onNext={() => {
            if (validateStep2()) setCurrentStep(3);
          }}
          onBack={() => setCurrentStep(1)}
        />
      )}

      {currentStep === 3 && (
        <Step3Review
          plan={plan}
          planPrice={planPrices[plan]}
          spotSurcharge={spotPaymentMode ? spotPlans.find(item => item.id === plan)?.surcharge : undefined}
          teamName={teamName}
          solutionMedium={solutionMedium}
          problemTitle={problemTitle}
          hardwareDetails={hardwareDetails}
          participants={participants}
          preferredProvider={preferredProvider}
          setPreferredProvider={setPreferredProvider}
          loading={loading}
          onSubmit={handleSubmit}
          onBack={() => setCurrentStep(2)}
          spotPaymentMode={spotPaymentMode}
          deferCheckout={deferCheckout}
          enabledGateways={gateways}
          couponCode={couponCode}
          setCouponCode={setCouponCode}
        />
      )}
    </div>
  );
}
