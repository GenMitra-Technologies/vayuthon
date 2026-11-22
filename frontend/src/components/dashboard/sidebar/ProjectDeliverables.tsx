import { getSubmissionPath, getSubmissionRequirements, submissionFields, submissionPathFields, type SubmissionArtifacts, type SubmissionField } from '../../../../../shared/submission-paths';
import React, { useEffect, useState } from 'react';
import type { TeamData, AuthUser } from '../types';

const pathExamples = {
  software: {
    label: 'Software',
    title: 'Campus Shuttle Tracker',
    summary: 'A web app that shows live shuttle locations and predicts arrival times.',
    stack: 'React, Node.js, PostgreSQL',
    evidence: 'https://example.com/architecture-and-tests',
    video: 'https://example.com/app-walkthrough',
  },
  hardware: {
    label: 'Hardware',
    title: 'Low-Cost Water Quality Monitor',
    summary: 'A battery-powered prototype that measures water quality and displays readings on-device.',
    stack: 'ESP32, turbidity sensor, KiCad',
    evidence: 'https://example.com/prototype-cad-and-bom',
    video: 'https://example.com/prototype-walkthrough',
  },
  hybrid: {
    label: 'Hybrid (Software + Hardware)',
    title: 'Smart Irrigation Controller',
    summary: 'Soil sensors report to a dashboard that adjusts irrigation and shows water usage.',
    stack: 'ESP32, MQTT, Python, React',
    evidence: 'https://example.com/wiring-and-integration-tests',
    video: 'https://example.com/hardware-software-demo',
  },
  deeptech_other: {
    label: 'Other',
    title: 'Battery Thermal Simulation',
    summary: 'A simulation comparing two cooling designs under the same battery load.',
    stack: 'Python, NumPy, OpenFOAM',
    evidence: 'https://example.com/simulation-notebook',
    video: 'https://example.com/experiment-walkthrough',
  },
};

interface ProjectDeliverablesProps {
  user: AuthUser | null;
  team: TeamData | null;
  isSprintActive: boolean;
  eventStatus?: string;
  submissionStartAt?: string | null;
  submissionDeadline?: string | null;
  documentationSubmissionStartAt?: string | null;
  documentationSubmissionDeadline?: string | null;
  documentationUrl: string;
  setDocumentationUrl: (value: string) => void;
  submittingDocumentation: boolean;
  onSubmitDocumentation: (e: React.FormEvent) => void;
  onGoToSquadHub: () => void;
  onGoToRegister: () => void;
  subTitle: string;
  setSubTitle: (val: string) => void;
  subSummary: string;
  setSubSummary: (val: string) => void;
  submissionArtifacts: SubmissionArtifacts;
  onArtifactChange: (field: SubmissionField, value: string) => void;
  subTechStack: string;
  setSubTechStack: (val: string) => void;
  submittingProject: boolean;
  projectSubmissionNotice: { type: 'success' | 'error'; text: string } | null;
  onSubmitProject: (e: React.FormEvent) => void;
}

export default function ProjectDeliverables({
  user,
  team,
  isSprintActive,
  eventStatus = 'REGISTRATION_OPEN',
  submissionStartAt = null,
  submissionDeadline = null,
  documentationSubmissionStartAt = null,
  documentationSubmissionDeadline = null,
  documentationUrl,
  setDocumentationUrl,
  submittingDocumentation,
  onSubmitDocumentation,
  onGoToSquadHub,
  onGoToRegister,
  subTitle,
  setSubTitle,
  subSummary,
  setSubSummary,
  submissionArtifacts,
  onArtifactChange,
  subTechStack,
  setSubTechStack,
  submittingProject,
  projectSubmissionNotice,
  onSubmitProject,
}: ProjectDeliverablesProps) {
  const path = getSubmissionPath(team?.solutionMedium);
  const requirements = getSubmissionRequirements(path);
  const examples = pathExamples[path];
  const artifactPlaceholders: Record<SubmissionField, string> = {
    githubUrl: 'https://github.com/your-squad/your-project',
    sourceArchiveUrl: 'https://example.com/project-source.zip',
    liveDemoUrl: 'https://your-project.example.com',
    demoVideoUrl: examples.video,
    evidenceUrl: examples.evidence,
    resultsSummary: 'Example: Over three trials, the new design lowered peak temperature by 4 °C.',
  };
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const startMs = submissionStartAt ? new Date(submissionStartAt).getTime() : null;
  const deadlineMs = submissionDeadline ? new Date(submissionDeadline).getTime() : null;
  const windowNotOpen = startMs !== null && Number.isFinite(startMs) && now < startMs;
  const deadlinePassed = deadlineMs !== null && Number.isFinite(deadlineMs) && now >= deadlineMs;
  const windowClosed = windowNotOpen || deadlinePassed;
  const countdownTarget = windowNotOpen ? startMs : deadlineMs;
  const remainingMs = countdownTarget !== null && Number.isFinite(countdownTarget) ? Math.max(0, countdownTarget - now) : null;
  const countdown = remainingMs === null ? '' : [
    Math.floor(remainingMs / 3_600_000),
    Math.floor((remainingMs % 3_600_000) / 60_000),
    Math.floor((remainingMs % 60_000) / 1000),
  ].map(value => String(value).padStart(2, '0')).join(':');
  const docStartMs = documentationSubmissionStartAt ? new Date(documentationSubmissionStartAt).getTime() : null;
  const docDeadlineMs = documentationSubmissionDeadline ? new Date(documentationSubmissionDeadline).getTime() : null;
  const docWindowOpen = docStartMs !== null && docDeadlineMs !== null
    && now >= docStartMs && now < docDeadlineMs;
  const docRemainingMs = docWindowOpen ? docDeadlineMs - now : 0;
  const docRemaining = [
    Math.floor(docRemainingMs / 3_600_000),
    Math.floor((docRemainingMs % 3_600_000) / 60_000),
    Math.floor((docRemainingMs % 60_000) / 1000),
  ].map(value => String(value).padStart(2, '0')).join(':');
  const documentationCard = docWindowOpen ? (
    <section className="dash-card" style={{ borderLeft: '4px solid #4F46E5' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div><p className="dash-eyebrow">// PHASE 1 · PROJECT DOCUMENTATION</p><h2 className="dash-panel-title" style={{ fontSize: 18, marginBottom: 5 }}>Submit your documentation URL</h2><p className="dash-subtitle">Share a link to your project documentation. This is separate from the repository, demo, and other links in Phase 2.</p></div>
        {team?.documentationSubmission && <span style={{ padding: '5px 9px', borderRadius: 999, background: '#ECFDF5', color: '#047857', fontSize: 10, fontWeight: 800 }}>SUBMITTED</span>}
      </div>
      <div role="timer" style={{ margin: '12px 0', padding: '9px 11px', borderRadius: 8, background: '#F8FAFC', color: '#475569', fontSize: 12 }}>
        <strong>Documentation submissions are open.</strong> Closes {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(docDeadlineMs)} IST <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 800 }}>{docRemaining} remaining</span>.
      </div>
      {team?.documentationSubmission?.documentation_url && <p style={{ margin: '0 0 10px', fontSize: 12, color: '#475569' }}>Current link: <a href={team.documentationSubmission.documentation_url} target="_blank" rel="noopener noreferrer" style={{ color: '#4F46E5', fontWeight: 700, overflowWrap: 'anywhere' }}>{team.documentationSubmission.documentation_url} ↗</a><span style={{ marginLeft: 10, color: '#64748B' }}>Updated {new Date(team.documentationSubmission.updated_at || team.documentationSubmission.submitted_at).toLocaleString()}</span></p>}
      <form onSubmit={onSubmitDocumentation}>
        <label className="form-label" htmlFor="project-documentation-url">Documentation URL</label>
        <div className="documentation-form-row">
          <div className="documentation-form-field">
            <input
              id="project-documentation-url"
              className="form-input"
              type="url"
              required
              maxLength={2000}
              value={documentationUrl}
              onChange={(event) => setDocumentationUrl(event.target.value)}
              placeholder="https://docs.example.com/your-project"
            />
          </div>
          <button type="submit" className="btn-builder" disabled={submittingDocumentation} style={{ minHeight: 42, padding: '8px 14px' }}>
            {submittingDocumentation ? 'Submitting…' : team?.documentationSubmission ? 'Update documentation link' : 'Submit documentation URL'}
          </button>
        </div>
      </form>
    </section>
  ) : null;
  // 1. Guard: User has no registered team
  if (!team) {
    return (
      <section className="dash-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <p className="dash-eyebrow" style={{ textAlign: 'center' }}>// SQUAD REQUIRED</p>
        <h2 className="dash-panel-title" style={{ textAlign: 'center', marginBottom: '8px' }}>
          No Squad Registered
        </h2>
        <p className="dash-subtitle" style={{ textAlign: 'center', maxWidth: '420px', margin: '0 auto 20px' }}>
          Register or join a squad to submit project deliverables.
        </p>
        <div>
          <button
            type="button"
            onClick={onGoToRegister}
            className="btn-builder-orange"
            style={{ padding: '8px 20px', fontSize: '12px', cursor: 'pointer', border: 'none' }}
          >
            + Register Squad
          </button>
        </div>
      </section>
    );
  }

  if (documentationCard) return documentationCard;

  if (!isSprintActive) {
    return (
      <section className="dash-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
        <div style={{
          width: '52px',
          height: '52px',
          borderRadius: '12px',
          background: '#F1F5F9',
          border: '1px solid #CBD5E1',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 16px',
          fontSize: '22px',
        }}>
          🔒
        </div>
        <p className="dash-eyebrow" style={{ textAlign: 'center' }}>// SUBMISSIONS LOCKED</p>
        <h2 className="dash-panel-title" style={{ textAlign: 'center', marginBottom: '8px' }}>
          Submissions Open During Sprint
        </h2>
        <p className="dash-subtitle" style={{ textAlign: 'center', maxWidth: '420px', margin: '0 auto 20px' }}>
          The project submission portal will unlock once the sprint officially begins.
        </p>
        <div>
          <button
            type="button"
            onClick={onGoToSquadHub}
            className="btn-builder-white"
            style={{ padding: '8px 18px', fontSize: '12px', cursor: 'pointer' }}
          >
            ← Back to Overview
          </button>
        </div>
      </section>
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

      <div role={windowClosed ? 'alert' : 'status'} style={{ padding: '11px 14px', borderRadius: 9, border: `1px solid ${windowClosed ? '#FECACA' : '#CBD5E1'}`, background: windowClosed ? '#FEF2F2' : '#F8FAFC', color: windowClosed ? '#991B1B' : '#475569', fontSize: 12 }}>
        {windowNotOpen ? <><strong>Submissions are not open yet.</strong> Opens {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(submissionStartAt!))} IST <span style={{ marginLeft: 8, fontFamily: "'JetBrains Mono', monospace", fontWeight: 800 }}>{countdown} remaining</span>.</> : deadlinePassed ? <><strong>Submissions are closed.</strong> The deadline has passed; submitted work remains available below.</> : submissionDeadline ? <><strong>Submission window closes:</strong> {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(submissionDeadline))} IST <span style={{ marginLeft: 8, fontFamily: "'JetBrains Mono', monospace", fontWeight: 800 }}>{countdown} remaining</span></> : submissionStartAt ? <><strong>Submissions are open.</strong> The submission window has started; submissions close when event results are published.</> : <><strong>No separate submission window set.</strong> Submissions close when event results are published.</>}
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

            {team.submission.github_url && (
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
            )}

            {team.submission.source_archive_url && <a href={team.submission.source_archive_url} target="_blank" rel="noopener noreferrer">Source archive</a>}
            {team.submission.evidence_url && <a href={team.submission.evidence_url} target="_blank" rel="noopener noreferrer">Project evidence</a>}
            {team.submission.results_summary && <p style={{ whiteSpace: 'pre-wrap' }}><strong>Results summary</strong><br />{team.submission.results_summary}</p>}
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
            {team.submission ? 'Update Project Deliverables' : 'Submit Project Deliverables'}
          </h3>
          <p style={{ fontSize: '12.5px', color: '#64748B', margin: 0 }}>
            Submission path selected at registration: <strong>{examples.label}</strong>. Share links your mentors and judges can open.
          </p>
        </div>

        <form onSubmit={onSubmitProject}>
          <fieldset disabled={windowClosed || submittingProject} style={{ minWidth: 0, margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label htmlFor="project-title" style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
              PROJECT TITLE *
            </label>
            <input id="project-title"
              type="text"
              required
              minLength={3}
              maxLength={150}
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder={`e.g. ${examples.title}`}
              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label htmlFor="project-summary" style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
              SUMMARY & PROBLEM SOLVED (MIN 10 CHARS) *
            </label>
            <textarea id="project-summary"
              required
              minLength={10}
              maxLength={1000}
              rows={4}
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              placeholder={`e.g. ${examples.summary}`}
              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', fontFamily: 'inherit', boxSizing: 'border-box', resize: 'vertical' }}
            />
          </div>

          <div>
            <p className="dash-subtitle"><strong>Required for this submission</strong></p>
            <ul className="dash-subtitle">
              {requirements.map(({ message }) => <li key={message}>{message}</li>)}
            </ul>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
            {submissionPathFields[path].map((field) => {
              const { label, hint } = submissionFields[field];
              const required = requirements.some(({ fields }) => fields.length === 1 && fields[0] === field);
              const fieldLabel = field === 'evidenceUrl'
                ? path === 'hardware' ? 'Build evidence' : path === 'deeptech_other' ? 'Primary project artifact' : label
                : field === 'demoVideoUrl' && path === 'hybrid' ? 'Integrated prototype walkthrough' : label;
              const fieldHint = field === 'evidenceUrl' && path === 'hardware'
                ? 'Share photos, schematics, CAD files, or a bill of materials the jury can open.'
                : field === 'evidenceUrl' && path === 'deeptech_other'
                  ? 'Share a notebook, simulation, design file, or experiment report.'
                  : hint;
              const props = {
                id: `submission-${field}`,
                className: 'form-input',
                required,
                placeholder: artifactPlaceholders[field],
                value: submissionArtifacts[field] || '',
                'aria-describedby': `submission-${field}-hint`,
              };
              return (
                <div key={field}>
                  <label className="form-label" htmlFor={props.id}>{fieldLabel}{required ? ' *' : ''}</label>
                  {field === 'resultsSummary'
                    ? <textarea {...props} rows={3} maxLength={1000} onChange={event => onArtifactChange(field, event.target.value)} />
                    : <input {...props} type="url" maxLength={2000} onChange={event => onArtifactChange(field, event.target.value)} />}
                  <p id={props['aria-describedby']} className="dash-subtitle">{fieldHint}</p>
                </div>
              );
            })}
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px', color: '#334155' }}>
                TECH STACK TAGS (COMMA SEPARATED)
              </label>
              <input
                type="text"
                value={subTechStack}
                onChange={(e) => setSubTechStack(e.target.value)}
                placeholder={examples.stack}
                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13.5px', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '10px', color: '#64748B', marginTop: '3px', display: 'block' }}>
                Helps mentors and judges review domain-specific architectures.
              </span>
            </div>
          </div>

          {projectSubmissionNotice && (
            <p className={projectSubmissionNotice.type === 'error' ? 'dash-alert-error' : 'dash-alert-success'}
              role={projectSubmissionNotice.type === 'error' ? 'alert' : 'status'} style={{ margin: 0 }}>
              {projectSubmissionNotice.text}
            </p>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-start', marginTop: '8px' }}>
            <button
              type="submit"
              disabled={submittingProject || windowClosed}
              className="btn-builder"
              style={{
                padding: '12px 26px',
                fontSize: '13px',
                cursor: submittingProject || windowClosed ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                opacity: submittingProject || windowClosed ? 0.55 : 1,
              }}
            >
              <span>{submittingProject ? 'Submitting Deliverables...' : (team.submission ? 'Update Project Deliverables' : 'Submit Project for Evaluation')}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
          </div>
          </fieldset>
        </form>
      </div>
    </div>
  );
}
