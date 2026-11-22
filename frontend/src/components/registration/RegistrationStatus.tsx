import React, { useCallback, useEffect, useState } from 'react';
import {
  verifyOrderStatusOnServer,
  type OrderVerificationResult,
  type OrderVerificationState,
} from '../../utils/registration-status';

export default function RegistrationStatus() {
  const [result, setResult] = useState<OrderVerificationResult>({
    state: 'checking',
    message: 'Verifying your payment…',
  });

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    'https://vayuthonapi.genmitra.com';

  const runVerification = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawOrderId = params.get('order_id') || '';
    setResult({
      state: 'checking',
      orderId: rawOrderId.trim() || undefined,
      message: 'Verifying your payment status with the server…',
    });

    try {
      const next = await verifyOrderStatusOnServer(rawOrderId, apiBase);
      setResult(next);
    } catch {
      setResult({
        state: 'error',
        orderId: rawOrderId.trim() || undefined,
        message: 'Network error while verifying payment status. Please try again.',
      });
    }
  }, [apiBase]);

  useEffect(() => {
    void runVerification();
  }, [runVerification]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (result.state === 'confirmed') {
      document.title = 'Registration Confirmed — VAYUTHON 2026';
    } else if (result.state === 'pending') {
      document.title = 'Payment Pending Verification — VAYUTHON 2026';
    }
  }, [result.state]);

  const badgeStyles: Record<OrderVerificationState, { bg: string; border: string; text: string; label: string }> = {
    checking: { bg: '#F8FAFC', border: '#CBD5E1', text: '#334155', label: 'VERIFYING PAYMENT' },
    confirmed: { bg: '#ECFDF5', border: '#86EFAC', text: '#065F46', label: 'SQUAD CONFIRMED' },
    pending: { bg: '#FFFBEB', border: '#FCD34D', text: '#92400E', label: 'PAYMENT PENDING' },
    failed: { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', label: 'PAYMENT NOT COMPLETED' },
    refunded: { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', label: 'PAYMENT REFUNDED' },
    not_found: { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', label: 'ORDER NOT FOUND' },
    invalid: { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', label: 'INVALID ORDER LINK' },
    error: { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', label: 'VERIFICATION ERROR' },
  };

  const badge = badgeStyles[result.state];
  const isErrorLike = ['failed', 'refunded', 'not_found', 'invalid', 'error'].includes(result.state);

  return (
    <section
      aria-labelledby="reg-status-heading"
      style={{
        maxWidth: '640px',
        margin: '48px auto',
        padding: '0 16px',
        fontFamily: "'Inter', sans-serif",
      }}
    >
      <div
        style={{
          background: '#FFFFFF',
          border: '1.5px solid #0B0F19',
          borderRadius: '14px',
          padding: '28px 24px',
          boxShadow: '4px 4px 0 #0B0F19',
        }}
      >
        <p
          style={{
            margin: '0 0 8px',
            fontSize: '11px',
            fontWeight: 800,
            letterSpacing: '0.06em',
            fontFamily: "'JetBrains Mono', monospace",
            color: '#64748B',
            textTransform: 'uppercase',
          }}
        >
          // PAYMENT VERIFICATION
        </p>

        <h1
          id="reg-status-heading"
          style={{
            margin: '0 0 14px',
            fontSize: '26px',
            fontWeight: 800,
            color: '#0B0F19',
            fontFamily: "'Space Grotesk', sans-serif",
            lineHeight: 1.2,
          }}
        >
          Registration Payment Status
        </h1>

        <div style={{ marginBottom: '16px' }}>
          <span
            style={{
              display: 'inline-block',
              padding: '4px 10px',
              borderRadius: '6px',
              background: badge.bg,
              border: `1px solid ${badge.border}`,
              color: badge.text,
              fontSize: '11px',
              fontWeight: 800,
              fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            {badge.label}
          </span>
        </div>

        {result.state === 'checking' ? (
          <div style={{ marginBottom: '18px' }}>
            <progress
              aria-label="Verifying payment status with server"
              style={{ width: '100%', height: '8px', accentColor: '#FF5500', marginBottom: '10px' }}
            />
            <p style={{ margin: 0, fontSize: '14px', color: '#475569', lineHeight: 1.6 }}>
              {result.message}
            </p>
          </div>
        ) : (
          <div
            role={isErrorLike ? 'alert' : 'status'}
            aria-live={isErrorLike ? 'assertive' : 'polite'}
            style={{
              padding: '14px 16px',
              borderRadius: '8px',
              background: badge.bg,
              border: `1px solid ${badge.border}`,
              color: badge.text,
              fontSize: '14px',
              lineHeight: 1.6,
              marginBottom: '18px',
            }}
          >
            <p style={{ margin: 0, fontWeight: 600 }}>{result.message}</p>
            {result.orderId && (
              <p
                style={{
                  margin: '8px 0 0',
                  fontSize: '12px',
                  fontFamily: "'JetBrains Mono', monospace",
                  wordBreak: 'break-all',
                }}
              >
                Order Reference: <strong>{result.orderId}</strong>
              </p>
            )}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          {result.state === 'confirmed' ? (
            <a
              href="/dashboard/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '10px 20px',
                borderRadius: '8px',
                background: '#FF5500',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: '13.5px',
                textDecoration: 'none',
                border: '1.5px solid #0B0F19',
              }}
            >
              Open Squad Dashboard →
            </a>
          ) : (
            <>
              {(result.state === 'pending' || result.state === 'error') && (
                <button
                  type="button"
                  onClick={() => void runVerification()}
                  style={{
                    minHeight: '44px',
                    padding: '10px 18px',
                    borderRadius: '8px',
                    background: '#0B0F19',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    fontSize: '13px',
                    cursor: 'pointer',
                    border: 'none',
                  }}
                >
                  Re-check Payment Status
                </button>
              )}
              <a
                href="/dashboard/#payment"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '10px 18px',
                  borderRadius: '8px',
                  background: '#FF5500',
                  color: '#0B0F19',
                  fontWeight: 800,
                  fontSize: '13px',
                  textDecoration: 'none',
                  border: '1.5px solid #0B0F19',
                }}
              >
                Go to Squad Payment Portal →
              </a>
              <a
                href="/contact/"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '10px 16px',
                  borderRadius: '8px',
                  background: '#FFFFFF',
                  color: '#0B0F19',
                  fontWeight: 700,
                  fontSize: '13px',
                  textDecoration: 'none',
                  border: '1px solid #CBD5E1',
                }}
              >
                Contact Helpdesk
              </a>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
