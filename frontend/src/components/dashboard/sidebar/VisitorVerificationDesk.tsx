import React, { useState } from 'react';

type VerifiedVisitor = {
  public_id: string;
  full_name: string;
  organization?: string | null;
  purpose?: string | null;
  payment_status: string;
  verified_at: string;
};

export default function VisitorVerificationDesk({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [visitorNumber, setVisitorNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [visitor, setVisitor] = useState<VerifiedVisitor | null>(null);

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    const suffix = visitorNumber.replace(/\D/g, '');
    if (!suffix) {
      setVisitor(null);
      setMessage({ type: 'error', text: 'Enter the numeric part of the visitor ID.' });
      return;
    }
    const publicId = `VAYU26-VS-${suffix.padStart(4, '0')}`;
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/volunteer/visitors/${encodeURIComponent(publicId)}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to verify this visitor.');
      setVisitor(data.visitor);
      setMessage({ type: 'success', text: data.alreadyVerified ? 'This visitor was already verified.' : 'Visitor verified for entry.' });
    } catch (error: any) {
      setVisitor(null);
      setMessage({ type: 'error', text: error.message || 'Unable to verify this visitor.' });
    } finally {
      setSubmitting(false);
    }
  };

  return <section className="dashboard-panel visitor-admission-form">
    <div className="dashboard-eyebrow">// VISITOR VERIFICATION</div>
    <h1 className="dashboard-panel-title">Verify a visitor admission</h1>
    <p className="dashboard-panel-copy">Enter the VAYU visitor ID issued by the onboarding desk. Volunteers can verify entry, but cannot create or edit visitor admissions.</p>
    <form onSubmit={verify} className="visitor-form-actions">
      <label className="form-label" style={{ flex: '1 1 260px' }}>Visitor ID<div style={{ display: 'flex', alignItems: 'stretch' }}><span style={{ display: 'inline-flex', alignItems: 'center', padding: '0 10px', border: '1px solid #CBD5E1', borderRight: 0, borderRadius: '6px 0 0 6px', background: '#F8FAFC', fontFamily: "'Fira Code', monospace", fontSize: 12, whiteSpace: 'nowrap' }}>VAYU26-VS-</span><input className="form-input" style={{ borderRadius: '0 6px 6px 0' }} inputMode="numeric" maxLength={8} placeholder="0001" value={visitorNumber} onChange={(event) => setVisitorNumber(event.target.value.replace(/^VAYU\d{2}-VS-/i, '').replace(/\D/g, ''))} autoComplete="off" /></div></label>
      <button className="btn-builder-orange" type="submit" disabled={submitting} style={{ border: 0, cursor: submitting ? 'wait' : 'pointer' }}>{submitting ? 'Verifying…' : 'Verify visitor'}</button>
    </form>
    {message && <p role="status" style={{ margin: 0, color: message.type === 'success' ? '#047857' : '#B91C1C', fontWeight: 700, fontSize: 13 }}>{message.text}</p>}
    {visitor && <div style={{ padding: '14px', border: '1px solid #A7F3D0', borderRadius: 10, background: '#ECFDF5', display: 'grid', gap: 4 }}><strong>{visitor.full_name}</strong><span style={{ fontFamily: "'Fira Code', monospace", fontSize: 12 }}>{visitor.public_id}</span><span style={{ color: '#475569', fontSize: 12 }}>{visitor.organization || 'No organisation provided'} · {visitor.purpose || 'Visitor admission'}</span></div>}
  </section>;
}
