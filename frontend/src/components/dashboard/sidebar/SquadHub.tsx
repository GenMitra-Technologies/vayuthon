import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { TeamData, AuthUser, DashboardTab } from '../types';
import SponsorZone from './SponsorZone';
import SquadJourney from './SquadJourney';

interface SquadHubProps {
  user: AuthUser | null;
  team: TeamData | null;
  onGoToRegister: () => void;
  onGoToTeam?: () => void;
  onGoToPayment?: () => void;
  onGoToDeliverables?: () => void;
  feedbackEnabled?: boolean;
  apiBase: string;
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
}: SquadHubProps) {
  const [feedbackQr, setFeedbackQr] = useState('');
  const feedbackUrl = team?.feedbackToken && typeof window !== 'undefined' ? `${window.location.origin}/feedback?team=${team.feedbackToken}` : '';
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

  if (!team) {
    return (
      <SponsorZone apiBase={apiBase}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '44px 28px',
            textAlign: 'center',
            boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px -1px rgba(0, 0, 0, 0.04)',
          }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '14px',
              background: '#FFF1EB',
              border: '1.5px solid #FFD9CC',
              color: '#FF5500',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              fontSize: '24px',
            }}>
              ⚡
            </div>
            <h3 style={{ fontFamily: "'Plus Jakarta Sans', sans-serif", fontSize: '20px', fontWeight: 800, marginBottom: '8px', color: '#0B0F19', letterSpacing: '-0.02em' }}>
              No Squad Registered Under This Account
            </h3>
            <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '540px', margin: '0 auto 24px', lineHeight: 1.55 }}>
              You are currently logged in with <strong>{user?.email}</strong>. Launch your squad registration in under 2 minutes.
            </p>
            <div style={{ display: 'flex', gap: '14px', justifyContent: 'center', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={onGoToRegister}
                className="btn-builder-orange"
                style={{ padding: '12px 28px', fontSize: '14px', cursor: 'pointer', border: 'none' }}
              >
                + Register Squad Now →
              </button>
            </div>
          </div>
        </div>
      </SponsorZone>
    );
  }

  const isConfirmed = team.status === 'confirmed';
  const displayStatus = isConfirmed ? 'CONFIRMED' : team.status.toUpperCase();
  const trackLabel = 'Open Innovation';

  return (
    <SponsorZone apiBase={apiBase}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* Squad Status Overview Card */}
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '16px',
          padding: '24px 28px',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.04), 0 1px 2px -1px rgba(0, 0, 0, 0.04)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
            <div style={{ flex: 1, minWidth: '260px' }}>
              <span style={{
                fontFamily: "'Fira Code', monospace",
                fontSize: '10.5px',
                color: '#64748B',
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                display: 'block',
                marginBottom: '4px',
              }}>
                // REGISTERED SQUAD
              </span>
              <h1 style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif", fontSize: '24px', fontWeight: 800, margin: '0 0 6px', color: '#0B0F19', letterSpacing: '-0.02em', textTransform: 'uppercase' }}>
                {team.teamName}
              </h1>
              {team.publicId && (
                <p style={{ margin: '0 0 10px', fontFamily: "'Fira Code', monospace", fontWeight: 700, fontSize: '12px', color: '#4F46E5' }}>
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

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
              <span style={{
                fontFamily: "'Fira Code', monospace",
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
                fontFamily: "'Fira Code', monospace",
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
                  fontFamily: "'Plus Jakarta Sans', sans-serif",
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

          {/* Post-Event Constructive Judge Feedback Gate */}
          <PostEventFeedbackSection apiBase={apiBase} teamId={team.id} />
        </div>

        {/* Your Journey Card matching reference image */}
        <SquadJourney team={team} onNavigateTab={handleNavigateTab} />
      </div>
    </SponsorZone>
  );
}

function PostEventFeedbackSection({ apiBase, teamId }: { apiBase: string; teamId: string }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
    if (!token) {
      setLoading(false);
      return;
    }
    fetch(`${apiBase}/api/squad/feedback`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((json) => {
        setData(json);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [apiBase, teamId]);

  if (loading) return null;

  if (!data?.success && data?.gateClosed) {
    return (
      <div style={{ marginTop: '18px', padding: '14px 16px', background: '#F8FAFC', border: '1px dashed #CBD5E1', borderRadius: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '15px' }}>🔒</span>
          <strong style={{ fontSize: '13px', color: '#334155' }}>Constructive Judge Feedback</strong>
          <span style={{ fontSize: '11px', background: '#E2E8F0', color: '#475569', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
            Post-Event Release Gate Active
          </span>
        </div>
        <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#64748B', lineHeight: 1.45 }}>
          {data.message || 'Judge feedback is released to squads once official podium results have been published.'}
        </p>
      </div>
    );
  }

  if (data?.success && data?.feedback?.length > 0) {
    return (
      <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '16px' }}>📋</span>
            <h4 style={{ margin: 0, fontFamily: "'Syne', sans-serif", fontSize: '15px', fontWeight: 800 }}>
              Official Judge Evaluation Feedback
            </h4>
          </div>
          <span style={{ fontSize: '11px', background: '#DCFCE7', color: '#166534', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
            {data.feedback.length} Independent Evaluations
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {data.feedback.map((f: any, idx: number) => (
            <div
              key={idx}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '14px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '13px', color: '#4F46E5', marginBottom: '8px' }}>
                {f.judgeLabel}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '12px' }}>
                <div style={{ background: '#F0FDF4', padding: '10px', borderRadius: '6px', border: '1px solid #BBF7D0' }}>
                  <strong style={{ color: '#166534', display: 'block', marginBottom: '4px' }}>✨ Strengths</strong>
                  <span style={{ color: '#14532D' }}>{f.strengths}</span>
                </div>
                <div style={{ background: '#FEFCE8', padding: '10px', borderRadius: '6px', border: '1px solid #FEF08A' }}>
                  <strong style={{ color: '#854D0E', display: 'block', marginBottom: '4px' }}>🔧 Areas for Improvement</strong>
                  <span style={{ color: '#713F12' }}>{f.areasForImprovement}</span>
                </div>
                <div style={{ background: '#EFF6FF', padding: '10px', borderRadius: '6px', border: '1px solid #BFDBFE' }}>
                  <strong style={{ color: '#1E40AF', display: 'block', marginBottom: '4px' }}>🚀 Recommended Next Steps</strong>
                  <span style={{ color: '#1E3A8A' }}>{f.recommendedNextSteps}</span>
                </div>
              </div>
              {f.publicFeedback && (
                <p style={{ margin: '8px 0 0', fontSize: '12px', color: '#475569', fontStyle: 'italic' }}>
                  "{f.publicFeedback}"
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
}

