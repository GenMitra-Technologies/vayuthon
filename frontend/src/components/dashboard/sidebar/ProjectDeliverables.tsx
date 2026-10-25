import React from 'react';
import type { TeamData, AuthUser } from '../types';

interface ProjectDeliverablesProps {
  user: AuthUser | null;
  team: TeamData | null;
  isSprintActive: boolean;
  eventStatus?: string;
  onGoToSquadHub: () => void;
  onGoToRegister: () => void;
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

export default function ProjectDeliverables({
  user,
  team,
  isSprintActive,
  eventStatus = 'REGISTRATION_OPEN',
  onGoToSquadHub,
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
}: ProjectDeliverablesProps) {
  // 1. Guard: User has no registered team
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
          📦
        </div>
        <h3 style={{ fontFamily: "'Inter', sans-serif", fontSize: '20px', fontWeight: 800, marginBottom: '8px', color: '#0B0F19' }}>
          No Registered Squad Found
        </h3>
        <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '520px', margin: '0 auto 24px', lineHeight: 1.55 }}>
          Project deliverables must be submitted on behalf of a confirmed squad. You are signed in as <strong>{user?.email}</strong>.
        </p>
        <button
          type="button"
          onClick={onGoToRegister}
          className="btn-builder-orange"
          style={{ padding: '12px 28px', fontSize: '14px', cursor: 'pointer', border: 'none' }}
        >
          + Register Squad Now →
        </button>
      </div>
    );
  }

  // 2. Guard: Sprint is not active (locked mode)
  if (!isSprintActive) {
    return (
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '40px 28px',
        textAlign: 'center',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '14px',
          background: '#F1F5F9',
          border: '1.5px solid #CBD5E1',
          color: '#475569',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 16px',
          fontSize: '24px',
        }}>
          🔒
        </div>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B', fontWeight: 700, marginBottom: '6px' }}>
          PORTAL LOCKED // CURRENT EVENT STATUS: {eventStatus}
        </div>
        <h3 style={{ fontFamily: "'Inter', sans-serif", fontSize: '20px', fontWeight: 800, marginBottom: '8px', color: '#0B0F19' }}>
          Project Deliverables Submission Portal Opens During Sprint
        </h3>
        <p style={{ color: '#64748B', fontSize: '14px', maxWidth: '540px', margin: '0 auto 24px', lineHeight: 1.6 }}>
          The repository and demo submission gateway unlocks as soon as the <strong>24-Hour Non-Stop Sprint</strong> officially begins (Sprint in Progress mode). Use this time to coordinate with your squad mates, configure your toolchains, and study your problem statement.
        </p>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onGoToSquadHub}
            className="btn-builder"
            style={{ padding: '11px 22px', fontSize: '13.5px', cursor: 'pointer' }}
          >
            ← Back to Squad Hub
          </button>
        </div>
      </div>
    );
  }

  // 3. Sprint is in progress: Full submission interface
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Live Sprint Notice */}
      <div style={{
        background: '#FFF1EB',
        border: '1.5px solid #FF5500',
        borderRadius: '14px',
        padding: '16px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        boxShadow: '3px 3px 0 #0B0F19',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{
            fontSize: '18px',
            background: '#FF5500',
            color: '#FFFFFF',
            width: '34px',
            height: '34px',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
          }}>
            ⚡
          </span>
          <div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14.5px', fontWeight: 800, color: '#0B0F19' }}>
              24-Hour Sprint Mode Active for "{team.teamName}"
            </div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              Track: <strong style={{ color: '#FF5500' }}>{team.solutionMedium?.toUpperCase()}</strong> • Problem Statement: <em>{team.problemStatementTitle}</em>
            </div>
          </div>
        </div>

        {team.submission ? (
          <span style={{
            fontSize: '11px',
            fontWeight: 800,
            background: '#ECFDF5',
            color: '#059669',
            padding: '5px 12px',
            borderRadius: '6px',
            border: '1px solid #6EE7B7',
            fontFamily: "'JetBrains Mono', monospace",
          }}>
            ✓ DELIVERABLES ON FILE
          </span>
        ) : (
          <span style={{
            fontSize: '11px',
            fontWeight: 800,
            background: '#FEF3C7',
            color: '#D97706',
            padding: '5px 12px',
            borderRadius: '6px',
            border: '1px solid #FDE68A',
            fontFamily: "'JetBrains Mono', monospace",
          }}>
            ⏳ AWAITING FINAL SUBMISSION
          </span>
        )}
      </div>

      {/* Submission Review Card (If already submitted) */}
      {team.submission && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '14px',
          padding: '20px 22px',
          boxShadow: '3px 3px 0 #0B0F19',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
              Current Submission on Record
            </div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>
              Submitted: {new Date(team.submission.submitted_at).toLocaleString()}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
            <div>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                PROJECT TITLE
              </div>
              <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0B0F19', marginTop: '3px' }}>
                {team.submission.title}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                CODE REPOSITORY
              </div>
              <div style={{ marginTop: '3px' }}>
                <a
                  href={team.submission.github_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: '#FF5500', fontWeight: 700, fontSize: '13px', textDecoration: 'underline', wordBreak: 'break-all' }}
                >
                  {team.submission.github_url} ↗
                </a>
              </div>
            </div>

            {team.submission.demo_video_url && (
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                  DEMO VIDEO
                </div>
                <div style={{ marginTop: '3px' }}>
                  <a
                    href={team.submission.demo_video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#4F46E5', fontWeight: 700, fontSize: '13px', textDecoration: 'underline', wordBreak: 'break-all' }}
                  >
                    {team.submission.demo_video_url} ↗
                  </a>
                </div>
              </div>
            )}

            {team.submission.live_demo_url && (
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                  LIVE DEMO
                </div>
                <div style={{ marginTop: '3px' }}>
                  <a
                    href={team.submission.live_demo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: '#059669', fontWeight: 700, fontSize: '13px', textDecoration: 'underline', wordBreak: 'break-all' }}
                  >
                    {team.submission.live_demo_url} ↗
                  </a>
                </div>
              </div>
            )}
          </div>

          {team.submission.tech_stack && team.submission.tech_stack.length > 0 && (
            <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                STACK:
              </span>
              {team.submission.tech_stack.map((t, idx) => (
                <span
                  key={idx}
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    background: '#F1F5F9',
                    borderRadius: '4px',
                    border: '1px solid #CBD5E1',
                    color: '#334155',
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Deliverables Form Card */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 26px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{ marginBottom: '20px' }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px', color: '#FF5500', fontWeight: 700 }}>
            // PHASE 2 DELIVERABLES ENTRY FORM
          </span>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 6px', color: '#0B0F19' }}>
            {team.submission ? 'Update Project Deliverables & Repository' : 'Submit Project Deliverables & Repository'}
          </h3>
          <p style={{ fontSize: '12.5px', color: '#64748B', margin: 0 }}>
            All fields are saved securely to your squad's profile and made accessible immediately to mentors and evaluation juries.
          </p>
        </div>

        <form onSubmit={onSubmitProject} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
              PROJECT TITLE *
            </label>
            <input
              type="text"
              required
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder="e.g. AeroTelemetry: Real-time Agricultural Drone Mesh"
              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
              SUMMARY & PROBLEM SOLVED (MIN 10 CHARS) *
            </label>
            <textarea
              required
              rows={4}
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              placeholder="Describe what your squad built during the sprint, how the architecture operates, key technical innovations, and real-world impact..."
              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
                GITHUB REPOSITORY URL *
              </label>
              <input
                type="url"
                required
                value={subGithub}
                onChange={(e) => setSubGithub(e.target.value)}
                placeholder="https://github.com/your-username/your-repo"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '10px', color: '#64748B', marginTop: '3px', display: 'block' }}>
                Must be public or grant read access for jury code inspection.
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
                DEMO VIDEO URL (YOUTUBE / LOOM / DRIVE)
              </label>
              <input
                type="url"
                value={subDemoVideo}
                onChange={(e) => setSubDemoVideo(e.target.value)}
                placeholder="https://youtu.be/... or Loom link"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '10px', color: '#64748B', marginTop: '3px', display: 'block' }}>
                2-3 minute walkthrough of working hardware or software.
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
                LIVE DEPLOYED DEMO URL (OPTIONAL)
              </label>
              <input
                type="url"
                value={subLiveDemo}
                onChange={(e) => setSubLiveDemo(e.target.value)}
                placeholder="https://yourproject.pages.dev"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '10px', color: '#64748B', marginTop: '3px', display: 'block' }}>
                Web app URL, Cloudflare Pages link, or hosted API endpoint.
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
                TECH STACK TAGS (COMMA SEPARATED)
              </label>
              <input
                type="text"
                value={subTechStack}
                onChange={(e) => setSubTechStack(e.target.value)}
                placeholder="React, Astro, ESP32, Python, PyTorch, LoRa"
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '10px', color: '#64748B', marginTop: '3px', display: 'block' }}>
                Helps mentors and judges review domain-specific architectures.
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '8px' }}>
            <button
              type="submit"
              disabled={submittingProject}
              className="btn-builder"
              style={{
                padding: '12px 26px',
                fontSize: '13px',
                cursor: submittingProject ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                opacity: submittingProject ? 0.7 : 1,
              }}
            >
              <span>{submittingProject ? 'Submitting Deliverables...' : (team.submission ? 'Update Project Deliverables' : 'Submit Project for Evaluation')}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
