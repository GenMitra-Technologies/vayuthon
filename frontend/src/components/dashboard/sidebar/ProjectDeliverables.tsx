import ActionDialog from '../ActionDialog';
import { formatEventTime, getSubmissionWindow } from '../submission-window';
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

type ProjectDetails = Pick<TeamData, 'problemStatementTitle' | 'solutionMedium'>;

interface ProjectDeliverablesProps {
  user: AuthUser | null;
  team: TeamData | null;
  eventStatus?: string;
  submissionStartAt?: string | null;
  submissionDeadline?: string | null;
  documentationSubmissionStartAt?: string | null;
  documentationSubmissionDeadline?: string | null;
  documentationAvailable?: boolean;
  documentationUrl: string;
  setDocumentationUrl: (value: string) => void;
  submittingDocumentation: boolean;
  onSubmitDocumentation: (e: React.SubmitEvent) => void;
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
  onSubmitProject: (e: React.SubmitEvent) => void;
  onSaveProjectDetails: (details: ProjectDetails) => Promise<void>;
}

export default function ProjectDeliverables({
  user,
  team,
  eventStatus = 'REGISTRATION_OPEN',
  submissionStartAt = null,
  submissionDeadline = null,
  documentationSubmissionStartAt = null,
  documentationSubmissionDeadline = null,
  documentationAvailable = true,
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
  onSaveProjectDetails,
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
  const optionalFields = submissionPathFields[path].filter(
    field => !requirements.some(({ fields }) => fields.some(requiredField => requiredField === field)),
  );

  const renderArtifactField = (field: SubmissionField, required = false) => {
    const { label, hint } = submissionFields[field];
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
  };

  const [draft, setDraft] = useState<ProjectDetails | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [detailsSaved, setDetailsSaved] = useState(false);

  async function saveProjectDetails(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || savingDetails) return;
    const details = { ...draft, problemStatementTitle: draft.problemStatementTitle.trim() };
    if (details.problemStatementTitle.length < 5) {
      setDetailsError('Enter a problem statement of at least 5 characters.');
      return;
    }
    setSavingDetails(true);
    setDetailsError('');
    try {
      await onSaveProjectDetails(details);
      setDraft(null);
      setDetailsSaved(true);
    } catch (error) {
      setDetailsError(error instanceof Error ? error.message : 'Could not save project details.');
    } finally {
      setSavingDetails(false);
    }
  }

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const submissionsEnded = ['RESULTS_PUBLISHED', 'ARCHIVED'].includes(eventStatus);
  const documentationWindow = documentationAvailable
    ? getSubmissionWindow(documentationSubmissionStartAt, documentationSubmissionDeadline, now, submissionsEnded)
    : 'Unavailable';
  const finalWindow = getSubmissionWindow(submissionStartAt, submissionDeadline, now, submissionsEnded);
  const phaseTwoOpen = finalWindow === 'Open';
  const docWindowOpen = documentationWindow === 'Open';
  const countdown = (deadline: string | null) => {
    const seconds = Math.max(0, Math.floor((Date.parse(deadline || '') - now) / 1000));
    return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
      .map(value => String(value).padStart(2, '0')).join(':');
  };
  const documentationCard = docWindowOpen ? (
    <section id="documentation-form" className="dash-card" style={{ borderLeft: '4px solid #4F46E5' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div><p className="dash-eyebrow">// PHASE 1 · PROJECT DOCUMENTATION</p><h2 className="dash-panel-title" style={{ fontSize: 18, marginBottom: 5 }}>Submit your documentation URL</h2><p className="dash-subtitle">Share a link to your project documentation. This is separate from the repository, demo, and other links in Phase 2.</p></div>
        {team?.documentationSubmission && <span style={{ padding: '5px 9px', borderRadius: 999, background: '#ECFDF5', color: '#047857', fontSize: 10, fontWeight: 800 }}>SUBMITTED</span>}
      </div>
      <div role="timer" style={{ margin: '12px 0', padding: '9px 11px', borderRadius: 8, background: '#F8FAFC', color: '#475569', fontSize: 12 }}>
        <strong>Documentation submissions are open.</strong> Closes {formatEventTime(documentationSubmissionDeadline || '')} <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 800 }}>{countdown(documentationSubmissionDeadline)} remaining</span>.
      </div>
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

  const captainEmail = team.captain?.email?.trim().toLowerCase();
  const teamEditsEnabled = team.teamEditsEnabled !== false;
  const isCaptain = team.captain?.isMe || Boolean(captainEmail && user?.email?.trim().toLowerCase() === captainEmail);
  const completedPhases = Number(Boolean(team.documentationSubmission)) + Number(Boolean(team.submission));

  return (
    <div className="submission-workspace">
      <section className="dash-card project-overview" aria-labelledby="project-overview">
        <header className="project-overview-header">
          <h2 id="project-overview" className="dash-panel-title">Project overview</h2>
          <div className="project-overview-actions">
            {team.solutionMedium && <span className="submission-checklist-progress">Track · {examples.label}</span>}
            {teamEditsEnabled && isCaptain && (
              <button type="button" className="btn-builder-white" onClick={() => {
                setDetailsError('');
                setDetailsSaved(false);
                setDraft({ problemStatementTitle: team.problemStatementTitle || '', solutionMedium: team.solutionMedium || path });
              }}>Edit project details</button>
            )}
          </div>
        </header>
        <dl className="project-overview-problem">
          <dt>Problem statement</dt>
          <dd>{team.problemStatementTitle?.trim() || 'No problem statement on file.'}</dd>
        </dl>
        {!teamEditsEnabled && isCaptain && <p className="dash-subtitle">Team edits are closed.</p>}
        {detailsSaved && <p className="payment-workspace-message is-success" role="status">Project details saved.</p>}
      </section>
      {teamEditsEnabled && draft && (
        <ActionDialog title="Edit project details" busy={savingDetails} onClose={() => setDraft(null)}
          description="Contact event staff if your team has checked in or been evaluated.">
          <form className="dashboard-form" onSubmit={saveProjectDetails}>
            <div className="dashboard-form-grid">
              <label className="dashboard-field dashboard-field-wide">
                <span>Track</span>
                <select className="dashboard-control" value={draft.solutionMedium}
                  onChange={(event) => setDraft({ ...draft, solutionMedium: event.target.value })} required>
                  {Object.entries(pathExamples).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="dashboard-field dashboard-field-wide">
                <span>Problem statement</span>
                <textarea className="dashboard-control" value={draft.problemStatementTitle}
                  onChange={(event) => setDraft({ ...draft, problemStatementTitle: event.target.value })}
                  minLength={5} maxLength={250} rows={3} required />
              </label>
            </div>
            {detailsError && <p role="alert" className="payment-workspace-message is-error">{detailsError}</p>}
            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={savingDetails} onClick={() => setDraft(null)}>Cancel</button>
              <button type="submit" className="btn-builder-orange" disabled={savingDetails}>{savingDetails ? 'Saving…' : 'Save project details'}</button>
            </div>
          </form>
        </ActionDialog>
      )}
      <section className="dash-card" aria-labelledby="submission-checklist">
        <header className="submission-checklist-header">
          <div>
            <h2 id="submission-checklist" className="dash-panel-title">Project submission checklist</h2>
            <p className="dash-subtitle">Any teammate can submit or update links while a phase is open.</p>
          </div>
          <span className="submission-checklist-progress">{completedPhases} of 2 submitted</span>
        </header>
        <ol className="submission-checklist" role="list">
          <SubmissionPhase phase="1" title="Documentation link" status={documentationWindow}
            start={documentationSubmissionStartAt} deadline={documentationSubmissionDeadline}
            submittedAt={team.documentationSubmission?.updated_at || team.documentationSubmission?.submitted_at}
            documentationUrl={team.documentationSubmission?.documentation_url}
            formId="documentation-form">
            <p>{documentationAvailable
              ? 'Share one link to your project documentation. Give the jury access before submitting.'
              : 'Documentation submissions are temporarily unavailable. Final project submissions follow their usual schedule.'}</p>
          </SubmissionPhase>
          <SubmissionPhase phase="2" title="Final project links" status={finalWindow}
            start={submissionStartAt} deadline={submissionDeadline}
            submittedAt={team.submission?.submitted_at} formId="final-project-form">
            <p><strong>{examples.label} requirements</strong></p>
            <ul>
              <li>Project title and summary</li>
              {requirements.map(({ message }) => <li key={message}>{message}</li>)}
            </ul>
            {path === 'hardware' && <p>A code repository is optional for hardware-only teams.</p>}
          </SubmissionPhase>
        </ol>
        {!docWindowOpen && !phaseTwoOpen && (
          <button type="button" onClick={onGoToSquadHub} className="btn-builder-white">Back to overview</button>
        )}
      </section>
      {documentationCard}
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
              Submitted: {formatEventTime(team.submission.submitted_at)}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '14px' }}>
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

      {phaseTwoOpen && <section id="final-project-form" style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 26px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <p role="timer" className="dash-subtitle">{countdown(submissionDeadline)} remaining</p>
        <div style={{ marginBottom: '20px' }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px', color: '#FF5500', fontWeight: 700 }}>
            // PHASE 2 DELIVERABLES ENTRY FORM
          </span>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 6px', color: '#0B0F19' }}>
            {team.submission ? 'Update Project Deliverables' : 'Submit Project Deliverables'}
          </h3>
          <p style={{ fontSize: '12.5px', color: '#64748B', margin: 0 }}>
            <strong>{examples.label}</strong> submission. Use links your judges can open.
          </p>
        </div>

        <form onSubmit={onSubmitProject}>
          <fieldset disabled={submittingProject} style={{ minWidth: 0, margin: 0, padding: 0, border: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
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

          <div className="submission-artifact-groups">
            {requirements.map(({ fields, message }) => fields.length === 1 ? (
              renderArtifactField(fields[0], true)
            ) : (
              <fieldset key={message} className="submission-artifact-choice">
                <legend>{message}</legend>
                <div className="submission-artifact-fields">
                  {fields.map(field => renderArtifactField(field))}
                </div>
              </fieldset>
            ))}
          </div>

          <details className="submission-extra-details">
            <summary>Add more details (optional)</summary>
            <div className="submission-artifact-fields" onInvalid={event => {
              const details = event.currentTarget.closest('details');
              if (details) details.open = true;
            }}>
              {optionalFields.map(field => renderArtifactField(field))}
              <div>
                <label className="form-label" htmlFor="submission-tech-stack">Tools and technologies</label>
                <input
                  id="submission-tech-stack"
                  className="form-input"
                  value={subTechStack}
                  onChange={event => setSubTechStack(event.target.value)}
                  placeholder={examples.stack}
                />
                <p className="dash-subtitle">Separate each item with a comma.</p>
              </div>
            </div>
          </details>

          {projectSubmissionNotice && (
            <p className={projectSubmissionNotice.type === 'error' ? 'dash-alert-error' : 'dash-alert-success'}
              role={projectSubmissionNotice.type === 'error' ? 'alert' : 'status'} style={{ margin: 0 }}>
              {projectSubmissionNotice.text}
            </p>
          )}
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
                opacity: submittingProject ? 0.55 : 1,
              }}
            >
              <span>{submittingProject ? 'Submitting Deliverables...' : (team.submission ? 'Update Project Deliverables' : 'Submit Project for Evaluation')}</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
          </div>
          </fieldset>
        </form>
      </section>}
    </div>
  );
}

function SubmissionPhase({ phase, title, status, start, deadline, submittedAt, documentationUrl, formId, children }: {
  phase: string;
  title: string;
  status: ReturnType<typeof getSubmissionWindow> | 'Unavailable';
  start: string | null;
  deadline: string | null;
  submittedAt?: string;
  documentationUrl?: string;
  formId: string;
  children: React.ReactNode;
}) {
  return (
    <li className="submission-phase" data-window={status}>
      <header className="submission-phase-header">
        <div>
          <p className="dash-eyebrow">Phase {phase}</p>
          <h3>{title}</h3>
        </div>
        <span className="dashboard-status-pill submission-phase-status">{status}</span>
      </header>
      <div className="submission-phase-content">{children}</div>
      <dl className="submission-phase-dates">
        {status === 'Upcoming' && start && <div><dt>Opens</dt><dd><time dateTime={start}>{formatEventTime(start)}</time></dd></div>}
        {deadline && <div><dt>Deadline</dt><dd><time dateTime={deadline}>{formatEventTime(deadline)}</time></dd></div>}
        {submittedAt && <div><dt>On file</dt><dd><time dateTime={submittedAt}>{formatEventTime(submittedAt)}</time></dd></div>}
      </dl>
      {(status === 'Open' || documentationUrl) && (
        <div className="submission-phase-actions">
          {status === 'Open' && <a className={submittedAt ? 'btn-builder-white' : 'btn-builder-orange'} href={`#${formId}`} onClick={(event) => {
            event.preventDefault();
            const target = document.getElementById(formId);
            target?.scrollIntoView({ block: 'start' });
            target?.querySelector('input')?.focus({ preventScroll: true });
          }}>{submittedAt ? 'Update submission' : 'Go to form'}</a>}
          {documentationUrl && <a className="submission-saved-link" href={documentationUrl} target="_blank" rel="noopener noreferrer">Open submitted documentation ↗</a>}
        </div>
      )}
    </li>
  );
}
