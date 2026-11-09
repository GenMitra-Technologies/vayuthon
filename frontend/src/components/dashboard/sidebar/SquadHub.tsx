import TeamJoin from './TeamJoin';
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { TeamData, AuthUser, DashboardTab } from '../types';
import SponsorZone from './SponsorZone';
import SquadJourney from './SquadJourney';
import { buildWhatsAppShareUrl, buildReferralLink } from '../../../../../shared/referrals';
import { siteUrl } from '../../../data/site';

interface SquadHubProps {
  user: AuthUser | null;
  team: TeamData | null;
  onGoToRegister: () => void;
  onGoToTeam?: () => void;
  onGoToPayment?: () => void;
  onGoToDeliverables?: () => void;
  feedbackEnabled?: boolean;
  apiBase: string;
  token?: string | null;
  onTeamUpdated?: () => void;
}

export default function SquadHub({
  user,
  team,
  onGoToRegister,
  onGoToTeam,
  onGoToPayment,
  onGoToDeliverables,
  feedbackEnabled = false,
  apiBase,
  token,
  onTeamUpdated,
}: SquadHubProps) {
  const [feedbackQr, setFeedbackQr] = useState('');
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [savingReferralPreference, setSavingReferralPreference] = useState(false);
  const [referralPreferenceError, setReferralPreferenceError] = useState('');
  const feedbackUrl = team?.feedbackToken && typeof window !== 'undefined' ? `${window.location.origin}/feedback?team=${team.feedbackToken}` : '';
  const squadRefCode = team?.referralCode || '';
  const squadRefLink = team?.referralLink || (squadRefCode ? buildReferralLink(squadRefCode, siteUrl) : '');
  const paidCount = team?.paidReferralCount ?? 0;
  useEffect(() => {
    if (feedbackEnabled && feedbackUrl) {
      QRCode.toDataURL(feedbackUrl, { width: 180, margin: 1 })
        .then(setFeedbackQr)
        .catch(() => setFeedbackQr(''));
    } else {
      setFeedbackQr('');
    }
  }, [feedbackEnabled, feedbackUrl]);

  const handleNavigateTab = (tab: DashboardTab) => {
    if (tab === 'team' && onGoToTeam) {
      onGoToTeam();
    } else if (tab === 'payment' && onGoToPayment) {
      onGoToPayment();
    } else if (tab === 'deliverables' && onGoToDeliverables) {
      onGoToDeliverables();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vayuthon:switch-tab', { detail: tab }));
    }
  };

  const updatePublicReferralPreference = async (showInTopReferrers: boolean) => {
    setSavingReferralPreference(true);
    setReferralPreferenceError('');
    try {
      const response = await fetch(`${apiBase}/api/squad/referral-preference`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ showInTopReferrers }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not update this preference.');
      onTeamUpdated?.();
    } catch (err: any) {
      setReferralPreferenceError(err.message || 'Could not update this preference.');
    } finally {
      setSavingReferralPreference(false);
    }
  };

  if (!team) {
    return (
      <SponsorZone apiBase={apiBase}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px 28px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px', marginBottom: '14px' }}>
              <div>
                <span style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '11px',
                  fontWeight: 800,
                  color: '#FF5500',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  display: 'block',
                  marginBottom: '4px',
                }}>
                  // SQUAD ONBOARDING
                </span>
                <h2 style={{
                  fontFamily: "'Space Grotesk', 'Inter', sans-serif",
                  fontSize: '20px',
                  fontWeight: 800,
                  margin: '0 0 4px',
                  color: '#0B0F19',
                  letterSpacing: '-0.02em',
                }}>
                  Register Your Squad to Unlock Full Workspace
                </h2>
                <p style={{ color: '#64748B', fontSize: '13px', margin: 0, maxWidth: '620px', lineHeight: 1.45 }}>
                  Signed in as <strong>{user?.email}</strong>. Form your squad (solo or 2–5 members) to proceed to payment and unlock passes, Wi-Fi, and mentor assistance.
                </p>
              </div>

              <button
                type="button"
                onClick={onGoToRegister}
                className="btn-builder-orange"
                style={{
                  padding: '9px 20px',
                  fontSize: '13px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  border: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                + Register Squad Now →
              </button>
            </div>

            {/* Compact 1-line Roadmap Breadcrumb */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 12px',
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '8px',
              fontSize: '11.5px',
              color: '#475569',
              flexWrap: 'wrap',
            }}>
              <span style={{ fontWeight: 800, color: '#C2410C', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#FF5500', display: 'inline-block' }}></span>
                1. Register Squad (Current)
              </span>
              <span style={{ color: '#94A3B8' }}>➔</span>
              <span style={{ color: '#64748B', fontWeight: 600 }}>2. Complete Payment (₹999)</span>
              <span style={{ color: '#94A3B8' }}>➔</span>
              <span style={{ color: '#94A3B8' }}>3. Full Event Access Unlocked 🔒</span>
            </div>

            {/* Subtle Teammate Note */}
            <div style={{ marginTop: '12px', fontSize: '11.5px', color: '#64748B', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>💡</span>
              <span>
                Joining a friend's squad? Enter their team code below, or ask the captain to add your email (<strong style={{ color: '#0B0F19' }}>{user?.email}</strong>) under Team details.
              </span>
            </div>
          </div>
          <TeamJoin apiBase={apiBase} token={token} user={user} onUpdated={onTeamUpdated} />
        </div>
      </SponsorZone>
    );
  }

  const isConfirmed = team.status === 'confirmed' || team.status === 'checked_in';
  const displayStatus = isConfirmed ? 'CONFIRMED' : 'PAYMENT PENDING';
  const trackLabel = 'Open Innovation';

  return (
    <SponsorZone apiBase={apiBase}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* Payment Required Warning Banner when team is registered but payment not confirmed */}
        {!isConfirmed && (
          <div style={{
            background: '#FFF7ED',
            border: '1.5px solid #F97316',
            borderRadius: '12px',
            padding: '14px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            boxShadow: '0 2px 4px rgba(249, 115, 22, 0.08)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '20px' }}>⚠️</span>
              <div>
                <strong style={{ fontSize: '13.5px', color: '#9A3412', display: 'block' }}>
                  Squad Registered — Payment Required for Full Access
                </strong>
                <span style={{ fontSize: '12px', color: '#C2410C' }}>
                  Full workspace access (passes, meal tokens, campus Wi-Fi, and mentor tickets) unlocks only after payment is confirmed.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleNavigateTab('payment')}
              className="btn-builder-orange"
              style={{ padding: '8px 18px', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer', border: 'none' }}
            >
              Complete Payment Now →
            </button>
          </div>
        )}
        {/* Squad Status Overview Card */}
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '16px',
          padding: '24px 28px',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px -1px rgba(0, 0, 0, 0.04)',
        }}>
          <div className="squad-status-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
            <div className="squad-status-info" style={{ flex: 1, minWidth: '260px' }}>
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '10.5px',
                color: '#64748B',
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                display: 'block',
                marginBottom: '4px',
              }}>
                // REGISTERED SQUAD
              </span>
              <h1 style={{ fontFamily: "'Space Grotesk', 'Inter', sans-serif", fontSize: '24px', fontWeight: 800, margin: '0 0 6px', color: '#0B0F19', letterSpacing: '-0.02em', textTransform: 'uppercase' }}>
                {team.teamName}
              </h1>
              {team.publicId && (
                <p style={{ margin: '0 0 10px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, fontSize: '12px', color: '#4F46E5' }}>
                  {team.publicId}
                </p>
              )}
              <p style={{ margin: '0 0 6px', fontSize: '13px', color: '#334155' }}>
                <strong style={{ color: '#0F172A' }}>Track:</strong> {trackLabel}
              </p>
              <p style={{ margin: 0, fontSize: '13px', color: '#334155', maxWidth: '650px', lineHeight: 1.5 }}>
                <strong style={{ color: '#0F172A' }}>Challenge:</strong> {team.problemStatementTitle}
              </p>
            </div>

            <div className="squad-status-meta" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 800,
                fontSize: '11px',
                padding: '4px 12px',
                borderRadius: '6px',
                background: isConfirmed ? '#DCFCE7' : '#FEF3C7',
                color: isConfirmed ? '#15803D' : '#B45309',
                border: `1px solid ${isConfirmed ? '#86EFAC' : '#FDE68A'}`,
                letterSpacing: '0.03em',
              }}>
                STATUS: {displayStatus}
              </span>
              <span style={{
                fontSize: '10.5px',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '6px',
                background: '#F1F5F9',
                color: '#475569',
                border: '1px solid #E2E8F0',
                fontFamily: "'JetBrains Mono', monospace",
                letterSpacing: '0.03em',
              }}>
                MEDIUM: {team.solutionMedium?.toUpperCase() || 'HARDWARE + AI'}
              </span>

              <button
                type="button"
                onClick={() => handleNavigateTab('team')}
                style={{
                  marginTop: '14px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#0F172A',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: "'Inter', sans-serif",
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#94A3B8';
                  e.currentTarget.style.background = '#F8FAFC';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = '#CBD5E1';
                  e.currentTarget.style.background = '#FFFFFF';
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                <span>Edit Team Details</span>
              </button>
            </div>
          </div>

          {feedbackEnabled && feedbackQr && (
            <div style={{ marginTop: '18px', paddingTop: '16px', borderTop: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <img src={feedbackQr} width="110" height="110" alt="Project feedback QR code" style={{ padding: 5, background: '#fff', border: '1px solid #CBD5E1', borderRadius: 8 }}/>
              <div>
                <strong style={{ fontSize: 13 }}>Project feedback QR</strong>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748B' }}>
                  Display this at your project desk. Visitors can view your project and leave feedback while collection is enabled.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Squad Referral Card (Part 1: Open Referral) */}
        {squadRefCode && (
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '24px 28px',
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.04)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '14px' }}>
              <div>
                <span style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '11px',
                  fontWeight: 800,
                  color: '#FF5500',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  display: 'block',
                  marginBottom: '4px',
                }}>
                  // SQUAD REFERRAL & INVITATIONS
                </span>
                <h3 style={{
                  fontFamily: "'Space Grotesk', sans-serif",
                  fontSize: '19px',
                  fontWeight: 800,
                  margin: '0 0 6px',
                  color: '#0B0F19',
                }}>
                  Invite Other Squads to VAYUTHON 2026
                </h3>
                <p style={{ color: '#64748B', fontSize: '13px', margin: 0, maxWidth: '640px', lineHeight: 1.5 }}>
                  Share your squad's invite link with fellow students and builders. Registration is ₹999 per squad with lunch and dinner included for all members.
                </p>
              </div>

              {team?.topReferrer && <span style={{ padding: '6px 10px', borderRadius: 999, background: '#FEF3C7', border: '1px solid #FCD34D', color: '#92400E', fontWeight: 800, fontSize: 12 }}>Top Referrer · {team.topReferrerThreshold}+</span>}

              {/* Paid Squads Referred Counter */}
              <div style={{
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '12px 18px',
                textAlign: 'center',
                minWidth: '130px',
              }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                  Paid Squads
                </div>
                <div style={{ fontSize: '26px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                  {paidCount}
                </div>
                <div style={{ fontSize: '11px', color: '#10B981', fontWeight: 600 }}>
                  Referred & Confirmed
                </div>
              </div>
            </div>

            {team?.publicTopReferrersEnabled && (
              <div style={{ marginTop: 12, padding: '12px 14px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 9 }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 12.5, color: '#334155', lineHeight: 1.45 }}>
                  <input type="checkbox" checked={team.showInTopReferrers === true} disabled={savingReferralPreference} onChange={(event) => void updatePublicReferralPreference(event.target.checked)} style={{ marginTop: 2, accentColor: '#FF5500' }} />
                  <span>Show our squad name and confirmed referral count in the public Top Referring Squads list. You can opt out at any time.</span>
                </label>
                {referralPreferenceError && <p role="alert" style={{ color: '#B91C1C', fontSize: 12, margin: '7px 0 0' }}>{referralPreferenceError}</p>}
              </div>
            )}

            <div style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              padding: '14px',
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '10px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 280px', minWidth: '200px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
                  Your Code:
                </span>
                <span style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 800,
                  fontSize: '13px',
                  padding: '3px 8px',
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '6px',
                  color: '#0B0F19',
                }}>
                  {squadRefCode}
                </span>
                <span style={{
                  fontSize: '12.5px',
                  color: '#64748B',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontFamily: 'monospace',
                }}>
                  {squadRefLink}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (squadRefLink) {
                      navigator.clipboard.writeText(squadRefLink);
                      setCopiedReferral(true);
                      setTimeout(() => setCopiedReferral(false), 2000);
                    }
                  }}
                  style={{
                    padding: '8px 14px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: copiedReferral ? '#ECFDF5' : '#FFFFFF',
                    color: copiedReferral ? '#059669' : '#0F172A',
                    border: '1px solid #CBD5E1',
                    borderRadius: '8px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {copiedReferral ? '✓ Copied Link' : 'Copy Link'}
                </button>

                <a
                  href={buildWhatsAppShareUrl(squadRefLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: '#25D366',
                    color: '#FFFFFF',
                    fontSize: '12.5px',
                    fontWeight: 800,
                    textDecoration: 'none',
                    padding: '8px 16px',
                    borderRadius: '8px',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 2px 4px rgba(37, 211, 102, 0.2)',
                  }}
                >
                  <span>Share on WhatsApp ↗</span>
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Your Journey Card matching reference image */}
        <SquadJourney team={team} onNavigateTab={handleNavigateTab} />
      </div>
    </SponsorZone>
  );
}
