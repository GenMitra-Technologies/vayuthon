import React, { useState } from 'react';

interface Participant {
  name: string;
  email: string;
  phone: string;
  college: string;
  degree: string;
  graduationYear: number;
  isCaptain: boolean;
}

export default function RegistrationForm() {
  const [teamName, setTeamName] = useState('');
  const [problemTitle, setProblemTitle] = useState('');
  const [solutionMedium, setSolutionMedium] = useState<'software' | 'hardware' | 'hybrid' | 'deeptech_other'>('hybrid');
  const [hardwareDetails, setHardwareDetails] = useState('');
  const [preferredProvider, setPreferredProvider] = useState<'razorpay' | 'cashfree'>('razorpay');
  const [consent, setConsent] = useState(false);

  const [participants, setParticipants] = useState<Participant[]>([
    {
      name: '',
      email: '',
      phone: '',
      college: '',
      degree: 'B.Tech / B.E.',
      graduationYear: 2026,
      isCaptain: true,
    },
  ]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<any | null>(null);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!consent) {
      setErrorMsg('Captain consent is required before submitting registration.');
      return;
    }

    setLoading(true);

    try {
      const apiUrl = (import.meta as any).env?.PUBLIC_API_URL || 'http://localhost:8787';
      const payload = {
        editionSlug: '2026',
        teamName,
        problemStatementTitle: problemTitle,
        solutionMedium,
        hardwareDetails: hardwareDetails || undefined,
        captainConsent: true,
        preferredProvider,
        participants,
      };

      const res = await fetch(`${apiUrl}/api/registrations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || 'Registration failed');
      }

      setSuccessData(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Network error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [paymentVerified, setPaymentVerified] = useState(false);

  const handleLaunchPayment = async () => {
    if (!successData?.payment) return;
    const { provider, orderId, amountSubunits, currency } = successData.payment;
    const apiUrl = (import.meta as any).env?.PUBLIC_API_URL || 'http://localhost:8787';
    const razorpayKey = (import.meta as any).env?.PUBLIC_RAZORPAY_KEY_ID || 'rzp_test_placeholder';

    if (provider === 'razorpay') {
      // Dynamically load Razorpay SDK if not present
      if (!(window as any).Razorpay) {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        document.body.appendChild(script);
        await new Promise((resolve) => { script.onload = resolve; });
      }

      const options = {
        key: razorpayKey,
        amount: amountSubunits,
        currency: currency || 'INR',
        name: 'VAYUTHON 2026',
        description: `Squad Registration: ${teamName}`,
        order_id: orderId,
        handler: async (response: any) => {
          setVerifyingPayment(true);
          try {
            const verifyRes = await fetch(`${apiUrl}/api/payments/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                provider: 'razorpay',
                orderId: response.razorpay_order_id,
                paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || 'Server verification failed.');
            }
            setPaymentVerified(true);
          } catch (err: any) {
            setErrorMsg(`Payment was captured by gateway, but server verification failed: ${err.message}. Please save your payment ID: ${response.razorpay_payment_id}`);
          } finally {
            setVerifyingPayment(false);
          }
        },
        prefill: {
          name: participants[0]?.name,
          email: participants[0]?.email,
          contact: participants[0]?.phone,
        },
        theme: { color: '#FF5500' },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } else if (provider === 'cashfree') {
      const paymentSessionId = successData.payment.paymentSessionId;
      if (!paymentSessionId) {
        setErrorMsg('Payment session ID is missing for Cashfree order. Webhook reconciliation is active.');
        return;
      }

      setVerifyingPayment(true);
      setErrorMsg(null);

      try {
        // Dynamically load Cashfree Drop SDK v3 if not already in DOM
        if (!(window as any).Cashfree) {
          const script = document.createElement('script');
          script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
          script.async = true;
          document.body.appendChild(script);
          await new Promise((resolve, reject) => {
            script.onload = resolve;
            script.onerror = () => reject(new Error('Failed to load Cashfree checkout SDK.'));
          });
        }

        // Cashfree Drop JS v3 configuration: mode is 'sandbox' by default unless configured
        const cashfreeMode = (import.meta as any).env?.PUBLIC_CASHFREE_MODE || 'sandbox';
        const cashfree = (window as any).Cashfree({
          mode: cashfreeMode === 'production' ? 'production' : 'sandbox',
        });

        const checkoutResult = await cashfree.checkout({
          paymentSessionId: paymentSessionId,
          redirectTarget: '_modal',
        });

        if (checkoutResult?.error) {
          throw new Error(checkoutResult.error.message || 'Cashfree checkout dismissed or interrupted.');
        }

        // CRITICAL: Never trust client-side return or modal dismiss as final payment proof.
        // Send orderId to server verification endpoint.
        const verifyRes = await fetch(`${apiUrl}/api/payments/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: 'cashfree',
            orderId: orderId,
          }),
        });

        const verifyData = await verifyRes.json();
        if (verifyRes.ok && verifyData.success) {
          setPaymentVerified(true);
        } else {
          setErrorMsg(
            'Payment initiated. Awaiting gateway webhook reconciliation to confirm squad status. Please save your order ID: ' +
              orderId
          );
        }
      } catch (err: any) {
        setErrorMsg(`Cashfree checkout error: ${err.message}. Please save your order ID: ${orderId}`);
      } finally {
        setVerifyingPayment(false);
      }
    } else {
      setErrorMsg(`Unsupported payment provider: ${provider}`);
    }
  };

  if (successData) {
    const isPaid = successData.payment?.required;
    const isConfirmed = !isPaid || paymentVerified || successData.status === 'confirmed';

    return (
      <div style={{
        background: '#FFFFFF',
        border: `2px solid ${isConfirmed ? '#10B981' : '#FF5500'}`,
        borderRadius: '16px',
        padding: '36px',
        boxShadow: `6px 6px 0 ${isConfirmed ? '#10B981' : '#FF5500'}`,
        maxWidth: '720px',
        margin: '0 auto',
        textAlign: 'center'
      }}>
        <div style={{
          width: '54px',
          height: '54px',
          borderRadius: '50%',
          background: isConfirmed ? '#ECFDF5' : '#FFF1EB',
          color: isConfirmed ? '#10B981' : '#FF5500',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 16px',
          fontSize: '28px',
          fontWeight: 'bold'
        }}>
          {isConfirmed ? '✓' : '⏱'}
        </div>
        <h2 style={{ fontFamily: 'Syne, sans-serif', fontSize: '28px', fontWeight: 800, marginBottom: '8px' }}>
          {isConfirmed ? 'Registration Confirmed!' : 'Squad Created — Payment Required'}
        </h2>
        <p style={{ color: '#475569', fontSize: '15px', marginBottom: '24px', lineHeight: 1.6 }}>
          {isConfirmed
            ? 'Your squad registration has been verified and recorded.'
            : 'Complete the payment checkout below to confirm your squad on the roster.'}
        </p>

        <div style={{
          background: '#F8FAFC',
          border: '1px solid #E2E8F0',
          borderRadius: '12px',
          padding: '20px',
          textAlign: 'left',
          fontSize: '13px',
          marginBottom: '24px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ color: '#64748B', fontFamily: 'Fira Code, monospace' }}>TEAM_ID</span>
            <span style={{ fontWeight: 700 }}>{successData.teamId}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ color: '#64748B', fontFamily: 'Fira Code, monospace' }}>STATUS</span>
            <span style={{
              fontWeight: 700,
              color: isConfirmed ? '#10B981' : '#FF5500',
              textTransform: 'uppercase'
            }}>
              {isConfirmed ? 'CONFIRMED' : 'PENDING_PAYMENT'}
            </span>
          </div>
          {isPaid && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: '#64748B', fontFamily: 'Fira Code, monospace' }}>FEE_AMOUNT</span>
              <span style={{ fontWeight: 700 }}>₹{successData.payment.fee} ({successData.payment.feeUnit})</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#64748B', fontFamily: 'Fira Code, monospace' }}>SQUAD_SIZE</span>
            <span style={{ fontWeight: 700 }}>{participants.length} Builders</span>
          </div>
        </div>

        {!isConfirmed && isPaid && (
          <div style={{ marginBottom: '24px' }}>
            <button
              type="button"
              onClick={handleLaunchPayment}
              disabled={verifyingPayment}
              className="btn-builder-orange"
              style={{ padding: '14px 32px', fontSize: '15px' }}
            >
              {verifyingPayment ? 'Verifying with Server...' : `Pay ₹${successData.payment.fee} via ${successData.payment.provider} →`}
            </button>
            <p style={{ fontSize: '12px', color: '#64748B', marginTop: '10px' }}>
              Payment status is verified directly by the V2 API before final confirmation.
            </p>
          </div>
        )}

        <a href="/" className="btn-builder" style={{ textDecoration: 'none' }}>
          Return to Overview
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} style={{ maxWidth: '840px', margin: '0 auto' }}>
      {/* Registration Status Banner — VAYUTHON Builder Neo-Brutalist Theme */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #0B0F19',
        borderRadius: '14px',
        boxShadow: '4px 4px 0 #0B0F19',
        overflow: 'hidden',
        marginBottom: '28px'
      }}>
        {/* Terminal Header Bar */}
        <div style={{
          background: '#0B0F19',
          color: '#FFFFFF',
          padding: '9px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontFamily: "'Fira Code', monospace",
          fontSize: '11px',
          letterSpacing: '0.04em'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
            <span style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              background: '#F59E0B',
              boxShadow: '0 0 8px #F59E0B',
              display: 'inline-block'
            }} />
            <span style={{ fontWeight: 700, color: '#F59E0B' }}>STATUS // REGISTRATION_STARTS_SOON</span>
          </div>
          <span style={{ color: '#94A3B8', fontSize: '10px' }}>PROTOCOL // VAYUTHON_2026</span>
        </div>

        {/* Content Body */}
        <div style={{
          padding: '18px 22px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px',
          background: 'linear-gradient(180deg, #FFFFFF 0%, #FAFAFC 100%)'
        }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: '10px',
            background: '#FFF1EB',
            border: '1px solid #FFD9CC',
            color: '#FF5500',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{
              fontFamily: "'Syne', sans-serif",
              fontSize: '16px',
              fontWeight: 800,
              color: '#0B0F19',
              letterSpacing: '-0.01em',
              marginBottom: '3px'
            }}>
              Registration Window Opening Soon
            </div>
            <div style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: '13px',
              color: '#475569',
              lineHeight: 1.55
            }}>
              Confirmed Event Date: <strong style={{ color: '#0B0F19' }}>19 December 2026 (24 Hours Non-Stop)</strong> at Chalapathi University, AP. Official registration deadlines and schedule will activate upon final review by event organizers.
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div style={{
          background: '#FFF1F2',
          border: '1px solid #0B0F19',
          borderRadius: '12px',
          boxShadow: '3px 3px 0 #EF4444',
          color: '#991B1B',
          padding: '14px 18px',
          marginBottom: '24px',
          fontSize: '13px',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          fontFamily: "'Plus Jakarta Sans', sans-serif"
        }}>
          <span style={{
            background: '#FEE2E2',
            color: '#DC2626',
            width: '26px',
            height: '26px',
            borderRadius: '6px',
            border: '1px solid #FCA5A5',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '13px',
            fontWeight: 800,
            flexShrink: 0,
            fontFamily: "'Fira Code', monospace"
          }}>!</span>
          <span style={{ flex: 1 }}>{errorMsg}</span>
        </div>
      )}

      {/* 1. Squad & Problem Details */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '30px',
        boxShadow: '4px 4px 0 #0B0F19',
        marginBottom: '28px'
      }}>
        <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '20px', fontWeight: 800, marginBottom: '6px' }}>
          1. Squad & Problem Definition
        </h3>
        <p style={{ fontSize: '13px', color: '#64748B', marginBottom: '20px' }}>
          Define your original mission. No assigned prompt or mandatory track required.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: 'Fira Code, monospace', marginBottom: '6px' }}>
              TEAM NAME *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. AeroBuilders Alpha"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '14px',
                fontFamily: 'inherit'
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: 'Fira Code, monospace', marginBottom: '6px' }}>
              YOUR PROBLEM STATEMENT / PROJECT TITLE *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Autonomous high-voltage line inspection drone with edge vision"
              value={problemTitle}
              onChange={(e) => setProblemTitle(e.target.value)}
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '14px',
                fontFamily: 'inherit'
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: 'Fira Code, monospace', marginBottom: '6px' }}>
                SOLUTION MEDIUM *
              </label>
              <select
                value={solutionMedium}
                onChange={(e) => setSolutionMedium(e.target.value as any)}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '14px',
                  background: '#FFFFFF',
                  fontFamily: 'inherit'
                }}
              >
                <option value="software">Pure Software / AI Solution</option>
                <option value="hardware">Physical Hardware / Robotics / Drone</option>
                <option value="hybrid">Connected Hybrid (Cyber-Physical)</option>
                <option value="deeptech_other">Deep Tech / Wildcard Experiment</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: 'Fira Code, monospace', marginBottom: '6px' }}>
                PAYMENT GATEWAY (IF FEE ACTIVE)
              </label>
              <select
                value={preferredProvider}
                onChange={(e) => setPreferredProvider(e.target.value as any)}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '14px',
                  background: '#FFFFFF',
                  fontFamily: 'inherit'
                }}
              >
                <option value="razorpay">Razorpay (UPI / Cards / NetBanking)</option>
                <option value="cashfree">Cashfree (UPI / Cards / Wallets)</option>
              </select>
            </div>
          </div>

          {(solutionMedium === 'hardware' || solutionMedium === 'hybrid') && (
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: 'Fira Code, monospace', marginBottom: '6px' }}>
                HARDWARE / ROBOTICS / DRONE DETAILS (FOR ON-SITE SAFETY BENCH)
              </label>
              <textarea
                placeholder="Mention key microcontrollers, batteries, drone propellers, or sensor shields you plan to bring..."
                value={hardwareDetails}
                onChange={(e) => setHardwareDetails(e.target.value)}
                rows={3}
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '13px',
                  fontFamily: 'inherit'
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* 2. Squad Members (1 to 5) */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '30px',
        boxShadow: '4px 4px 0 #0B0F19',
        marginBottom: '28px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontFamily: 'Syne, sans-serif', fontSize: '20px', fontWeight: 800 }}>
              2. Squad Members ({participants.length} / 5)
            </h3>
            <p style={{ fontSize: '13px', color: '#64748B' }}>
              Member 1 is designated as Squad Captain. Solo registrations (1 member) are fully supported.
            </p>
          </div>
          {participants.length < 5 && (
            <button
              type="button"
              onClick={addParticipant}
              className="btn-builder-white"
              style={{ fontSize: '12px', padding: '8px 14px' }}
            >
              + Add Member
            </button>
          )}
        </div>

        {participants.map((p, idx) => (
          <div
            key={idx}
            style={{
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '12px',
              padding: '20px',
              marginBottom: '16px',
              position: 'relative'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{
                fontFamily: 'Fira Code, monospace',
                fontSize: '11px',
                fontWeight: 700,
                color: p.isCaptain ? '#FF5500' : '#4F46E5',
                background: p.isCaptain ? '#FFF1EB' : '#EEF2FF',
                padding: '3px 8px',
                borderRadius: '4px'
              }}>
                {p.isCaptain ? '★ SQUAD CAPTAIN' : `MEMBER #${idx + 1}`}
              </span>

              {participants.length > 1 && !p.isCaptain && (
                <button
                  type="button"
                  onClick={() => removeParticipant(idx)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#EF4444',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Remove Member
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vikram Rao"
                  value={p.name}
                  onChange={(e) => updateParticipant(idx, 'name', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. vikram@college.edu"
                  value={p.email}
                  onChange={(e) => updateParticipant(idx, 'email', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. 9876543210"
                  value={p.phone}
                  onChange={(e) => updateParticipant(idx, 'phone', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>
                  College / Institution *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Your College / University Name"
                  value={p.college}
                  onChange={(e) => updateParticipant(idx, 'college', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>
                  Degree Program *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. B.Tech Computer Science"
                  value={p.degree}
                  onChange={(e) => updateParticipant(idx, 'degree', e.target.value)}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>
                  Graduation Year *
                </label>
                <select
                  value={p.graduationYear}
                  onChange={(e) => updateParticipant(idx, 'graduationYear', parseInt(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontSize: '13px',
                    background: '#FFFFFF'
                  }}
                >
                  <option value={2025}>2025</option>
                  <option value={2026}>2026</option>
                  <option value={2027}>2027</option>
                  <option value={2028}>2028</option>
                  <option value={2029}>2029</option>
                </select>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 3. Captain Consent & Submit */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '4px 4px 0 #0B0F19',
        marginBottom: '28px'
      }}>
        <label style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#FF5500' }}
          />
          <span style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5 }}>
            <strong>Captain Authorization:</strong> I verify that all listed participant details are accurate and that every member has given explicit consent to be registered for VAYUTHON 2026 under my squad leadership.
          </span>
        </label>
      </div>

      <div style={{ textAlign: 'center' }}>
        <button
          type="submit"
          disabled={loading}
          className="btn-builder-orange"
          style={{
            fontSize: '16px',
            padding: '16px 40px',
            opacity: loading ? 0.7 : 1,
            cursor: loading ? 'not-allowed' : 'pointer'
          }}
        >
          {loading ? 'Submitting Registration...' : 'Confirm & Register Squad →'}
        </button>
      </div>
    </form>
  );
}
