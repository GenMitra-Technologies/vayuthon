import { resolveApiBase } from '../../utils/api-base';
import { useEffect, useState } from 'react';
import type { RegistrationSuccessData } from './types';
import { buildWhatsAppShareUrl, buildReferralLink } from '../../../../shared/referrals';
import { siteUrl } from '../../data/site';

interface RegistrationSuccessProps {
  successData: RegistrationSuccessData;
  teamName: string;
  isInsideDashboard?: boolean;
  verifyingPayment: boolean;
  paymentError?: string | null;
  checkoutNotice?: string | null;
  onLaunchPayment: () => void;
  onSuccess?: (teamData: any) => void;
  blockedAtCheckout?: boolean;
  onJoinWaitlist?: () => void;
}

export default function RegistrationSuccess({
  successData,
  teamName,
  isInsideDashboard,
  verifyingPayment,
  paymentError,
  checkoutNotice,
  onLaunchPayment,
  onSuccess,
  blockedAtCheckout,
  onJoinWaitlist,
}: RegistrationSuccessProps) {
  // A team record is created before its gateway payment so Cashfree/Razorpay
  // callbacks can be matched safely. A team ID is therefore never evidence of
  // payment or confirmed registration.
  const paymentRequired = successData?.payment?.required === true;
  const isConfirmed = successData?.status === 'confirmed';
  const paymentPending = paymentRequired && !isConfirmed;
  const paymentDeferred = successData.payment?.deferred === true;

  const [referralInfo, setReferralInfo] = useState<{ referralCode?: string; referralLink?: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isConfirmed && successData?.teamId) {
      const apiBase = resolveApiBase();
      fetch(`${apiBase}/api/referrals/squad/${successData.teamId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.referralCode) {
            setReferralInfo({
              referralCode: data.referralCode,
              referralLink: data.referralLink || buildReferralLink(data.referralCode, siteUrl),
            });
          }
        })
        .catch(() => {});
    }
  }, [isConfirmed, successData?.teamId]);

  return (
    <div style={{
      background: '#FFFFFF',
      border: `2px solid ${isConfirmed ? '#10B981' : '#FF5500'}`,
      borderRadius: '16px',
      padding: '36px 28px',
      boxShadow: `4px 4px 0 ${isConfirmed ? '#10B981' : '#FF5500'}`,
      width: '100%',
      maxWidth: isInsideDashboard ? '100%' : '820px',
      margin: isInsideDashboard ? '0' : '0 auto',
      textAlign: 'center',
      boxSizing: 'border-box',
    }}>
      <div style={{
        width: '54px',
        height: '54px',
        borderRadius: '50%',
        background: isConfirmed ? '#ECFDF5' : '#FFF1EB',
        border: `1.5px solid ${isConfirmed ? '#10B981' : '#FF5500'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '0 auto 16px',
        fontSize: '24px'
      }}>
        {isConfirmed ? '✓' : '⚡'}
      </div>

      <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '24px', fontWeight: 800, marginBottom: '8px', color: '#0B0F19' }}>
        {isConfirmed ? 'Squad Registered Successfully!' : blockedAtCheckout || !paymentPending ? 'Squad Registration Created' : paymentDeferred ? 'Squad Created' : 'Payment Pending'}
      </h3>

      <p style={{ color: '#64748B', fontSize: '14.5px', marginBottom: '24px', lineHeight: 1.6 }}>
        {isConfirmed
          ? `Your squad "${teamName}" has been officially registered for VAYUTHON 2026. Welcome aboard!`
          : paymentDeferred
            ? `"${teamName}" is saved. You can review the plan and pay in your dashboard when ready.`
            : `Registration initialized for "${teamName}". Complete the squad checkout to confirm your spot.`}
      </p>

      {isConfirmed && successData.payment?.couponCode && Number(successData.payment.discount) > 0 && (
        <div role="status" style={{ background: '#ECFDF5', border: '1px solid #86EFAC', borderRadius: '10px', padding: '14px 18px', margin: '16px auto', maxWidth: '520px', color: '#166534', fontSize: '14px' }}>
          Coupon <strong>{successData.payment.couponCode}</strong> applied: ₹{successData.payment.originalFee} − ₹{successData.payment.discount} discount. <strong>Amount due: ₹0.</strong>
        </div>
      )}
      {paymentPending && successData.payment && (
        <div style={{
          background: '#F8FAFC',
          border: '1px solid #CBD5E1',
          borderRadius: '12px',
          padding: '24px',
          marginBottom: '24px',
          textAlign: 'center'
        }}>
          <p style={{
            fontSize: '12.5px',
            fontWeight: 700,
            color: '#9A3412',
            background: '#FFF7ED',
            border: '1px solid #FDBA74',
            borderRadius: '6px',
            padding: '8px 12px',
            margin: '0 auto 16px',
            maxWidth: '440px',
          }}>
            Your place is confirmed only after payment.
          </p>

          {paymentError && <p className="reg-error-box" role="alert">{paymentError}</p>}
          {checkoutNotice && <p role="status">{checkoutNotice}</p>}
          {successData.payment.orderId && successData.payment.provider !== 'cash_on_site' && (
            <p><a href={`/registration/status/?order_id=${encodeURIComponent(successData.payment.orderId)}`}>Check payment status</a></p>
          )}

          {blockedAtCheckout ? (
            <div style={{
              background: '#FFF7ED',
              border: '1.5px solid #F97316',
              borderRadius: '10px',
              padding: '16px',
              margin: '12px 0',
            }}>
              <h4 style={{ margin: '0 0 6px', fontSize: '16px', color: '#9A3412', fontWeight: 800 }}>
                Registration full. Join the waitlist
              </h4>
              <p style={{ fontSize: '12.5px', color: '#7C2D12', margin: '0 0 14px', lineHeight: 1.5 }}>
                The event confirmed-squad limit was reached while your checkout was in progress. Places are confirmed strictly upon completed payment. Please join the waitlist below.
              </p>
              {onJoinWaitlist && (
                <button
                  type="button"
                  onClick={onJoinWaitlist}
                  className="btn-builder-orange"
                  style={{ padding: '9px 20px', fontSize: '13px', cursor: 'pointer' }}
                >
                  Join Priority Waitlist →
                </button>
              )}
            </div>
          ) : (
            <>
              <div style={{ fontSize: '13px', color: '#64748B', marginBottom: '8px' }}>
                {successData.payment.plan?.name || 'Registration Plan'}{successData.payment.discount ? ' · after coupon' : ''}
              </div>
              {successData.payment.discount ? <div style={{ fontSize: 13, color: '#64748B', marginBottom: 4 }}>
                ₹{successData.payment.originalFee} − coupon {successData.payment.couponCode} (−₹{successData.payment.discount})
              </div> : null}
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif", marginBottom: '16px' }}>
                ₹{successData.payment.fee} <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748B' }}>/ team</span>
              </div>
              {paymentDeferred ? (
                <>
                  {isInsideDashboard && onSuccess ? (
                    <button type="button" className="btn-builder-orange" onClick={() => onSuccess(successData)}>
                      Go to Payment →
                    </button>
                  ) : (
                    <a href="/dashboard/#payment" className="btn-builder-orange">Go to Payment →</a>
                  )}
                  <p style={{ fontSize: 12, color: '#64748B', marginTop: 10 }}>No payment was started when you saved.</p>
                </>
              ) : successData.payment.provider === 'cash_on_site' ? (
                <p>Pay by cash or UPI at the registration desk. Staff will confirm your payment.</p>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onLaunchPayment}
                    disabled={verifyingPayment}
                    className="btn-builder-orange"
                    style={{ padding: '13px 32px', fontSize: '15px', cursor: 'pointer' }}
                  >
                    {verifyingPayment ? 'Opening secure checkout…' : `Pay ₹${successData.payment.fee} via ${successData.payment.provider} →`}
                  </button>
                  <p style={{ fontSize: '12px', color: '#64748B', marginTop: '10px' }}>
                    You will complete payment in the secure gateway. The event API verifies its final status before confirmation.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      )}

      {isConfirmed && (
        <div style={{
          background: '#FFF7ED',
          border: '1.5px solid #F97316',
          borderRadius: '14px',
          padding: '20px 24px',
          margin: '20px 0',
          textAlign: 'center',
        }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#C2410C', fontFamily: "'JetBrains Mono', monospace", letterSpacing: '0.05em' }}>
            // INVITE OTHER SQUADS
          </span>
          <h4 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, margin: '6px 0 8px', color: '#9A3412' }}>
            Share VAYUTHON 2026 With Peer Builders!
          </h4>
          <p style={{ fontSize: '13px', color: '#7C2D12', margin: '0 auto 16px', maxWidth: '540px', lineHeight: 1.5 }}>
            Team Pass is ₹499 per team. Team Pass + Meals is ₹1,199 per team and includes lunch and dinner on 19 Dec for all registered members. Share your squad's link and challenge your friends to build alongside you.
          </p>

          {referralInfo?.referralLink && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'center' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                background: '#FFFFFF',
                border: '1px dashed #F97316',
                borderRadius: '8px',
                padding: '8px 14px',
                maxWidth: '100%',
              }}>
                <code style={{ fontSize: '13px', color: '#0B0F19', wordBreak: 'break-all' }}>
                  {referralInfo.referralLink}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    if (referralInfo?.referralLink) {
                      navigator.clipboard.writeText(referralInfo.referralLink);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }
                  }}
                  style={{
                    padding: '4px 10px',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: copied ? '#ECFDF5' : '#F1F5F9',
                    color: copied ? '#059669' : '#0F172A',
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                  }}
                >
                  {copied ? '✓ Copied' : 'Copy'}
                </button>
              </div>

              <a
                href={buildWhatsAppShareUrl(referralInfo.referralLink)}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: '#25D366',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  textDecoration: 'none',
                  padding: '10px 22px',
                  borderRadius: '8px',
                  boxShadow: '0 2px 4px rgba(37, 211, 102, 0.25)',
                }}
              >
                <span>Share on WhatsApp ↗</span>
              </a>
            </div>
          )}
        </div>
      )}

      {isConfirmed && <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
        {paymentRequired && Number(successData.payment?.fee) > 0 && (
          <a href="/dashboard/#payment" className="btn-builder-white" style={{ textDecoration: 'none' }}>
            View paid invoice
          </a>
        )}
        {isInsideDashboard ? (
          <button
            type="button"
            onClick={() => {
              if (onSuccess) onSuccess(successData);
            }}
            className="btn-builder-orange"
            style={{ cursor: 'pointer', padding: '12px 26px', fontSize: '14px', border: 'none' }}
          >
            Open Squad Hub →
          </button>
        ) : (
          <a href="/dashboard" className="btn-builder-orange" style={{ textDecoration: 'none' }}>
            Open Squad in Dashboard →
          </a>
        )}
      </div>
      }
    </div>
  );
}
