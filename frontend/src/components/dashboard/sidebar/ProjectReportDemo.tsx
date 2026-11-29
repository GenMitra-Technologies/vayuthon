import { useState } from 'react';
import { PublishedProjectReport } from './ProjectReport';
import { projectReportPilots } from './project-report-pilots.mjs';

const scenarios = [
  { label: '1 of 2 initial reviews, plus earlier scores', squad: 'Demo Squad Watershed' },
  { label: '2 of 2 initial reviews, plus final scores', squad: 'Demo Squad Careflow' },
  { label: 'No initial reviews submitted', squad: 'Demo Squad Campus Works' },
];

export default function ProjectReportDemo() {
  const [selected, setSelected] = useState(0);
  const { notes, ...pilot } = projectReportPilots[selected];
  return <>
    <section className="dash-card">
      <h1 className="dash-panel-title">Project report demo</h1>
      <p>Preview what a squad receives after publication. All projects, scores, and feedback below are fictional.</p>
      <label className="dashboard-field">
        Sample report
        <select className="dashboard-control" value={selected} onChange={event => setSelected(Number(event.target.value))}>
          {scenarios.map((scenario, index) => (
            <option key={scenario.label} value={index}>{projectReportPilots[index].title} · {scenario.label}</option>
          ))}
        </select>
      </label>
    </section>
    <PublishedProjectReport demo report={{
      project: { ...pilot, teamName: scenarios[selected].squad, artifacts: {} },
      notes,
      publishedAt: '2026-11-29T04:30:00Z',
    }} />
  </>;
}
