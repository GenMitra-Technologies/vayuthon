import { useState } from 'react';
import type { TeamData } from '../types';
import { buildWhatsAppShareUrl, buildReferralLink } from '../../../../../shared/referrals';
import { siteUrl } from '../../../data/site';

interface SquadReferralsWorkspaceProps {
  team: TeamData | null;
  apiBase: string;
  token?: string | null;
  onTeamUpdated?: () => void;
  onGoToRegister?: () => void;
  onGoToPayment?: () => void;
}

function HowReferralsCountCard() {
  return (
    <section className="dash-card" style={{ background: '#F8FAFC' }}>
      <p className="dash-eyebrow" style={{ margin: 0 }}>// HOW REFERRALS COUNT</p>
      <h3
        style={{
          margin: '4px 0 8px',
          fontSize: '16px',
          fontWeight: 800,
          color: '#0B0F19',
          fontFamily: "'Space Grotesk', sans-serif",
        }}
      >
        Tracking Confirmed Squad Invitations & Rewards
      </h3>
      <ul
        style={{
          margin: 0,
          paddingLeft: '18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          fontSize: '13px',
          color: '#475569',
          lineHeight: 1.5,
        }}
      >
        <li>Share your code or referral link with fellow teams before they start registration.</li>
        <li>Attribution is recorded for 30 days when a new squad registers through your link or enters your code.</li>
        <li>Only referred squads with completed, confirmed payments count toward your verified referral tally.</li>
        <li>Squads can access this page before paying, but cannot claim any rewards until their own squad is registered and paid.</li>
      </ul>
    </section>
  );
}

export default function SquadReferralsWorkspace({
  team,
  apiBase,
  token,
  onTeamUpdated,
  onGoToRegister,
  onGoToPayment,
}: SquadReferralsWorkspaceProps) {
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [savingReferralPreference, setSavingReferralPreference] = useState(false);
  const [referralPreferenceError, setReferralPreferenceError] = useState('');

  if (!team) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div
          role="status"
          style={{
            background: '#FFF7ED',
            border: '1.5px solid #F97316',
            borderRadius: '14px',
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
          }}
        >
          <div style={{ maxWidth: '640px' }}>
            <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#9A3412', marginBottom: '4px' }}>
              Squad Registration & Payment Required to Claim Rewards
            </div>
            <p style={{ margin: 0, fontSize: '12.5px', color: '#7C2D12', lineHeight: 1.5 }}>
              You can access the Refer a Squad page anytime, but squads cannot generate an active squad referral code or claim any referral rewards until their team is registered and paid.
            </p>
          </div>
          {onGoToRegister && (
            <button
              type="button"
              onClick={onGoToRegister}
              className="btn-builder-orange"
              style={{ padding: '10px 18px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', border: 'none', whiteSpace: 'nowrap' }}
            >
              + Register Squad Now →
            </button>
          )}
        </div>

        <section className="dash-card">
          <p className="dash-eyebrow" style={{ margin: 0, color: '#FF5500' }}>// SQUAD REFERRAL & INVITATIONS</p>
          <h2 className="dash-panel-title" style={{ margin: '2px 0 6px' }}>Invite Other Squads to VAYUTHON 2026</h2>
          <p className="dash-subtitle" style={{ margin: '0 0 16px' }}>
            Once you register a squad, your unique invite code and shareable link appear here immediately. Complete your squad payment to unlock referral rewards and Top Referrer recognition.
          </p>
        </section>

        <HowReferralsCountCard />
      </div>
    );
  }

  const squadRefCode = team.referralCode || '';
  const squadRefLink = team.referralLink || (squadRefCode ? buildReferralLink(squadRefCode, siteUrl) : '');
  const paidCount = team.paidReferralCount ?? 0;
  const isRewardEligible = Boolean(
    team.rewardEligible ?? (team.status === 'confirmed' || team.status === 'checked_in' || team.payment?.status === 'success')
  );

  const updatePublicReferralPreference = async (showInTopReferrers: boolean) => {
    if (!isRewardEligible && showInTopReferrers) {
      setReferralPreferenceError('Complete your squad registration and payment before claiming rewards or joining the Top Referring Squads list.');
      return;
    }
    setSavingReferralPreference(true);
    setReferralPreferenceError('');
    try {
      const response = await fetch(`${apiBase}/api/squad/referral-preference`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ showInTopReferrers }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not update this preference.');
      }
      onTeamUpdated?.();
    } catch (err: any) {
      setReferralPreferenceError(err.message || 'Could not update this preference.');
    } finally {
      setSavingReferralPreference(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {!isRewardEligible && (
        <div
          role="status"
          style={{
            background: '#FFF7ED',
            border: '1.5px solid #F97316',
            borderRadius: '14px',
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
          }}
        >
          <div style={{ maxWidth: '640px' }}>
            <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#9A3412', marginBottom: '4px' }}>
              Payment Required to Claim Rewards
            </div>
            <p style={{ margin: 0, fontSize: '12.5px', color: '#7C2D12', lineHeight: 1.5 }}>
              You can access this page and share your squad referral link right now, but your squad cannot claim any referral rewards or Top Referrer recognition until your team payment is confirmed.
            </p>
          </div>
          {onGoToPayment && (
            <button
              type="button"
              onClick={onGoToPayment}
              className="btn-builder-orange"
              style={{ padding: '10px 18px', fontSize: '13px', fontWeight: 800, cursor: 'pointer', border: 'none', whiteSpace: 'nowrap' }}
            >
              Complete Squad Payment →
            </button>
          )}
        </div>
      )}

      <section className="dash-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '16px',
            marginBottom: '18px',
          }}
        >
          <div>
            <p className="dash-eyebrow" style={{ margin: 0, color: '#FF5500' }}>
              // SQUAD REFERRAL & INVITATIONS
            </p>
            <h2 className="dash-panel-title" style={{ margin: '2px 0 6px' }}>
              Invite Other Squads to VAYUTHON 2026
            </h2>
            <p className="dash-subtitle" style={{ margin: 0, maxWidth: '640px' }}>
              Share your squad's invite link with fellow students and builders. Registration is ₹999 per squad with lunch and dinner included for all members.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {!isRewardEligible ? (
              <span
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  background: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#991B1B',
                  fontWeight: 800,
                  fontSize: 12,
                }}
              >
                Rewards Locked · Pay to Claim
              </span>
            ) : (
              team.topReferrer && (
                <span
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: '#FEF3C7',
                    border: '1px solid #FCD34D',
                    color: '#92400E',
                    fontWeight: 800,
                    fontSize: 12,
                  }}
                >
                  Top Referrer · {team.topReferrerThreshold}+
                </span>
              )
            )}

            {/* Paid Squads Referred Counter */}
            <div
              style={{
                background: '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '12px',
                padding: '12px 18px',
                textAlign: 'center',
                minWidth: '140px',
                boxShadow: '2px 2px 0 #0B0F19',
              }}
            >
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#64748B',
                  textTransform: 'uppercase',
                  fontFamily: "'JetBrains Mono', monospace",
                }}
              >
                Paid Squads
              </div>
              <div
                style={{
                  fontSize: '26px',
                  fontWeight: 800,
                  color: '#0B0F19',
                  fontFamily: "'Space Grotesk', sans-serif",
                }}
              >
                {paidCount}
              </div>
              <div style={{ fontSize: '11px', color: '#10B981', fontWeight: 700 }}>
                Referred & Confirmed
              </div>
            </div>
          </div>
        </div>

        {squadRefCode ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                padding: '16px',
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '10px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flex: '1 1 280px',
                  minWidth: '200px',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
                  Your Code:
                </span>
                <code
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontWeight: 800,
                    fontSize: '13px',
                    padding: '4px 10px',
                    background: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                    color: '#0B0F19',
                  }}
                >
                  {squadRefCode}
                </code>
                <span
                  style={{
                    fontSize: '12.5px',
                    color: '#475569',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontFamily: "'JetBrains Mono', monospace",
                    maxWidth: '100%',
                  }}
                >
                  {squadRefLink}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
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
                    minHeight: '40px',
                    padding: '8px 16px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: copiedReferral ? '#ECFDF5' : '#FFFFFF',
                    color: copiedReferral ? '#059669' : '#0B0F19',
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
                    minHeight: '40px',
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

            {team.publicTopReferrersEnabled && (
              <div
                style={{
                  marginTop: '14px',
                  padding: '12px 14px',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '9px',
                  opacity: isRewardEligible ? 1 : 0.85,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '9px',
                    fontSize: '12.5px',
                    color: '#334155',
                    lineHeight: 1.45,
                    cursor: isRewardEligible ? 'pointer' : 'not-allowed',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isRewardEligible && team.showInTopReferrers === true}
                    disabled={!isRewardEligible || savingReferralPreference}
                    onChange={(event) => void updatePublicReferralPreference(event.target.checked)}
                    style={{ marginTop: 2, accentColor: '#FF5500' }}
                  />
                  <span>
                    {isRewardEligible
                      ? 'Show our squad name and confirmed referral count in the public Top Referring Squads list. You can opt out at any time.'
                      : 'Top Referring Squads listing and referral rewards unlock once your squad completes registration and payment.'}
                  </span>
                </label>
                {referralPreferenceError && (
                  <p role="alert" style={{ color: '#B91C1C', fontSize: '12px', margin: '7px 0 0' }}>
                    {referralPreferenceError}
                  </p>
                )}
              </div>
            )}
          </>
        ) : (
          <div
            style={{
              padding: '16px',
              background: '#F8FAFC',
              border: '1px dashed #CBD5E1',
              borderRadius: '10px',
              color: '#475569',
              fontSize: '13px',
            }}
          >
            Your squad's unique referral code is loading or will appear shortly. Try refreshing if you just registered.
          </div>
        )}
      </section>

      <HowReferralsCountCard />
    </div>
  );
}

