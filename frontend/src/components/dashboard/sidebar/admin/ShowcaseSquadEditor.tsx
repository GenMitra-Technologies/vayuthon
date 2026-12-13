import { useState, type FormEvent, type ReactNode } from 'react';
import ActionDialog from '../../ActionDialog';
import {
  SHOWCASE_ACCOMMODATION_STATUSES, SHOWCASE_ID_PATTERN, SHOWCASE_PAYMENT_STATUSES, SHOWCASE_STATUSES, SHOWCASE_TRACKS,
  type ShowcaseEntry, type ShowcaseMemberInput, type ShowcasePlan, type ShowcaseRecordInput,
} from '../../../../../../shared/showcase-registration';
import { formDate, isoDate, labelize, moneyLabel } from './showcase-ui-utils';

const newMember = (captain = false): ShowcaseMemberInput => ({ name: '', role: captain ? 'captain' : 'member', completed: false });

export function blankSquad(plans: ShowcasePlan[]): ShowcaseRecordInput {
  return {
    squadId: 'SHOWCASE-' + crypto.randomUUID().slice(0, 8).toUpperCase(), teamName: '', registeredAt: new Date().toISOString(), status: 'draft',
    institution: '', track: 'software', problemStatement: '', planId: plans[0]?.id ?? 'team_pass', registrationKind: 'regular',
    paymentStatus: 'not_started', members: [newMember(true)], accommodation: { status: 'not_applied' },
  };
}

function cloneSquad(entry: ShowcaseEntry): ShowcaseRecordInput {
  const { payment: _payment, timeline: _timeline, sampleInvoice: _invoice, ...input } = entry.record;
  return structuredClone(input);
}

function Field({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? 'showcase-wide' : undefined}>{title}{children}</label>;
}

export default function ShowcaseSquadEditor({
  entry, plans, limits, busy, error, onClose, onSave,
}: {
  entry?: ShowcaseEntry; plans: ShowcasePlan[]; limits: { min: number; max: number }; busy: boolean; error: string; onClose: () => void;
  onSave: (record: ShowcaseRecordInput) => void;
}) {
  const [draft, setDraft] = useState(() => entry ? cloneSquad(entry) : blankSquad(plans));
  const [validation, setValidation] = useState('');
  const [registeredLocal, setRegisteredLocal] = useState(() => formDate(draft.registeredAt));
  const [paymentLocal, setPaymentLocal] = useState(() => formDate(draft.paymentDate));
  const accommodation = draft.accommodation ?? { status: 'not_applied' };
  const plan = plans.find(item => item.id === draft.planId);
  const update = (patch: Partial<ShowcaseRecordInput>) => { setValidation(''); setDraft(previous => ({ ...previous, ...patch })); };
  const editMember = (position: number, patch: Partial<ShowcaseMemberInput>) => update({
    members: draft.members.map((member, index) => index === position ? { ...member, ...patch } : member),
  });
  const editAccommodation = (patch: Partial<typeof accommodation>) => update({ accommodation: { ...accommodation, ...patch } });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!plan) return setValidation('Choose an available registration package.');
    const minimum = draft.status === 'draft' ? 1 : limits.min;
    if (draft.members.length < minimum || draft.members.length > limits.max) {
      return setValidation(`Add between ${minimum} and ${limits.max} members for this registration status.`);
    }
    if (!SHOWCASE_ID_PATTERN.test(draft.squadId)) return setValidation('Use a squad ID beginning with SHOWCASE-.');
    if (['confirmed', 'checked_in'].includes(draft.status) && draft.paymentStatus !== 'paid') {
      return setValidation('Confirmed or checked-in squads require a simulated paid status.');
    }
    const originalDate = entry?.record.registeredAt;
    const originalPaymentDate = entry?.record.paymentDate;
    const registeredAt = originalDate && registeredLocal === formDate(originalDate) ? originalDate : isoDate(registeredLocal);
    const paymentDate = originalPaymentDate && paymentLocal === formDate(originalPaymentDate) ? originalPaymentDate : isoDate(paymentLocal);
    if (!registeredAt) return setValidation('Enter the registration date and time.');
    if (['paid', 'refunded'].includes(draft.paymentStatus) && !paymentDate) return setValidation('Enter the date and time of the simulated payment.');
    if (['paid', 'refunded'].includes(draft.paymentStatus) && paymentDate && Date.parse(paymentDate) < Date.parse(registeredAt)) return setValidation('The payment date cannot be before registration.');
    onSave({
      ...draft,
      registeredAt,
      paymentDate: ['paid', 'refunded'].includes(draft.paymentStatus) ? paymentDate : undefined,
      accommodation: accommodation.status === 'not_applied' ? { status: 'not_applied' } : accommodation,
      members: draft.members.map(member => ({
        ...member, email: member.email?.trim() || undefined, mobile: member.mobile?.trim() || undefined,
      })),
    });
  }

  return <ActionDialog title={entry ? 'Edit showcase squad' : 'Create showcase squad'} maxWidth="780px"
    description="Use fictional details only. This does not create accounts, process payments, or notify anyone."
    busy={busy} onClose={onClose}>
    <form className="showcase-form" onSubmit={submit}>
      <fieldset disabled={busy}><legend>Squad and project</legend>
        <div className="showcase-form-grid">
          <Field title="Squad ID"><input className="dashboard-control" required maxLength={45} value={draft.squadId}
            onChange={event => update({ squadId: event.currentTarget.value.toUpperCase() })} /></Field>
          <Field title="Squad name"><input className="dashboard-control" required maxLength={100} data-dialog-initial-focus
            value={draft.teamName} onChange={event => update({ teamName: event.currentTarget.value })} /></Field>
          <Field title="Registration date and time (IST)"><input className="dashboard-control" type="datetime-local" required
            value={registeredLocal} onChange={event => setRegisteredLocal(event.currentTarget.value)} /></Field>
          <Field title="Registration status"><select className="dashboard-control" value={draft.status}
            onChange={event => update({ status: event.currentTarget.value as ShowcaseRecordInput['status'] })}>
            {SHOWCASE_STATUSES.map(value => <option key={value} value={value}>{labelize(value)}</option>)}
          </select></Field>
          <Field title="Institution"><input className="dashboard-control" required value={draft.institution} maxLength={200}
            onChange={event => update({ institution: event.currentTarget.value })} /></Field>
          <Field title="Track"><select className="dashboard-control" value={draft.track}
            onChange={event => update({ track: event.currentTarget.value as ShowcaseRecordInput['track'] })}>
            {SHOWCASE_TRACKS.map(value => <option key={value} value={value}>{labelize(value)}</option>)}
          </select></Field>
          <Field title="Category"><input className="dashboard-control" value={draft.category ?? ''} maxLength={100}
            onChange={event => update({ category: event.currentTarget.value })} /></Field>
          <Field title="Project title"><input className="dashboard-control" value={draft.projectTitle ?? ''} maxLength={150}
            onChange={event => update({ projectTitle: event.currentTarget.value })} /></Field>
          <Field title="Problem statement" wide><textarea className="dashboard-control" required value={draft.problemStatement}
            rows={2} maxLength={1200} onChange={event => update({ problemStatement: event.currentTarget.value })} /></Field>
          <Field title="Project description" wide><textarea className="dashboard-control" value={draft.projectDescription ?? ''}
            rows={2} maxLength={2000} onChange={event => update({ projectDescription: event.currentTarget.value })} /></Field>
          {['hardware', 'hybrid'].includes(draft.track) && <Field title="Hardware details" wide><textarea className="dashboard-control"
            value={draft.hardwareDetails ?? ''} rows={2} maxLength={600} onChange={event => update({ hardwareDetails: event.currentTarget.value })} /></Field>}
        </div>
      </fieldset>
      <p className="showcase-muted">Team size: {draft.members.length}. {draft.status === 'draft' ? `Drafts may include 1 to ${limits.max} members.` : `The registration settings require ${limits.min} to ${limits.max} members.`}</p>
      {draft.members.map((member, index) => <fieldset key={index} disabled={busy}>
        <legend>{member.role === 'captain' ? 'Captain' : `Member ${index + 1}`}</legend>
        <div className="showcase-form-grid">
          <Field title={member.role === 'captain' ? 'Captain name' : 'Member name'}><input className="dashboard-control" required maxLength={100}
            value={member.name} onChange={event => editMember(index, { name: event.currentTarget.value })} /></Field>
          <Field title="Synthetic email"><input className="dashboard-control" type="email" maxLength={160}
            pattern="[^@\s]+@[^@\s]+[.]invalid" placeholder="Generated if omitted" value={member.email ?? ''}
            onChange={event => editMember(index, { email: event.currentTarget.value })} /></Field>
          <Field title="Synthetic mobile"><input className="dashboard-control" inputMode="numeric" pattern="00000[0-9]{5}" maxLength={10}
            placeholder="Generated if omitted" value={member.mobile ?? ''} onChange={event => editMember(index, { mobile: event.currentTarget.value })} /></Field>
          <Field title="Participant status"><select className="dashboard-control" value={member.participantStatus ?? ''}
            onChange={event => editMember(index, { participantStatus: (event.currentTarget.value || undefined) as ShowcaseMemberInput['participantStatus'] })}>
            <option value="">Not specified</option>
            {(['student', 'alumni', 'professional', 'independent'] as const).map(status => <option key={status} value={status}>{labelize(status)}</option>)}
          </select></Field>
          <Field title="College"><input className="dashboard-control" value={member.college ?? ''} maxLength={200}
            onChange={event => editMember(index, { college: event.currentTarget.value })} /></Field>
          <Field title="Department"><input className="dashboard-control" value={member.department ?? ''} maxLength={100}
            onChange={event => editMember(index, { department: event.currentTarget.value })} /></Field>
          <Field title="Academic year"><input className="dashboard-control" value={member.academicYear ?? ''} maxLength={50}
            onChange={event => editMember(index, { academicYear: event.currentTarget.value })} /></Field>
          <Field title="Degree"><input className="dashboard-control" value={member.degree ?? ''} maxLength={100}
            onChange={event => editMember(index, { degree: event.currentTarget.value })} /></Field>
          <Field title="Graduation year"><input className="dashboard-control" type="number" min={1950} max={2032} value={member.graduationYear ?? ''}
            onChange={event => editMember(index, { graduationYear: event.currentTarget.value ? Number(event.currentTarget.value) : undefined })} /></Field>
          <Field title="Organization"><input className="dashboard-control" value={member.organization ?? ''} maxLength={200}
            onChange={event => editMember(index, { organization: event.currentTarget.value })} /></Field>
          <Field title="Job role"><input className="dashboard-control" value={member.jobRole ?? ''} maxLength={100}
            onChange={event => editMember(index, { jobRole: event.currentTarget.value })} /></Field>
          <label className="showcase-toggle"><input type="checkbox" checked={member.completed}
            onChange={event => editMember(index, { completed: event.currentTarget.checked })} /> Registration complete</label>
        </div>
        {member.role !== 'captain' && <p className="showcase-member-action"><button className="btn-builder-white" type="button"
          onClick={() => update({ members: draft.members.filter((_, position) => index !== position) })}>Remove member</button></p>}
      </fieldset>)}
      {draft.members.length < limits.max && <div className="showcase-buttons"><button className="btn-builder-white" type="button" disabled={busy}
        onClick={() => update({ members: [...draft.members, newMember()] })}>Add member</button></div>}
      <fieldset disabled={busy}><legend>Simulated payment and meals</legend>
        <div className="showcase-form-grid">
          <Field title="Registration package"><select className="dashboard-control" value={draft.planId}
            onChange={event => update({ planId: event.currentTarget.value as ShowcaseRecordInput['planId'] })}>
            {!plan && <option value={draft.planId}>Choose an available package</option>}
            {plans.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></Field>
          <Field title="Registration type"><select className="dashboard-control" value={draft.registrationKind}
            onChange={event => update({ registrationKind: event.currentTarget.value as ShowcaseRecordInput['registrationKind'] })}>
            <option value="regular">Regular</option><option value="spot">Spot</option>
          </select></Field>
          <Field title="Simulated payment status"><select className="dashboard-control" value={draft.paymentStatus}
            onChange={event => update({ paymentStatus: event.currentTarget.value as ShowcaseRecordInput['paymentStatus'] })}>
            {SHOWCASE_PAYMENT_STATUSES.map(value => <option key={value} value={value}>{labelize(value)}</option>)}
          </select></Field>
          {['paid', 'refunded'].includes(draft.paymentStatus) && <Field title="Simulated payment date and time (IST)">
            <input className="dashboard-control" type="datetime-local" required
              value={paymentLocal} onChange={event => setPaymentLocal(event.currentTarget.value)} />
          </Field>}
        </div>
        {plan && <p className="showcase-muted">Base fee {moneyLabel(plan.price)} · Additional fee {moneyLabel(draft.registrationKind === 'spot' ? plan.spotSurcharge : 0)} · Total {moneyLabel(plan.price + (draft.registrationKind === 'spot' ? plan.spotSurcharge : 0))} · {plan.mealsIncluded ? 'Meals included in package' : 'Meals not included'}</p>}
      </fieldset>
      <fieldset disabled={busy}><legend>Optional accommodation</legend>
        <div className="showcase-form-grid">
          <Field title="Application status"><select className="dashboard-control" value={accommodation.status}
            onChange={event => editAccommodation({ status: event.currentTarget.value as typeof accommodation.status })}>
            {SHOWCASE_ACCOMMODATION_STATUSES.map(value => <option key={value} value={value}>{labelize(value)}</option>)}
          </select></Field>
          {accommodation.status !== 'not_applied' && <>
            <Field title="Places requested"><input className="dashboard-control" type="number" min={1} max={draft.members.length} required
              value={accommodation.places ?? ''} onChange={event => editAccommodation({ places: event.currentTarget.value ? Number(event.currentTarget.value) : undefined })} /></Field>
            <Field title="Origin"><input className="dashboard-control" value={accommodation.origin ?? ''} maxLength={200} required
              onChange={event => editAccommodation({ origin: event.currentTarget.value })} /></Field>
            <Field title="Arrival"><input className="dashboard-control" value={accommodation.arrival ?? ''} maxLength={80}
              onChange={event => editAccommodation({ arrival: event.currentTarget.value })} /></Field>
            <Field title="Remarks" wide><textarea className="dashboard-control" value={accommodation.remarks ?? ''} rows={2}
              maxLength={1000} onChange={event => editAccommodation({ remarks: event.currentTarget.value })} /></Field>
          </>}
        </div>
      </fieldset>
      {(validation || error) && <p className="showcase-error" role="alert">{validation || error}</p>}
      <div className="dashboard-form-actions showcase-buttons"><button className="btn-builder-white" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn-builder-orange" disabled={busy || !plan} type="submit">{busy ? 'Saving…' : 'Save showcase squad'}</button></div>
    </form>
  </ActionDialog>;
}
