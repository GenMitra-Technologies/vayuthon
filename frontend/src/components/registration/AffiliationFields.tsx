import { useId } from 'react';
import CollegeTypeahead from './CollegeTypeahead';
import { PARTICIPANT_STATUSES, PARTICIPANT_STATUS_LABELS, isInstitutionParticipant, type ParticipantAffiliation, type ParticipantStatus } from '../../../../shared/participant-affiliation';

export default function AffiliationFields({ value, onChange, apiBase }: { value: ParticipantAffiliation; onChange: (changes: ParticipantAffiliation) => void; apiBase?: string }) {
  const institutionId = useId();
  const status = value.participantStatus || 'student';
  const academic = isInstitutionParticipant(status);
  return <>
    <label className="roster-field form-label">Participant status *
      <select className="form-input" value={status} onChange={event => onChange({ participantStatus: event.target.value as ParticipantStatus })}>
        {PARTICIPANT_STATUSES.map(key => <option key={key} value={key}>{PARTICIPANT_STATUS_LABELS[key]}</option>)}
      </select>
    </label>
    {academic ? <>
      <div className="roster-field"><label className="roster-field-label" htmlFor={institutionId}>{status === 'alumni' ? 'Former institution' : 'Current institution'} *</label>
        <CollegeTypeahead inputId={institutionId} value={value.college || ''} collegeId={value.collegeId || undefined} apiBase={apiBase} onChange={(college, collegeId) => onChange({ college, collegeId })} />
      </div>
      <label className="roster-field form-label">Degree program {status === 'student' ? '*' : '(Optional)'}
        <input className="form-input" required={status === 'student'} minLength={status === 'student' ? 2 : undefined} maxLength={100} value={value.degree || ''} onChange={event => onChange({ degree: event.target.value })} />
      </label>
      <label className="roster-field form-label">{status === 'student' ? 'Expected graduation year' : 'Graduation year'} *
        <input className="form-input" type="number" required min={status === 'alumni' ? 1950 : 2024} max={status === 'alumni' ? 2026 : 2032} value={value.graduationYear ?? ''} onChange={event => onChange({ graduationYear: event.target.value ? Number(event.target.value) : '' })} />
      </label>
    </> : <>
      <label className="roster-field form-label">Company / Organization {status === 'professional' ? '*' : '(Optional)'}
        <input className="form-input" required={status === 'professional'} minLength={status === 'professional' ? 2 : undefined} maxLength={200} value={value.organization || ''} onChange={event => onChange({ organization: event.target.value })} />
      </label>
      <label className="roster-field form-label">Job role {status === 'professional' ? '*' : '(Optional)'}
        <input className="form-input" required={status === 'professional'} minLength={status === 'professional' ? 2 : undefined} maxLength={100} value={value.jobRole || ''} onChange={event => onChange({ jobRole: event.target.value })} />
      </label>
    </>}
  </>;
}
