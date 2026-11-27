import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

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

export const roundNames: Record<string, string> = { floor: 'Floor evaluation', final: 'Final evaluation', legacy: 'Earlier evaluation' };

export function reportArtifactUrl(value: string) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
  } catch {
    // The submission may contain an incomplete URL.
  }
  return null;
}

export function ReportContent({ project, notes }: { project: ReportProject; notes?: ReportNotes }) {
  return <>
    <h3>{project.title}</h3>
    <p>{project.teamName}</p>
    <p style={{ whiteSpace: 'pre-wrap' }}>{project.summary}</p>
    {Object.entries(project.artifacts).some(([, url]) => reportArtifactUrl(url)) && (
      <ul aria-label="Submitted artifacts">
        {Object.entries(project.artifacts).map(([label, value]) => {
          const url = reportArtifactUrl(value);
          return url && <li key={label}><a href={url} target="_blank" rel="noreferrer">{label}</a></li>;
        })}
      </ul>
    )}
    {project.resultsSummary && <p style={{ whiteSpace: 'pre-wrap' }}>{project.resultsSummary}</p>}
    <h4>Jury evaluation</h4>
    {project.rounds.length === 0 ? <p>Jury evaluation unavailable.</p> : project.rounds.map(round => (
      <div key={round.kind}>
        <p><strong>{roundNames[round.kind]} · {round.total}/100</strong> ({round.count} submitted {round.count === 1 ? 'scorecard' : 'scorecards'})</p>
        <ul>
          <li>Innovation · {round.innovation}/25</li>
          <li>Technical depth and execution · {round.execution}/25</li>
          <li>Working live demonstration · {round.demonstration}/25</li>
          <li>Real-world impact · {round.impact}/25</li>
        </ul>
      </div>
    ))}
    {notes && reportFields.map(([field, label]) => (
      <div key={field}>
        <h4>{label}</h4>
        <p style={{ whiteSpace: 'pre-wrap' }}>{notes[field]}</p>
      </div>
    ))}
  </>;
}

export default function ProjectReport({ apiBase, token }: { apiBase: string; token: string }) {
  const [report, setReport] = useState<{ project: ReportProject; notes: ReportNotes; publishedAt: string } | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setReport(null);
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
  if (!report) return null;
  return <>
    <section className="dash-card" id="project-report">
      <h2>Vayuthon Project Report</h2>
      <button type="button" className="btn-builder-white" onClick={() => window.print()}>Print / Save as PDF</button>
      <ReportContent project={report.project} notes={report.notes} />
    </section>
    {createPortal(
      <div className="project-report-print">
        <style>{`
          .project-report-print { display: none; }
          @media print {
            body > :not(.project-report-print) { display: none !important; }
            body { display: block !important; background: white !important; color: black !important; }
            .project-report-print { display: block !important; font: 10pt/1.35 system-ui, sans-serif; overflow-wrap: anywhere; }
            .project-report-print h1 { font-size: 18pt; }
            .project-report-print h3, .project-report-print h4 { break-after: avoid; margin-bottom: 4pt; }
            .project-report-print p, .project-report-print ul { margin: 4pt 0 8pt; }
          }
        `}</style>
        <h1>Vayuthon Project Report</h1>
        <ReportContent project={report.project} notes={report.notes} />
      </div>, document.body,
    )}
  </>;
}
