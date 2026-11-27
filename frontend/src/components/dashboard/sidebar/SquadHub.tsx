import TeamJoin from './TeamJoin';
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { TeamData, AuthUser, DashboardTab } from '../types';
import SponsorZone from './SponsorZone';
import { formatEventTime, getSubmissionWindow } from '../submission-window';
import SquadJourney from './SquadJourney';
import ProjectReport from './ProjectReport';

interface SquadHubProps {
  user: AuthUser | null;
  team: TeamData | null;
  onGoToRegister: () => void;
  onGoToTeam?: () => void;
  onGoToPayment?: () => void;
  onGoToDeliverables?: () => void;
  eventStatus: string;
  documentationStart: string | null;
  documentationDeadline: string | null;
  submissionStart: string | null;
  submissionDeadline: string | null;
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
  eventStatus,
  documentationStart,
  documentationDeadline,
  submissionStart,
  submissionDeadline,
  feedbackEnabled = false,
  apiBase,
  token,
  onTeamUpdated,
}: SquadHubProps) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <NextStep title="Start a team" description="Create your team and add your teammates. You can also register on your own." action="Register a team" onAction={onGoToRegister} />
          <TeamJoin apiBase={apiBase} token={token} user={user} onUpdated={onTeamUpdated}
            defaultOpen={typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('action') === 'join'} />
        </div>
      </SponsorZone>
    );
  }

  const isConfirmed = team.status === 'confirmed' || team.status === 'checked_in';
  const displayStatus = isConfirmed ? 'CONFIRMED' : 'PAYMENT PENDING';
  const eventDay = ['DEVELOPMENT', 'EVALUATION', 'FINAL_JURY'].includes(eventStatus);
  const finished = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(eventStatus);
  const open = (start: string | null, end: string | null) => getSubmissionWindow(start, end, now, finished) === 'Open';
  const documentationDue = !(team.submissionProgress?.documentation || team.documentationSubmission)
    && open(documentationStart, documentationDeadline);
  const finalLinksDue = !(team.submissionProgress?.finalLinks || team.submission)
    && open(submissionStart, submissionDeadline);
  const nextStep: { title: string; description: string; action: string; tab: DashboardTab; deadline?: string | null } = !isConfirmed
    ? { title: 'Confirm your team registration', description: 'Payment confirmation unlocks the event pass and participant tools.', action: 'Open payment status', tab: 'payment' }
    : documentationDue
      ? { title: 'Submit your documentation link', description: 'Any signed-in teammate can submit it for the team.', action: 'Open project submission', tab: 'deliverables', deadline: documentationDeadline }
      : finalLinksDue
        ? { title: 'Submit your final project links', description: 'Check what the jury needs for your project type.', action: 'Open project submission', tab: 'deliverables', deadline: submissionDeadline }
        : finished
          ? { title: 'Find your event credentials', description: 'Check which certificates and badges are available for you.', action: 'Open certificates and badges', tab: 'credentials' }
          : !eventDay && team.captain.isMe && Boolean(team.pendingConfirmations)
            ? { title: 'Share teammate confirmation links', description: 'Some teammates still need to confirm their participation.', action: 'Open team details', tab: 'team' }
            : { title: 'Find your event pass', description: 'Check pass availability and open your QR code when it is issued.', action: 'Open entry pass', tab: 'checkinPass' };

  const trackLabel = 'Open Innovation';

  return (
    <SponsorZone apiBase={apiBase}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <NextStep {...nextStep} onAction={() => handleNavigateTab(nextStep.tab)} />
        {token && ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(eventStatus) && <ProjectReport key={team.id} apiBase={apiBase} token={token} />}
        {eventDay && isConfirmed && (
          <section className="dash-card squad-shortcuts" aria-label="Event day shortcuts">
            <div className="squad-shortcut-actions">
              {nextStep.tab !== 'checkinPass' && <button type="button" className="btn-builder-white" onClick={() => handleNavigateTab('checkinPass')}>Entry pass</button>}
              <a className="btn-builder-white" href="/schedule/">Event schedule</a>
              <button type="button" className="btn-builder-white" onClick={() => handleNavigateTab('network')}>Wi-Fi</button>
              <button type="button" className="btn-builder-white" onClick={() => handleNavigateTab('mentorTickets')}>Ask a mentor</button>
              <button type="button" className="btn-builder-white" onClick={() => handleNavigateTab('complaints')}>Get help or report a concern</button>
            </div>
          </section>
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
            <div className="squad-status-info" style={{ flex: '1 1 260px', minWidth: 0 }}>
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

        {/* Your Journey Card matching reference image */}
        <SquadJourney team={team} onNavigateTab={handleNavigateTab} />
      </div>
    </SponsorZone>
  );
}

function NextStep({ title, description, action, deadline, onAction }: {
  title: string;
  description: string;
  action: string;
  deadline?: string | null;
  onAction: () => void;
}) {
  return (
    <section className="dash-card squad-next-step" aria-labelledby="team-next-step">
      <div>
        <p className="dash-eyebrow">Next step</p>
        <h2 id="team-next-step" className="dash-panel-title">{title}</h2>
        <p className="dash-subtitle">{description}</p>
        {deadline && <p className="dash-subtitle">Due <time dateTime={deadline}>{formatEventTime(deadline)}</time></p>}
      </div>
      <button className="btn-builder-orange" type="button" onClick={onAction}>{action}</button>
    </section>
  );
}
