import React from 'react';
import type { TeamData, AuthUser } from '../types';

interface SquadHubTabProps {
  user: AuthUser | null;
  team: TeamData | null;
  onGoToRegister: () => void;
  // Submission props
  subTitle: string;
  setSubTitle: (val: string) => void;
  subSummary: string;
  setSubSummary: (val: string) => void;
  subGithub: string;
  setSubGithub: (val: string) => void;
  subDemoVideo: string;
  setSubDemoVideo: (val: string) => void;
  subLiveDemo: string;
  setSubLiveDemo: (val: string) => void;
  subTechStack: string;
  setSubTechStack: (val: string) => void;
  submittingProject: boolean;
  onSubmitProject: (e: React.FormEvent) => void;
}

export default function SquadHubTab({
  user,
  team,
  onGoToRegister,
  subTitle,
  setSubTitle,
  subSummary,
  setSubSummary,
  subGithub,
  setSubGithub,
  subDemoVideo,
  setSubDemoVideo,
  subLiveDemo,
  setSubLiveDemo,
  subTechStack,
  setSubTechStack,
  submittingProject,
  onSubmitProject,
}: SquadHubTabProps) {
  if (!team) {
    return (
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
    );
  }

  return (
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
        {(team.captain.isMe || user?.role === 'captain' || team.participants.some(p => p.isCaptain && p.email.toLowerCase() === user?.email?.toLowerCase())) && (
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

        {/* Payment Badge info */}
        {team.payment && (
          <div style={{
            marginTop: '20px',
            padding: '12px 16px',
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            fontSize: '12px',
            fontFamily: "'Fira Code', monospace",
          }}>
            <span>RECEIPT: <strong>{team.payment.receipt}</strong></span>
            <span>AMOUNT: <strong>₹{team.payment.amount}</strong></span>
            <span>GATEWAY: <strong>{team.payment.provider.toUpperCase()}</strong></span>
            <span style={{ color: '#10B981', fontWeight: 700 }}>PAYMENT VERIFIED ✓</span>
          </div>
        )}
      </div>

      {/* Squad Roster */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '15px', fontWeight: 800, marginBottom: '12px' }}>
          Squad Roster ({team.participants?.length || 0} Members)
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#64748B' }}>
                <th style={{ padding: '8px 12px' }}>MEMBER</th>
                <th style={{ padding: '8px 12px' }}>ROLE</th>
                <th style={{ padding: '8px 12px' }}>COLLEGE & DEGREE</th>
                <th style={{ padding: '8px 12px' }}>EMAIL & CONTACT</th>
              </tr>
            </thead>
            <tbody>
              {team.participants?.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0B0F19' }}>
                    {p.name}
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    {p.isCaptain ? (
                      <span style={{ fontSize: '10px', fontWeight: 800, background: '#FFF1EB', color: '#FF5500', padding: '2px 6px', borderRadius: '4px', border: '1px solid #FFD8CC' }}>
                        ★ CAPTAIN
                      </span>
                    ) : (
                      <span style={{ fontSize: '10px', color: '#64748B' }}>BUILDER</span>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', color: '#475569' }}>
                    {p.college} ({p.degree})
                  </td>
                  <td style={{ padding: '10px 12px', fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#64748B' }}>
                    {p.email} • {p.phone}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Project Deliverables Submission Center */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '22px 24px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#FF5500', fontWeight: 700 }}>
              // PHASE 2 DELIVERABLES
            </span>
            <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '16px', fontWeight: 800, margin: '2px 0 0' }}>
              Project Deliverables & Repository
            </h3>
          </div>
          {team.submission && (
            <span style={{
              fontSize: '10px',
              fontWeight: 800,
              background: '#ECFDF5',
              color: '#059669',
              padding: '3px 8px',
              borderRadius: '5px',
              border: '1px solid #6EE7B7',
              fontFamily: "'Fira Code', monospace",
            }}>
              ✓ DELIVERABLES SUBMITTED
            </span>
          )}
        </div>

        <form onSubmit={onSubmitProject} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
              PROJECT TITLE
            </label>
            <input
              type="text"
              required
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder="e.g. AeroTelemetry: Real-time Agricultural Drone Mesh"
              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
              SUMMARY & PROBLEM SOLVED (MIN 10 CHARS)
            </label>
            <textarea
              required
              rows={3}
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              placeholder="Describe what your squad built, how it works, and key innovations..."
              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px', fontFamily: 'inherit' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                GITHUB REPOSITORY URL *
              </label>
              <input
                type="url"
                required
                value={subGithub}
                onChange={(e) => setSubGithub(e.target.value)}
                placeholder="https://github.com/your-username/your-repo"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                DEMO VIDEO URL (YOUTUBE / LOOM / DRIVE)
              </label>
              <input
                type="url"
                value={subDemoVideo}
                onChange={(e) => setSubDemoVideo(e.target.value)}
                placeholder="https://youtu.be/..."
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                LIVE DEPLOYED DEMO URL (OPTIONAL)
              </label>
              <input
                type="url"
                value={subLiveDemo}
                onChange={(e) => setSubLiveDemo(e.target.value)}
                placeholder="https://yourproject.pages.dev"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, fontFamily: "'Fira Code', monospace", marginBottom: '6px' }}>
                TECH STACK TAGS (COMMA SEPARATED)
              </label>
              <input
                type="text"
                value={subTechStack}
                onChange={(e) => setSubTechStack(e.target.value)}
                placeholder="React, Astro, ESP32, Python, PyTorch"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '14px' }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingProject}
            className="btn-builder"
            style={{ alignSelf: 'flex-start', padding: '12px 24px', cursor: submittingProject ? 'not-allowed' : 'pointer' }}
          >
            {submittingProject ? 'Submitting Deliverables...' : (team.submission ? 'Update Project Deliverables' : 'Submit Project for Evaluation')}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </button>
        </form>
      </div>
    </div>
  );
}
