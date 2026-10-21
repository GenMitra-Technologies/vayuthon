import React, { useEffect, useState } from 'react';
import { sanitizeEmail, sanitizePhone, validateEmail, validateFullName, validateIndianPhone } from '../../../utils/validations';

export default function VisitorDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', organization: '', purpose: '', paymentMethod: 'cash', paymentReference: '' });
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [payment, setPayment] = useState({ required: false, fee: 0, mode: 'both' });
  useEffect(() => { fetch(`${apiBase}/api/config`).then((response) => response.json()).then((data) => setPayment({ required: Boolean(data.config?.visitorPaymentRequired), fee: Number(data.config?.visitorFee || 0), mode: data.config?.visitorPaymentMode || 'both' })).catch(() => {}); }, [apiBase]);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage('');
    const name = validateFullName(form.fullName, 'Visitor name'); if (!name.valid) { setMessage(name.error || 'Enter a visitor name.'); return; }
    if (form.phone) { const phone = validateIndianPhone(form.phone, 'Phone number'); if (!phone.valid) { setMessage(phone.error || 'Enter a valid phone number.'); return; } }
    if (form.email) { const email = validateEmail(form.email, 'Email address'); if (!email.valid) { setMessage(email.error || 'Enter a valid email address.'); return; } }
    if (form.organization.trim().length > 120 || form.purpose.trim().length > 240) { setMessage('Organisation or purpose is too long.'); return; }
    if (payment.required && form.paymentMethod === 'upi' && form.paymentReference.trim().length < 6) { setMessage('Enter a UTR number with at least 6 characters.'); return; }
    setSubmitting(true);
    try {
      const response = await fetch(`${apiBase}/api/onboarder/visitors`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(form) });
      const data = await response.json();
      setMessage(data.success ? `Visitor recorded${data.visitor?.public_id ? `: ${data.visitor.public_id}` : '.'}` : data.error || 'Unable to record visitor.');
      if (data.success) setForm({ fullName: '', phone: '', email: '', organization: '', purpose: '', paymentMethod: payment.mode === 'upi' ? 'upi' : 'cash', paymentReference: '' });
    } catch { setMessage('Unable to record visitor. Check your connection and try again.'); } finally { setSubmitting(false); }
  };
  return <form className="dashboard-panel visitor-admission-form" onSubmit={submit} noValidate><div className="dashboard-eyebrow">// VISITOR ADMISSION</div><h1 className="dashboard-panel-title">Register a visitor</h1><p className="dashboard-panel-copy">Capture a visitor admission. A unique VAYU visitor ID is assigned after saving.</p><div className="visitor-form-grid"><label className="form-label">Full name<input required minLength={2} maxLength={70} pattern="[A-Za-z][A-Za-z .'-]{1,69}" className="form-input" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></label><label className="form-label">Phone<input inputMode="numeric" maxLength={10} className="form-input" value={form.phone} onChange={(event) => setForm({ ...form, phone: sanitizePhone(event.target.value) })} /></label><label className="form-label">Email<input type="email" maxLength={254} className="form-input" value={form.email} onChange={(event) => setForm({ ...form, email: sanitizeEmail(event.target.value) })} /></label><label className="form-label">Organisation<input maxLength={120} className="form-input" value={form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} /></label><label className="form-label visitor-form-wide">Purpose of visit<input maxLength={240} className="form-input" value={form.purpose} onChange={(event) => setForm({ ...form, purpose: event.target.value })} /></label></div>{payment.required && <div className="visitor-payment-strip"><span className="dashboard-status-pill">ADMISSION FEE · ₹{payment.fee}</span><label className="form-label">Payment method<select className="form-input" value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}>{payment.mode !== 'upi' && <option value="cash">Cash</option>}{payment.mode !== 'cash' && <option value="upi">UPI</option>}</select></label>{form.paymentMethod === 'upi' && <label className="form-label">UTR number<input required minLength={6} maxLength={64} className="form-input" value={form.paymentReference} onChange={(event) => setForm({ ...form, paymentReference: event.target.value })} /></label>}</div>}<div className="visitor-form-actions"><button className="btn-builder-orange" type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Save visitor'}</button>{message && <p className="dashboard-panel-copy" role="status">{message}</p>}</div></form>;
}
