import type { ReactNode } from 'react';
import type { DirectorySquad, ShowcaseRecord } from '../../../../../../shared/showcase-registration';
import { dateLabel, labelize, moneyLabel } from './showcase-ui-utils';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <div className="showcase-detail-group"><h3>{title}</h3>{children}</div>;
}

function Values({ rows }: { rows: Array<[string, ReactNode]> }) {
  return <dl className="showcase-values">{rows.map(([term, value]) => (
    <div key={term}><dt>{term}</dt><dd>{value ?? 'Not provided'}</dd></div>
  ))}</dl>;
}

export function ShowcaseSquadDetails({ record, details }: { record: DirectorySquad | ShowcaseRecord; details?: ShowcaseRecord }) {
  const teamSize = 'teamSize' in record ? record.teamSize : record.members.length;
  return <div className="showcase-detail-stack">
    <Group title="Squad registration">
      <Values rows={[
        ['Squad ID', record.squadId], ['Status', labelize(record.status)],
        ['Registered', dateLabel(record.registeredAt)], ['Institution', record.institution || undefined],
        ['Track', labelize(record.track)], ['Category', record.category || undefined],
        ['Team size', teamSize],
      ]} />
    </Group>
    <Group title="Project">
      <Values rows={[
        ['Problem statement', record.problemStatement || undefined], ['Project title', record.projectTitle || undefined],
        ['Project description', record.projectDescription || undefined], ...(details?.hardwareDetails ? [['Hardware details', details.hardwareDetails] as [string, ReactNode]] : []),
      ]} />
    </Group>
    {details ? <>
      <Group title="Captain and team members">
        <ul className="showcase-list">{details.members.map((member, index) => <li key={index}>
          <div><strong>{member.name} · {labelize(member.role)}</strong>
            <span>{member.completed ? 'Registration complete' : 'Registration incomplete'}</span>
            <span>{member.email} · {member.mobile}</span>
            <span>{[member.college, member.department, member.degree, member.academicYear, member.graduationYear].filter(Boolean).join(' · ') || 'No academic information supplied'}</span>
            {member.participantStatus && <span>{[labelize(member.participantStatus), member.organization, member.jobRole].filter(Boolean).join(' · ')}</span>}
          </div>
        </li>)}</ul>
      </Group>
      <Group title="Simulated payment">
        <Values rows={[
          ['Registration package', details.payment.planName],
          ['Registration type', labelize(details.registrationKind)],
          ['Base fee', moneyLabel(details.payment.baseFee, details.payment.currency)],
          ['Additional fee', moneyLabel(details.payment.surcharge, details.payment.currency)],
          ['Total payable', moneyLabel(details.payment.total, details.payment.currency)],
          ['Payment status', labelize(details.payment.status)], ['Payment date', dateLabel(details.payment.date)],
          ['Simulated transaction reference', details.payment.reference], ['Meal eligibility', details.payment.mealsEligible ? 'Eligible' : 'Not eligible'],
        ]} />
      </Group>
      {details.sampleInvoice && <Group title="Sample invoice (simulation only)">
        <p className="showcase-muted">Not an official invoice. No funds were collected by this record.</p>
        <Values rows={[
          ['Sample reference', details.sampleInvoice.reference],
          ['Sample date', dateLabel(details.sampleInvoice.date)],
          ...details.sampleInvoice.lines.map(({ label, amount }, index): [string, ReactNode] => [
            label || `Line ${index + 1}`, moneyLabel(amount, details.sampleInvoice!.currency),
          ]),
          ['Simulated total', moneyLabel(details.sampleInvoice.total, details.sampleInvoice.currency)],
        ]} />
      </Group>}
      <Group title="Accommodation">
        <Values rows={[
          ['Application', labelize(details.accommodation.status)],
          ...(details.accommodation.status !== 'not_applied' ? [
            ['Places', details.accommodation.places],
            ['Origin', details.accommodation.origin],
            ['Arrival', details.accommodation.arrival],
            ['Remarks', details.accommodation.remarks],
          ] as Array<[string, ReactNode]> : []),
        ]} />
      </Group>
      <Group title="Registration timeline">
        <ol className="showcase-list">{details.timeline.map((event, index) => <li key={index}>
          <div><strong>{event.label}</strong><span>{dateLabel(event.at)}</span></div>
        </li>)}</ol>
      </Group>
    </> : <p className="showcase-muted">Personal and financial details of genuine squads are not included in this presentation directory.</p>}
  </div>;
}
