import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { TeamData, AuthUser } from '../types';
import SponsorZone from './SponsorZone';

interface SquadHubProps {
  user: AuthUser | null;
  team: TeamData | null;
  onGoToRegister: () => void;
  feedbackEnabled?: boolean;
  apiBase: string;
}

export default function SquadHub({
  user,
  team,
  onGoToRegister,
  feedbackEnabled = false,
  apiBase,
}: SquadHubProps) {
  const [feedbackQr, setFeedbackQr] = useState('');
  const feedbackUrl = team?.feedbackToken && typeof window !== 'undefined' ? `${window.location.origin}/feedback?team=${team.feedbackToken}` : '';
  useEffect(() => { if (feedbackEnabled && feedbackUrl) QRCode.toDataURL(feedbackUrl, { width: 180, margin: 1 }).then(setFeedbackQr).catch(() => setFeedbackQr('')); else setFeedbackQr(''); }, [feedbackEnabled, feedbackUrl]);
  if (!team) {
    return (
      <SponsorZone apiBase={apiBase}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '44px 28px',
        textAlign: 'center',
        boxShadow: '4px 4px 0 #0B0F19',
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

  return (
    <SponsorZone apiBase={apiBase}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Squad Status Overview */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '28px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <span style={{
              fontFamily: "'Fira Code', monospace",
              fontSize: '10px',
              color: '#64748B',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
            }}>
              // REGISTERED SQUAD
            </span>
            <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, margin: '2px 0 6px', color: '#0B0F19' }}>
              {team.teamName}
            </h1>
            {team.publicId && <p style={{ margin: '0 0 6px', fontFamily: "'Fira Code', monospace", fontWeight: 700, fontSize: '11px', color: '#4F46E5' }}>{team.publicId}</p>}
            <p style={{ margin: 0, fontSize: '12.5px', color: '#334155', maxWidth: '650px' }}>
              <strong>Challenge:</strong> {team.problemStatementTitle}
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
            <span style={{
              fontFamily: "'Fira Code', monospace",
              fontWeight: 800,
              fontSize: '10.5px',
              padding: '3px 10px',
              borderRadius: '6px',
              background: team.status === 'confirmed' ? '#DCFCE7' : '#FEF3C7',
              color: team.status === 'confirmed' ? '#15803D' : '#B45309',
              border: `1px solid ${team.status === 'confirmed' ? '#86EFAC' : '#FDE68A'}`,
            }}>
              STATUS: {team.status.toUpperCase()}
            </span>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '5px',
              background: '#F1F5F9',
              color: '#475569',
              border: '1px solid #CBD5E1',
            }}>
              MEDIUM: {team.solutionMedium.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Captain Command Center Callout */}
        {(team.captain.isMe || user?.role === 'captain' || team.participants?.some(p => p.isCaptain && p.email.toLowerCase() === user?.email?.toLowerCase())) && (
          <div style={{
            background: '#FFF1EB',
            border: '1.5px solid #FF5500',
            borderRadius: '12px',
            padding: '12px 18px',
            marginTop: '16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '20px' }}>👑</span>
              <div>
                <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '13.5px', fontWeight: 800, color: '#FF5500' }}>
                  SQUAD LEADER COMMAND PRIVILEGES ACTIVE
                </div>
                <div style={{ fontSize: '12px', color: '#9A3412', marginTop: '2px' }}>
                  As Team Captain, you have exclusive authorization to submit project code repositories, demo links, and manage your squad roster.
                </div>
              </div>
            </div>
            <span style={{
              fontFamily: "'Fira Code', monospace",
              fontSize: '11px',
              fontWeight: 800,
              background: '#FF5500',
              color: '#FFFFFF',
              padding: '4px 10px',
              borderRadius: '6px',
            }}>
              CAPTAIN ACCESS
            </span>
          </div>
        )}

        {feedbackEnabled && feedbackQr && <div style={{ marginTop: '18px', paddingTop: '16px', borderTop: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}><img src={feedbackQr} width="110" height="110" alt="Project feedback QR code" style={{ padding: 5, background: '#fff', border: '1px solid #CBD5E1', borderRadius: 8 }}/><div><strong style={{ fontSize: 13 }}>Project feedback QR</strong><p style={{ margin: '4px 0 0', fontSize: 12, color: '#64748B' }}>Display this at your project desk. Visitors can view your project and leave feedback while collection is enabled.</p></div></div>}

      </div>
    </div>
    </SponsorZone>
  );
}
