import type { TeamData } from '../types';

export default function TeamWorkspace({ team }: { team: TeamData | null }) {
  if (!team) return <Empty title="No squad yet" text="Create or join a squad to view your team workspace." />;
  if (!team.participants) return <Loading label="Loading squad roster…" />;
  return <section className="dash-card"><p className="dash-eyebrow">// SQUAD ROSTER</p><h2 className="dash-panel-title">{team.teamName}</h2><p className="dash-subtitle">Your team, contact roster, and assigned challenge.</p><div className="dash-detail-grid"><Detail label="Challenge" value={team.problemStatementTitle} /><Detail label="Track" value={team.solutionMedium} /><Detail label="Team status" value={team.status} /></div><div className="dash-roster">{team.participants.map((member) => <div key={member.id} className="dash-roster-row"><div><strong>{member.name}</strong><span>{member.email}</span></div><span>{member.isCaptain ? 'Captain' : 'Participant'}</span></div>)}</div></section>;
}

function Loading({ label }: { label: string }) { return <div className="dash-card dash-workspace-loading"><span className="dash-loading-mark">•••</span><p>{label}</p></div>; }
function Empty({ title, text }: { title: string; text: string }) { return <div className="dash-card"><h2 className="dash-panel-title">{title}</h2><p className="dash-subtitle">{text}</p></div>; }
function Detail({ label, value }: { label: string; value?: string }) { return <div><span>{label}</span><strong>{value || '—'}</strong></div>; }
