import React, { useRef, useState } from 'react';

const VISITOR_PREFIX = 'VAYU26-VS-';
const MAX_VISITOR_DIGITS = 8;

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
  const verifying = useRef(false);

  const verify = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (verifying.current) return;
    setVisitor(null);
    const suffix = visitorNumber.trim();
    if (!/^\d{1,8}$/.test(suffix)) {
      setMessage({ type: 'error', text: 'Enter the issued visitor ID or its numeric sequence.' });
      return;
    }
    const publicId = `${VISITOR_PREFIX}${suffix.padStart(4, '0')}`;
    verifying.current = true;
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch(`${apiBase}/api/volunteer/visitors/${encodeURIComponent(publicId)}/verify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data?.success || data.visitor?.public_id !== publicId) {
        throw new Error(data?.error || 'Unable to verify this visitor.');
      }
      setVisitor(data.visitor);
      setMessage({ type: 'success', text: data.alreadyVerified ? 'This visitor was already verified.' : 'Visitor verified for entry.' });
    } catch (error: any) {
      setVisitor(null);
      setMessage({ type: 'error', text: error.message || 'Unable to verify this visitor.' });
    } finally {
      verifying.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section className="dashboard-panel" style={{ maxWidth: '840px' }}>
      <div className="dashboard-eyebrow">// VISITOR VERIFICATION</div>
      <h1 className="dashboard-panel-title">Verify a visitor admission</h1>
      <p className="dashboard-panel-copy" style={{ marginBottom: '22px' }}>
        Enter the VAYU visitor ID issued by the onboarding desk. Volunteers can verify entry, but cannot create or edit visitor admissions.
      </p>

      <form onSubmit={verify} style={{ maxWidth: '640px' }}>
        <div className="form-label" style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px' }}>
              <label htmlFor="visitor-id-input">Visitor ID</label>
              <span style={{ color: '#94A3B8', fontWeight: 500, fontSize: '11px' }}>Prefix: VAYU26-VS-</span>
            </div>
            <div className="dash-input-prefix-group">
              <div className="dash-input-prefix-control">
                <span className="dash-input-prefix-addon">VAYU26-VS-</span>
                <input
                  id="visitor-id-input"
                  className="dash-input-prefix-field"
                  inputMode="numeric"
                  maxLength={VISITOR_PREFIX.length + MAX_VISITOR_DIGITS}
                  disabled={submitting}
                  placeholder="0001"
                  value={visitorNumber}
                  onChange={(event) => {
                    setVisitorNumber(event.target.value.trimStart().replace(/^VAYU26-VS-/i, ''));
                    setVisitor(null);
                    setMessage(null);
                  }}
                  autoComplete="off"
                />
              </div>
              <button
                className="dash-input-prefix-btn"
                type="submit"
                disabled={submitting || !visitorNumber.trim()}
              >
                {submitting ? 'Verifying…' : 'Verify visitor'}
              </button>
            </div>
          </div>
      </form>

      {message && (
        <div role={message.type === 'error' ? 'alert' : 'status'} style={{
          marginTop: '16px',
          padding: '12px 16px',
          borderRadius: '8px',
          background: message.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1.5px solid ${message.type === 'success' ? '#86EFAC' : '#FCA5A5'}`,
          color: message.type === 'success' ? '#15803D' : '#DC2626',
          fontSize: '13px',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          maxWidth: '640px',
        }}>
          <span>{message.type === 'success' ? '✓' : '✕'}</span>
          <span>{message.text}</span>
        </div>
      )}

      {visitor && (
        <div style={{
          marginTop: '20px',
          padding: '18px 20px',
          border: '1.5px solid #86EFAC',
          borderRadius: '12px',
          background: '#F0FDF4',
          maxWidth: '640px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#065F46' }}>{visitor.full_name}</div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', color: '#047857', marginTop: '2px' }}>
                {visitor.public_id}
              </div>
            </div>
            <span style={{
              background: '#DCFCE7',
              color: '#15803D',
              border: '1px solid #86EFAC',
              borderRadius: '9999px',
              padding: '3px 10px',
              fontSize: '11px',
              fontWeight: 800,
              fontFamily: "'JetBrains Mono', monospace",
            }}>
              ✓ ENTRY VERIFIED
            </span>
          </div>
          <div style={{ borderTop: '1px solid #BBF7D0', paddingTop: '10px', display: 'flex', gap: '16px', fontSize: '12.5px', color: '#334155', flexWrap: 'wrap' }}>
            <div><strong>Organisation:</strong> {visitor.organization || 'General Visitor'}</div>
            <div><strong>Purpose:</strong> {visitor.purpose || 'Visitor admission'}</div>
          </div>
        </div>
      )}

      {!visitor && !message && !submitting && (
        <div style={{
          marginTop: '24px',
          padding: '14px 18px',
          border: '1px solid #E2E8F0',
          borderRadius: '10px',
          background: '#F8FAFC',
          maxWidth: '640px',
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
        }}>
          <span style={{ fontSize: '16px' }}>ℹ️</span>
          <span style={{ fontSize: '12.5px', color: '#64748B', lineHeight: 1.45 }}>
            Paste the full visitor ID or enter its numeric sequence (e.g. <strong>0001</strong>). Once verified, confirm the guest’s physical or digital entry pass.
          </span>
        </div>
      )}
    </section>
  );
}
