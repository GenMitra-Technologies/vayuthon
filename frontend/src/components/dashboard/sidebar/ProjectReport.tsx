import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import './project-report.css';

export const reportFields = [
  ['strengths', 'What worked'],
  ['improvements', 'Priority improvements'],
  ['nextSteps', 'Recommended next steps'],
] as const;

export type ReportNotes = Record<(typeof reportFields)[number][0], string>;

export type ReportProject = {
  teamName: string;
  title: string;
  summary: string;
  artifacts: Record<string, string>;
  resultsSummary?: string | null;
  floorMinReviews?: number;
  rounds: Array<{
    kind: string;
    count: number;
    innovation: number;
    execution: number;
    demonstration: number;
    impact: number;
    total: number;
  }>;
};

export const roundNames: Record<string, string> = { floor: 'Initial evaluation', final: 'Final evaluation', legacy: 'Earlier evaluation' };

export function reportArtifactUrl(value: string) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
  } catch {
    // The submission may contain an incomplete URL.
  }
  return null;
}

const reportCriteria = [
  ['innovation', 'Innovation'],
  ['execution', 'Technical depth and execution'],
  ['demonstration', 'Working live demonstration'],
  ['impact', 'Real-world impact'],
] as const;

export function ReportJuryEvaluation({
  rounds,
  floorMinReviews,
  showScorecardCounts = false,
}: Pick<ReportProject, 'rounds' | 'floorMinReviews'> & { showScorecardCounts?: boolean }) {
  const floorReviewCount = rounds.find(round => round.kind === 'floor')?.count ?? 0;
  const meetsFloorMinimum = floorMinReviews !== undefined && floorReviewCount >= floorMinReviews;
  return <section className="project-report-evaluation">
    <h4>Jury evaluation</h4>
    {floorMinReviews !== undefined && <p className="project-report-floor-coverage" data-met={meetsFloorMinimum}>
      <strong>{floorReviewCount} of {floorMinReviews} required initial reviews submitted</strong>
      {!meetsFloorMinimum && <span> · Below the initial review minimum for finalist selection</span>}
    </p>}
    {rounds.length === 0 ? <p>Jury evaluation unavailable.</p> : <>
      <div className="project-report-score-scroll" role="region" aria-label="Jury score breakdown" tabIndex={0}>
        <table className="project-report-score-table" aria-label="Average scores by evaluation round">
          <thead>
            <tr>
              <th scope="col">Rubric</th>
              {rounds.map(round => <th scope="col" key={round.kind}>
                <h5>{roundNames[round.kind]}</h5>
              </th>)}
            </tr>
          </thead>
          <tbody>
            <tr className="project-report-score-total">
              <th scope="row">Average score</th>
              {rounds.map(round => <td key={round.kind}>{round.total}/100</td>)}
            </tr>
            {reportCriteria.map(([field, label]) => <tr key={field}>
              <th scope="row">{label}</th>
              {rounds.map(round => <td key={round.kind}>{round[field]}/25</td>)}
            </tr>)}
            {showScorecardCounts && <tr className="project-report-score-count">
              <th scope="row">Submitted scorecards</th>
              {rounds.map(round => <td key={round.kind}>{round.count}</td>)}
            </tr>}
          </tbody>
        </table>
      </div>
    </>}
  </section>;
}

export function ReportContent({ project, notes }: { project: ReportProject; notes?: ReportNotes }) {
  const artifacts = Object.entries(project.artifacts).flatMap(([label, value]) => {
    const url = reportArtifactUrl(value);
    return url ? [{ label, url }] : [];
  });

  return <div className="project-report-content">
    <header className="project-report-overview">
      <p className="project-report-squad">{project.teamName}</p>
      <h3>{project.title}</h3>
      <p className="project-report-text">{project.summary}</p>
    </header>
    {notes && <section className="project-report-feedback-group">
      <h4>Project feedback</h4>
      <div className="project-report-feedback">
        {reportFields.map(([field, label]) => (
          <section className="project-report-feedback-section" key={field}>
            <h5>{label}</h5>
            <p className="project-report-text">{notes[field]}</p>
          </section>
        ))}
      </div>
    </section>}
    <ReportJuryEvaluation rounds={project.rounds} />
    {(artifacts.length > 0 || project.resultsSummary) && <section className="project-report-evidence">
      <h4>Project evidence</h4>
      {project.resultsSummary && <p className="project-report-text">{project.resultsSummary}</p>}
      {artifacts.length > 0 && (
        <ul className="project-report-artifacts" aria-label="Submitted artifacts">
          {artifacts.map(({ label, url }) => <li key={label}><a href={url} target="_blank" rel="noreferrer">{label}</a></li>)}
        </ul>
      )}
    </section>}
  </div>;
}

export type PublishedReport = { project: ReportProject; notes: ReportNotes; publishedAt: string };

export default function ProjectReport({ apiBase, token }: { apiBase: string; token: string }) {
  const [report, setReport] = useState<PublishedReport | null>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setReport(undefined);
    setError('');
    fetch(`${apiBase}/api/squad/project-report`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('Could not load the project report.');
      const result = await response.json();
      if (!controller.signal.aborted) setReport(result.report);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load the project report.');
    });
    return () => controller.abort();
  }, [apiBase, token, attempt]);

  if (error) return <section className="dash-card">
    <p role="alert">{error}</p>
    <button type="button" className="btn-builder-white" onClick={() => setAttempt(value => value + 1)}>Retry</button>
  </section>;
  if (report === undefined) return <section className="dash-card" aria-busy="true">
    <h2>Vayuthon Project Report</h2>
    <p role="status">Loading project report…</p>
  </section>;
  if (report === null) return <section className="dash-card">
    <h2>Vayuthon Project Report</h2>
    <p>No published project report is available for your squad yet.</p>
  </section>;
  return <PublishedProjectReport report={report} />;
}

export function PublishedProjectReport({ report, demo = false }: { report: PublishedReport; demo?: boolean }) {
  const published = new Date(report.publishedAt);
  const publishedLabel = Number.isFinite(published.getTime())
    ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(published)
    : null;
  const releaseDate = publishedLabel && <p className="project-report-date">Published {publishedLabel}</p>;

  return <>
    <section className="dash-card" id="project-report">
      <header className="project-report-heading">
        <div>
          <h2>{demo ? 'Vayuthon Project Report (Demo)' : 'Vayuthon Project Report'}</h2>
          {releaseDate}
        </div>
        <button type="button" className="btn-builder-white" onClick={() => window.print()}>Print / Save as PDF</button>
      </header>
      <ReportContent project={report.project} notes={report.notes} />
    </section>
    {createPortal(
      <article className="project-report-print">
        <header className="project-report-print-masthead">
          <div className="project-report-print-logos">
            <img src="/brand/vayuthon-logo.svg" alt="Vayuthon" />
            <img src="/genmitra-logo.png" alt="GenMitra Innovations LLP" />
          </div>
          <div className="project-report-print-document">
            <h1>{demo ? 'Vayuthon Project Report (Demo)' : 'Vayuthon Project Report'}</h1>
            {releaseDate}
          </div>
        </header>
        <ReportContent project={report.project} notes={report.notes} />
      </article>,
      document.body,
    )}
  </>;
}
