import React, { useEffect, useState } from 'react';
import DashboardLoader from '../DashboardLoader';
import { sanitizeEmail, sanitizePhone, validateEmail, validateFullName, validateIndianPhone } from '../../../utils/validations';

export default function VisitorDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', organization: '', purpose: '', paymentMethod: 'cash', paymentReference: '' });
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saveNeedsCheck, setSaveNeedsCheck] = useState(false);
  const [payment, setPayment] = useState<{ registrationEnabled: boolean; required: boolean; fee: number; mode: 'cash' | 'upi' | 'both' } | null>(null);
  const [settingsError, setSettingsError] = useState(false);
  const [settingsAttempt, setSettingsAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setPayment(null);
    setSettingsError(false);
    const load = async () => {
      try {
        const response = await fetch(`${apiBase}/api/config`, { signal: controller.signal });
        const data = await response.json();
        const config = data?.config;
        const mode = config?.visitorPaymentMode;
        const fee = config?.visitorFee;
        if (!response.ok || data?.success !== true || typeof config?.visitorRegistrationEnabled !== 'boolean' ||
          typeof config.visitorPaymentRequired !== 'boolean' || typeof fee !== 'number' ||
          !Number.isFinite(fee) || fee < 0 || (mode !== 'cash' && mode !== 'upi' && mode !== 'both')) {
          throw new Error('Visitor settings unavailable.');
        }
        if (!controller.signal.aborted) {
          setPayment({ registrationEnabled: config.visitorRegistrationEnabled, required: config.visitorPaymentRequired && fee > 0, fee, mode });
        }
      } catch {
        if (!controller.signal.aborted) setSettingsError(true);
      }
    };
    void load();
    return () => controller.abort();
  }, [apiBase, settingsAttempt]);
  const paymentMethod = payment?.mode === 'upi' ? 'upi' : payment?.mode === 'cash' ? 'cash' : form.paymentMethod;
  const submit = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (!payment?.registrationEnabled || submitting || saveNeedsCheck) return;
    setMessage('');
    const name = validateFullName(form.fullName, 'Visitor name'); if (!name.valid) { setMessage(name.error || 'Enter a visitor name.'); return; }
    if (form.phone) { const phone = validateIndianPhone(form.phone, 'Phone number'); if (!phone.valid) { setMessage(phone.error || 'Enter a valid phone number.'); return; } }
    if (form.email) { const email = validateEmail(form.email, 'Email address'); if (!email.valid) { setMessage(email.error || 'Enter a valid email address.'); return; } }
    if (form.organization.trim().length > 120 || form.purpose.trim().length > 240) { setMessage('Organisation or purpose is too long.'); return; }
    if (payment.required && paymentMethod === 'upi' && form.paymentReference.trim().length < 6) { setMessage('Enter a UTR number with at least 6 characters.'); return; }
    setSubmitting(true);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/visitors`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...form, paymentMethod: payment.required ? paymentMethod : undefined, paymentReference: payment.required && paymentMethod === 'upi' ? form.paymentReference.trim() : undefined }) });
      const data = await response.json();
      if ([400, 401, 403, 422].includes(response.status) && data?.success === false) {
        setMessage(data.error || 'Unable to record visitor.');
        return;
      }
      const publicId = typeof data?.visitor?.public_id === 'string' ? data.visitor.public_id.trim() : '';
      if (!response.ok || data?.success !== true || !publicId) throw new Error('Save not confirmed');
      setMessage(`Visitor recorded: ${publicId}`);
      setForm({ fullName: '', phone: '', email: '', organization: '', purpose: '', paymentMethod: payment.mode === 'upi' ? 'upi' : 'cash', paymentReference: '' });
    } catch {
      setSaveNeedsCheck(true);
      setMessage('The save could not be confirmed. Check the Visitor list before trying again.');
    } finally {
      setSubmitting(false);
    }
  };
  if (settingsError) return <section className="dashboard-panel visitor-admission-form" style={{ maxWidth: '840px' }}>
    <div className="dashboard-eyebrow">// VISITOR ADMISSION</div>
    <h1 className="dashboard-panel-title">Visitor settings unavailable</h1>
    <p className="dashboard-panel-copy" role="status">Load the current admission settings before registering a visitor.</p>
    <button type="button" className="btn-builder-orange" onClick={() => { setSettingsError(false); setSettingsAttempt(value => value + 1); }}>Retry visitor settings</button>
  </section>;
  if (!payment) return <DashboardLoader>Loading visitor settings…</DashboardLoader>;
  if (!payment.registrationEnabled) return <section className="dashboard-panel visitor-admission-form" style={{ maxWidth: '840px' }}><div className="dashboard-eyebrow">// VISITOR ADMISSION</div><h1 className="dashboard-panel-title">Visitor registration is closed</h1><p className="dashboard-panel-copy">An event administrator can reopen visitor admissions from Payment Settings.</p></section>;
  return <form className="dashboard-panel visitor-admission-form" style={{ maxWidth: '840px' }} onSubmit={submit} noValidate><div className="dashboard-eyebrow">// VISITOR ADMISSION</div><h1 className="dashboard-panel-title">Register a visitor</h1><p className="dashboard-panel-copy">Capture a visitor admission. A unique VAYU visitor ID is assigned after saving.</p><div className="visitor-form-grid"><label className="form-label">Full name<input required minLength={2} maxLength={70} pattern="[A-Za-z][A-Za-z .'-]{1,69}" className="form-input" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label><label className="form-label">Phone<input inputMode="numeric" maxLength={10} className="form-input" value={form.phone} onChange={(event) => setForm({ ...form, phone: sanitizePhone(event.target.value) })} /></label><label className="form-label">Email<input type="email" maxLength={254} className="form-input" value={form.email} onChange={(event) => setForm({ ...form, email: sanitizeEmail(event.target.value) })} /></label><label className="form-label">Organisation<input maxLength={120} className="form-input" value={form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} /></label><label className="form-label visitor-form-wide">Purpose of visit<input maxLength={240} className="form-input" value={form.purpose} onChange={(event) => setForm({ ...form, purpose: event.target.value })} /></label></div>{payment.required && <div className="visitor-payment-strip"><span className="dashboard-status-pill">ADMISSION FEE · ₹{payment.fee}</span><label className="form-label">Payment method<select className="form-input" value={paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}>{payment.mode !== 'upi' && <option value="cash">Cash</option>}{payment.mode !== 'cash' && <option value="upi">UPI</option>}</select></label>{paymentMethod === 'upi' && <label className="form-label">UTR number<input required minLength={6} maxLength={64} className="form-input" value={form.paymentReference} onChange={(event) => setForm({ ...form, paymentReference: event.target.value })} /></label>}</div>}<div className="visitor-form-actions"><button className="btn-builder-orange" type="submit" disabled={submitting || saveNeedsCheck}>{submitting ? 'Saving…' : 'Save visitor'}</button>{message && <p className="dashboard-panel-copy" role="status">{message}</p>}
    {saveNeedsCheck && <div>
      <a className="btn-builder-white" href="/dashboard/#onboarderVisitorList" target="_blank" rel="noopener">Open Visitor list in a new tab</a>{' '}
      <button type="button" className="btn-builder-white" onClick={() => { setSaveNeedsCheck(false); setMessage(''); }}>I checked; allow another attempt</button>
    </div>}</div></form>;
}
