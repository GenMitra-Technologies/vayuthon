import DashboardLoader from '../../DashboardLoader';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getCashfreeMode, loadCashfreeCheckout } from '../../../../utils/cashfree';
import { openRazorpayCheckout } from '../../../../utils/razorpay';
import ModalPortal from '../../ModalPortal';
import CollegeTypeahead from '../../../registration/CollegeTypeahead';

type ParticipantStatus = 'student' | 'alumni' | 'professional' | 'independent';
type Member = { name: string; email: string; phone: string; participantStatus: ParticipantStatus; college: string; collegeId?: string; degree: string; graduationYear: string; organization: string; jobRole: string; isCaptain: boolean };
type RegistrationPlan = { id: 'team_pass' | 'team_pass_meals'; name: string; price: number; mealsIncluded: boolean };
type DeskConfig = { enabled: boolean; editionSlug: string; plans: RegistrationPlan[]; regularPlans?: RegistrationPlan[]; spotPlans?: RegistrationPlan[]; currency: string; minTeamSize: number; maxTeamSize: number; paymentMode: 'portal' | 'cash' | 'both'; portalCheckoutEnabled: boolean; gateways: Array<'razorpay' | 'cashfree'> };
const emptyMember = (isCaptain = false): Member => ({ name: '', email: '', phone: '', participantStatus: 'student', college: '', degree: '', graduationYear: '2026', organization: '', jobRole: '', isCaptain });
const blankRoster = (size: number) => Array.from({ length: Math.max(1, Math.min(5, size)) }, (_value, index) => emptyMember(index === 0));
const control: React.CSSProperties = { width: '100%', minHeight: 38, padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: 7, color: '#0B0F19', background: '#FFFFFF', font: '12px Inter, sans-serif' };

export default function AdminDirectSquadPanel({ apiBase, token, onCreated, inline = false, triggerClassName, triggerIcon, onTrigger }: { apiBase: string; token: string; onCreated?: () => void | Promise<void>; inline?: boolean; triggerClassName?: string; triggerIcon?: React.ReactNode; onTrigger?: () => void }) {
  const [config, setConfig] = useState<DeskConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [problem, setProblem] = useState('');
  const [medium, setMedium] = useState('software');
  const [plan, setPlan] = useState<RegistrationPlan['id']>('team_pass');
  const [registrationMode, setRegistrationMode] = useState<'regular' | 'spot'>('regular');
  const [members, setMembers] = useState<Member[]>([emptyMember(true)]);
  const [paymentChoice, setPaymentChoice] = useState('cash_on_site');
  const deferPayment = paymentChoice === 'pay_later';
  const [collectionMethod, setCollectionMethod] = useState<'cash' | 'upi'>('cash');
  const [utr, setUtr] = useState('');
  const [attested, setAttested] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [step, setStep] = useState(1);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stepBody = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expanded) closeButton.current?.focus();
  }, [expanded]);

  useEffect(() => {
    if (stepBody.current) stepBody.current.scrollTop = 0;
  }, [step]);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    fetch(`${apiBase}/api/onboarder/config`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load registration settings.');
        setConfig(data.spotRegistration);
        setMembers(blankRoster(data.spotRegistration.minTeamSize));
        const initialPlans = data.spotRegistration.regularPlans?.length ? data.spotRegistration.regularPlans : data.spotRegistration.plans;
        if (initialPlans?.length && !initialPlans.some((item: RegistrationPlan) => item.id === plan)) {
          setPlan(initialPlans[0].id);
        }
        if (data.spotRegistration.enabled && data.spotRegistration.paymentMode === 'portal') setPaymentChoice(data.spotRegistration.gateways?.[0] || '');
      })
      .catch((error) => setNotice({ type: 'error', text: error.message || 'Unable to load registration settings.' }))
      .finally(() => setLoading(false));
  }, [apiBase, token]);

  const allowsCash = !config?.enabled || config.paymentMode !== 'portal';
  const gateways = useMemo(() => config?.portalCheckoutEnabled && (!config.enabled || config.paymentMode !== 'cash') ? config.gateways : [], [config]);
  const allowsPortal = gateways.length > 0;
  const activePlans = registrationMode === 'spot' ? (config?.spotPlans || (config?.enabled ? config.plans : [])) : (config?.regularPlans || config?.plans || []);
  const addMember = () => setMembers((current) => current.length >= (config?.maxTeamSize || 5) ? current : [...current, emptyMember()]);
  const updateMember = (index: number, changes: Partial<Member>) => {
    setNotice(null);
    setMembers((current) => current.map((member, position) => position === index ? { ...member, ...changes } : member));
  };
  const removeMember = (index: number) => setMembers((current) => current.length <= 1 ? current : current.filter((_member, position) => position !== index));
  const continueStep = (next: number) => {
    setNotice(null);
    if (step === 1 && (!teamName.trim() || teamName.trim().length < 3 || !problem.trim() || problem.trim().length < 5)) {
      setNotice({ type: 'error', text: 'Enter the squad name and project problem statement to continue.' }); return;
    }
    if (step === 2 && (members.length < (config?.minTeamSize || 1) || members.length > (config?.maxTeamSize || 5) || members.some((member) => !member.name.trim() || !member.email.trim() || !/^\d{10}$/.test(member.phone)))) {
      setNotice({ type: 'error', text: `Enter each builder's name and email, and a 10-digit mobile number. Add between ${config?.minTeamSize || 1} and ${config?.maxTeamSize || 5} builders.` }); return;
    }
    setStep(next);
  };

  const submit = async (event: React.SubmitEvent) => {
    event.preventDefault(); setNotice(null);
    if (!config) { setNotice({ type: 'error', text: 'Registration settings could not be loaded.' }); return; }
    if (members.length < config.minTeamSize || members.length > config.maxTeamSize) { setNotice({ type: 'error', text: `Add between ${config.minTeamSize} and ${config.maxTeamSize} builders.` }); return; }
    if (members.filter((member) => member.isCaptain).length !== 1) { setNotice({ type: 'error', text: 'Choose exactly one captain.' }); return; }
    if (!attested) { setNotice({ type: 'error', text: 'Confirm that the captain gave consent in person before registering.' }); return; }
    const selectedPlan = activePlans.find((item) => item.id === plan);
    if (!activePlans.length) { setNotice({ type: 'error', text: registrationMode === 'spot' ? 'No on-site registration plans are available.' : 'No regular registration plans are available. Review the event registration plan settings.' }); return; }
    if (!selectedPlan) { setNotice({ type: 'error', text: 'The selected plan is no longer available. Refresh registration settings and choose an available plan.' }); return; }
    if (paymentChoice === 'cash_on_site' && !allowsCash) { setNotice({ type: 'error', text: 'Choose an enabled payment method.' }); return; }
    if (selectedPlan.price > 0 && paymentChoice === 'cash_on_site' && collectionMethod === 'upi' && utr.trim().length < 6) { setNotice({ type: 'error', text: 'Enter the UPI UTR number (at least 6 characters).' }); return; }
    if (selectedPlan.price > 0 && !deferPayment && paymentChoice !== 'cash_on_site' && !gateways.includes(paymentChoice as 'razorpay' | 'cashfree')) { setNotice({ type: 'error', text: 'Choose an enabled payment gateway.' }); return; }

    setSaving(true);
    let createdSquadId = '';
    let createdSquadName = '';
    try {
      const body = {
        registrationMode, editionSlug: config.editionSlug || '2026', plan, teamName, problemStatementTitle: problem, solutionMedium: medium,
        theme: 'Open Innovation', attribution: { device: 'unknown' },
        consents: { event_processing: true, age_18_declaration: true }, captainConsent: true,
        adminConsentAttestation: attested,
        deferPayment,
        expectedPrice: selectedPlan.price,
        preferredProvider: selectedPlan.price <= 0 ? 'free_exemption' : paymentChoice === 'pay_later' ? gateways[0] || 'razorpay' : paymentChoice,
        collectionMethod, collectionReference: collectionMethod === 'upi' ? utr.trim() : '',
        participants: members.map((member) => ({
          name: member.name.trim(), email: member.email.trim().toLowerCase(), phone: member.phone.trim(),
          participantStatus: member.participantStatus,
          college: member.college.trim(), collegeId: member.collegeId, degree: member.degree.trim(),
          graduationYear: member.graduationYear ? Number(member.graduationYear) : null,
          organization: member.organization.trim(), jobRole: member.jobRole.trim(), isCaptain: member.isCaptain,
        })),
      };
      const response = await fetch(`${apiBase}/api/onboarder/squads/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (data.teamId) createdSquadId = data.teamId;
      if (data.teamName) createdSquadName = data.teamName;
      if (!response.ok || !data.success) {
        throw new Error(`${data.error || 'Unable to register this squad.'}${data.teamId ? ` Squad ${data.teamName || teamName} was saved (ID: ${data.teamId}); check its payment status before trying again.` : ''}`);
      }
      createdSquadId = data.teamId;
      createdSquadName = data.teamName;

      let paymentComplete = data.payment?.paymentStatus === 'success';
      if (data.payment?.required && !paymentComplete && !deferPayment && (data.payment.provider === 'razorpay' || data.payment.provider === 'cashfree')) {
        // Native <dialog> content lives in the browser top layer, above gateway
        // overlays mounted under document.body. Close it before opening checkout.
        setExpanded(false);
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }
      if (data.payment?.required && !paymentComplete && !deferPayment && data.payment.provider === 'razorpay') {
        const simulated = String(data.payment.orderId || '').startsWith('order_sim_');
        const checkout = simulated ? { razorpay_payment_id: `sim_pay_${data.payment.orderId}`, razorpay_signature: `sim_sig_${data.payment.orderId}`, razorpay_order_id: data.payment.orderId } : await openRazorpayCheckout({
          keyId: data.payment.checkoutKeyId, orderId: data.payment.orderId, amountSubunits: Number(data.payment.amountSubunits), currency: data.payment.currency || 'INR', customer: { name: members.find((member) => member.isCaptain)?.name || '', email: members.find((member) => member.isCaptain)?.email || '', phone: members.find((member) => member.isCaptain)?.phone || '' },
        });
        if (!checkout) throw new Error(`Squad ${data.teamName} was created as pending payment (${data.teamId}); checkout was closed. Resume payment from the squad payment desk.`);
        await verifyGatewayPayment(data.payment.provider, data.payment.orderId, checkout.razorpay_payment_id, checkout.razorpay_signature);
        paymentComplete = true;
      } else if (data.payment?.required && !paymentComplete && !deferPayment && data.payment.provider === 'cashfree') {
        if (String(data.payment.paymentSessionId || '').startsWith('session_sim_')) {
          await verifyGatewayPayment('cashfree', data.payment.orderId, undefined, undefined, `sim_pay_${data.payment.orderId}`, `sim_sig_${data.payment.orderId}`);
        } else {
          if (!data.payment.paymentSessionId) throw new Error('Squad is registered, but the gateway did not return a checkout session. Resume payment from the squad payment desk.');
          const Cashfree = await loadCashfreeCheckout();
          const checkout = await Cashfree({ mode: getCashfreeMode() }).checkout({ paymentSessionId: data.payment.paymentSessionId, redirectTarget: '_modal' });
          if (checkout.error) throw new Error(checkout.error.message || 'Payment checkout could not be opened.');
          if (!checkout.paymentDetails) throw new Error(`Squad ${data.teamName} was created as pending payment (${data.teamId}); checkout was closed. Resume payment from the squad payment desk.`);
          await verifyGatewayPayment('cashfree', data.payment.orderId);
        }
        paymentComplete = true;
      }

      setNotice({ type: paymentComplete ? 'success' : 'info', text: paymentComplete ? `${data.teamName} is registered and payment is confirmed. Squad ID: ${data.teamId}` : deferPayment ? `${data.teamName} is registered. Payment is pending; the captain can complete it from their squad dashboard. Squad ID: ${data.teamId}` : `${data.teamName} is registered with payment pending. Squad ID: ${data.teamId}` });
      setTeamName(''); setProblem(''); setMembers(blankRoster(config.minTeamSize)); setUtr(''); setAttested(false); setExpanded(false); setStep(1);
      await onCreated?.();
    } catch (error: any) {
      const errorText = error.message || 'Squad registration failed.';
      setNotice({ type: 'error', text: `${errorText}${createdSquadId && !errorText.includes(createdSquadId) ? ` ${createdSquadName} is registered as pending payment. Squad ID: ${createdSquadId}` : ''}` });
      await onCreated?.();
    } finally { setSaving(false); }
  };

  const verifyGatewayPayment = async (provider: string, orderId: string, paymentId?: string, signature?: string, fallbackPaymentId?: string, fallbackSignature?: string) => {
    const response = await fetch(`${apiBase}/api/payments/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ provider, orderId, paymentId: paymentId || fallbackPaymentId, signature: signature || fallbackSignature }) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Payment is not confirmed yet. The squad remains registered as pending.');
  };

  const inputStyle: React.CSSProperties = { ...control, boxSizing: 'border-box' };
  const feedback = notice && (
    <div className={`admin-direct-squad__notice is-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      {notice.text}
    </div>
  );

  const formContent = <div className={`admin-direct-squad__dialog${inline ? ' is-inline' : ''}`}>
        <div className="admin-direct-squad__dialog-head"><div><div className="dashboard-eyebrow">// SQUAD REGISTRATION</div><h2>Register a squad</h2><p>Only authorized desk staff can register a squad on behalf of its captain.</p></div>{!inline && <button ref={closeButton} type="button" aria-label="Close dialog" disabled={saving} onClick={() => setExpanded(false)}>×</button>}</div>
        {!inline && expanded && feedback}
        {loading && <DashboardLoader compact>Loading squad registration settings…</DashboardLoader>}
        <ol className="admin-direct-squad__steps" aria-label="Squad registration steps">
          {['Squad details', 'Builders', 'Payment & consent', 'Review'].map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className={step === index + 1 ? 'is-current' : step > index + 1 ? 'is-complete' : ''}><span>{step > index + 1 ? '✓' : index + 1}</span><strong>{label}</strong></li>)}
        </ol>
        <form onSubmit={submit} className="admin-direct-squad__form">
      <div className="admin-direct-squad__step-body" ref={stepBody}>
      <div hidden={step !== 1}>
      <div className="admin-direct-squad__fields">
        <label className="form-label">Squad name<input style={inputStyle} required minLength={3} maxLength={60} value={teamName} onChange={(event) => setTeamName(event.target.value)} /></label>
        <label className="form-label">Project / problem statement<input style={inputStyle} required minLength={5} maxLength={250} value={problem} onChange={(event) => setProblem(event.target.value)} /></label>
        <label className="form-label">Solution type<select style={inputStyle} value={medium} onChange={(event) => setMedium(event.target.value)}><option value="software">Software</option><option value="hardware">Hardware</option><option value="hybrid">Hybrid</option><option value="deeptech_other">Other deep tech</option></select></label>
        <label className="form-label">Registration type<select style={inputStyle} value={registrationMode} onChange={(event) => { const mode = event.target.value as 'regular' | 'spot'; setRegistrationMode(mode); const nextPlans = mode === 'spot' ? config?.spotPlans : config?.regularPlans; if (nextPlans?.length && !nextPlans.some(item => item.id === plan)) setPlan(nextPlans[0].id); }}><option value="regular">Regular registration</option>{config?.enabled && <option value="spot">On-site spot registration</option>}</select></label>
        <label className="form-label">Registration plan<select style={inputStyle} value={plan} onChange={(event) => setPlan(event.target.value as RegistrationPlan['id'])}>{activePlans.map((item) => <option key={item.id} value={item.id}>{item.name} · {config?.currency === 'INR' ? '₹' : `${config?.currency} `}{item.price}</option>)}</select></label>
      </div>
      </div>
      <div hidden={step !== 2}>
      <div className="admin-direct-squad__section-head"><div><strong>Builders</strong><small>Add each member and mark the captain.</small></div><button type="button" className="btn-builder-white" disabled={!config || members.length >= config.maxTeamSize} onClick={addMember}>+ Add member</button></div>
      {members.map((member, index) => <fieldset className="admin-direct-squad__member" key={index}><legend>{member.isCaptain ? 'Captain' : `Builder ${index + 1}`}</legend><div className="admin-direct-squad__member-grid">
        <label className="form-label">Full name<input style={inputStyle} required minLength={2} maxLength={100} value={member.name} onChange={(event) => updateMember(index, { name: event.target.value })} /></label>
        <label className="form-label">Email<input style={inputStyle} required type="email" maxLength={254} value={member.email} onChange={(event) => updateMember(index, { email: event.target.value })} /></label>
        <label className="form-label">Mobile number<input style={inputStyle} required type="tel" inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10} value={member.phone} onChange={(event) => updateMember(index, { phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} /></label>
        <label className="form-label">Builder type<select style={inputStyle} value={member.participantStatus} onChange={(event) => updateMember(index, { participantStatus: event.target.value as ParticipantStatus })}><option value="student">Student</option><option value="alumni">Alumni</option><option value="professional">Working professional</option><option value="independent">Independent / other</option></select></label>
        {(member.participantStatus === 'student' || member.participantStatus === 'alumni') && <><div className="form-label">College / institution<CollegeTypeahead value={member.college} collegeId={member.collegeId} apiBase={apiBase} onChange={(college, collegeId) => updateMember(index, { college, collegeId })} /></div><label className="form-label">Degree / program<input style={inputStyle} required={member.participantStatus === 'student'} maxLength={100} value={member.degree} onChange={(event) => updateMember(index, { degree: event.target.value })} /></label><label className="form-label">Graduation year<input style={inputStyle} required type="number" min={member.participantStatus === 'alumni' ? 1950 : 2024} max={member.participantStatus === 'alumni' ? 2026 : 2032} value={member.graduationYear} onChange={(event) => updateMember(index, { graduationYear: event.target.value })} /></label></>}
        {member.participantStatus === 'professional' && <><label className="form-label">Organization<input style={inputStyle} required minLength={2} maxLength={200} value={member.organization} onChange={(event) => updateMember(index, { organization: event.target.value })} /></label><label className="form-label">Job role<input style={inputStyle} required minLength={2} maxLength={100} value={member.jobRole} onChange={(event) => updateMember(index, { jobRole: event.target.value })} /></label></>}
      </div><div className="admin-direct-squad__member-actions"><label><input type="radio" name="admin-squad-captain" checked={member.isCaptain} onChange={() => setMembers((current) => current.map((item, position) => ({ ...item, isCaptain: position === index })))} /> Squad captain</label>{members.length > 1 && <button type="button" onClick={() => removeMember(index)}>Remove builder</button>}</div></fieldset>)}
      </div>
      <div hidden={step !== 3}>
      {(activePlans.find((item) => item.id === plan)?.price || 0) > 0 && <div className="admin-direct-squad__payment"><strong>Payment method</strong><div className="admin-direct-squad__payment-options">
        {allowsCash && <label><input type="radio" name="admin-payment" value="cash_on_site" checked={paymentChoice === 'cash_on_site'} onChange={() => setPaymentChoice('cash_on_site')} /> Cash / UPI collected now</label>}
        {allowsPortal && gateways.map((gateway) => <label key={gateway}><input type="radio" name="admin-payment" value={gateway} checked={paymentChoice === gateway} onChange={() => setPaymentChoice(gateway)} /> Pay with {gateway === 'razorpay' ? 'Razorpay' : 'Cashfree'} now</label>)}
        <label><input type="radio" name="admin-payment" value="pay_later" checked={deferPayment} onChange={() => setPaymentChoice('pay_later')} /> Pay in dashboard later</label>
        {!allowsCash && !allowsPortal && <p className="dashboard-panel-copy">No configured payment method is available.</p>}
      </div>{paymentChoice === 'cash_on_site' && <div className="admin-direct-squad__collection"><label className="form-label">Received through<select style={inputStyle} value={collectionMethod} onChange={(event) => setCollectionMethod(event.target.value as 'cash' | 'upi')}><option value="cash">Cash</option><option value="upi">UPI</option></select></label>{collectionMethod === 'upi' && <label className="form-label">UPI UTR number<input style={inputStyle} required minLength={6} maxLength={64} value={utr} onChange={(event) => setUtr(event.target.value)} /></label>}</div>}</div>}
      <label className="admin-direct-squad__attestation"><input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} /><span><strong>Captain consent confirmed in person</strong><small>I have the captain’s explicit confirmation that the roster is accurate and the required event participation, college sharing, event media, and age declaration consents were given.</small></span></label>
      </div>
      <div hidden={step !== 4} className="admin-direct-squad__review"><h3>Review registration</h3><p><strong>Squad:</strong> {teamName || '—'}</p><p><strong>Project:</strong> {problem || '—'}</p><p><strong>Registration:</strong> {registrationMode === 'spot' ? 'On-site spot' : 'Regular'}</p><p><strong>Plan:</strong> {activePlans.find((item) => item.id === plan)?.name || '—'}</p><p><strong>Builders:</strong> {members.length} · Captain: {members.find((member) => member.isCaptain)?.name || 'Not selected'}</p><p><strong>Payment:</strong> {deferPayment ? 'Pay later' : paymentChoice === 'cash_on_site' ? `Collected by ${collectionMethod.toUpperCase()}` : paymentChoice}</p></div>
      </div>
      <div className="admin-direct-squad__form-footer">
        {step > 1 && <button type="button" className="btn-builder-white" disabled={saving} onClick={() => continueStep(step - 1)}>Back</button>}
        {step < 4 ? <button key="continue" type="button" className="btn-builder-orange" onClick={() => continueStep(step + 1)}>Continue →</button> : <button key="register" className="btn-builder-orange" type="submit" disabled={saving || !activePlans.length || !attested || ((activePlans.find((item) => item.id === plan)?.price || 0) > 0 && !deferPayment && !allowsCash && !allowsPortal)} style={{ justifySelf: 'start', border: 'none', cursor: saving ? 'wait' : 'pointer' }}>{saving ? deferPayment ? 'Registering squad…' : 'Registering and processing payment…' : deferPayment ? 'Register squad with pending payment →' : 'Register squad →'}</button>}
      </div>
        </form>
      </div>;

  if (inline) return <section className="dashboard-panel">{feedback}{formContent}</section>;
  return <>
    <button type="button" className={triggerClassName || 'btn-builder-orange'} aria-haspopup="dialog" onClick={() => { onTrigger?.(); setExpanded(true); }}>{triggerIcon}<span>Register squad</span></button>
    {!expanded && feedback}
    <ModalPortal isOpen={expanded} onClose={() => { if (!saving) setExpanded(false); }} maxWidth="1040px" ariaLabel="Register a squad">{formContent}</ModalPortal>
  </>;
}
