import MemberLinks from '../privacy/MemberLinks';
import React from 'react';
import type { RegistrationSuccessData } from './types';

interface RegistrationSuccessProps {
  successData: RegistrationSuccessData;
  teamName: string;
  isInsideDashboard?: boolean;
  verifyingPayment: boolean;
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
        {isConfirmed ? 'Squad Registered Successfully!' : 'Squad Registration Created'}
      </h3>

      <p style={{ color: '#64748B', fontSize: '14.5px', marginBottom: '24px', lineHeight: 1.6 }}>
        {isConfirmed
          ? `Your squad "${teamName}" has been officially registered for VAYUTHON 2026. Welcome aboard!`
          : `Registration initialized for "${teamName}". Complete the squad checkout to confirm your spot.`}
      </p>

      <MemberLinks teamId={successData.teamId} apiBase={import.meta.env.PUBLIC_API_URL || 'https://vayuthonapi.genmitra.com'} token={typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null} initialLinks={successData.memberLinks || []} />
      <p><a href="/parent-form" target="_blank" rel="noreferrer">Parent form (for players under 18)</a></p>
      {paymentPending && (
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
                Registration Fee
              </div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif", marginBottom: '16px' }}>
                ₹{successData.payment.fee} <span style={{ fontSize: '13px', fontWeight: 500, color: '#64748B' }}>/ team</span>
              </div>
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
        </div>
      )}

      {isConfirmed && <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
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
