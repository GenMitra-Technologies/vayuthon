import { useEffect, useState, type FormEvent } from 'react';

import {
  accommodationAcknowledgments, accommodationArrivalWindows, accommodationCheckInDate, accommodationConsentVersion,
  accommodationReceipt, accommodationRules, isAccommodationArrivalWindow, outstationOnlyMessage,
} from '../../../../../shared/accommodation';
import ActionDialog from '../ActionDialog';

type Status = 'pending' | 'approved' | 'on_hold';
interface Member {
  id: string;
  name: string;
}

interface StayDetails {
  members: Member[];
  contactName: string;
  arrivalWindow: keyof typeof accommodationArrivalWindows | null;
  needs: string | null;
  college?: string;
  boys?: number;
  girls?: number;
}

interface AccommodationRequest {
  team_id: string;
  origin: string;
  places: number;
  status: Status;
  details?: StayDetails | null;
  contact_phone?: string | null;
  consent?: { participantName: string; acceptedAt: string } | null;
  teams?: { team_name: string; public_id: string };
}
interface RequestState {
  eligible: boolean;
  teamName: string;
  roster: (Member & { isCaptain: boolean })[];
  request: AccommodationRequest | null;
}
interface Props { apiBase: string; token: string }

const loadError = 'Unable to load accommodation requests. Please try again.';

const statusLabels: Record<Status, string> = {
  pending: 'Awaiting review',
  approved: 'Approved',
  on_hold: 'On hold',
};

function isMember(value: unknown): value is Member {
  if (!value || typeof value !== 'object') return false;
  const member = value as Partial<Member>;
  return typeof member.id === 'string' && typeof member.name === 'string';
}

function isAccommodationRequest(value: unknown): value is AccommodationRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as Partial<AccommodationRequest>;
  return typeof request.team_id === 'string'
    && typeof request.origin === 'string'
    && Number.isSafeInteger(request.places)
    && (request.contact_phone == null || typeof request.contact_phone === 'string')
    && (request.consent == null || (typeof request.consent.participantName === 'string'
      && typeof request.consent.acceptedAt === 'string'))
    && (request.details == null || (typeof request.details === 'object'
      && Array.isArray(request.details.members) && request.details.members.every(isMember)
      && (request.details.college == null || typeof request.details.college === 'string')
      && (request.details.boys == null || Number.isSafeInteger(request.details.boys))
      && (request.details.girls == null || Number.isSafeInteger(request.details.girls))
      && typeof request.details.contactName === 'string'
      && (request.details.needs === null || typeof request.details.needs === 'string')
      && (request.details.arrivalWindow === null || isAccommodationArrivalWindow(request.details.arrivalWindow))))
    && (request.teams == null || (typeof request.teams === 'object'
      && typeof request.teams.team_name === 'string'
      && (request.contact_phone == null || typeof request.contact_phone === 'string')
    && (request.details == null || (typeof request.details === 'object'
      && Array.isArray(request.details.members) && request.details.members.every(isMember)
      && typeof request.details.contactName === 'string'
      && (request.details.needs === null || typeof request.details.needs === 'string')
      && (request.details.arrivalWindow === null || isAccommodationArrivalWindow(request.details.arrivalWindow))))
    && (request.teams.public_id == null || typeof request.teams.public_id === 'string')))
    && (request.status === 'pending' || request.status === 'approved' || request.status === 'on_hold');
}

async function accommodationApi<T>(url: string, token: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success !== true) {
    throw new Error(typeof data?.error === 'string' ? data.error : loadError);
  }
  return data;
}

function AccommodationDetails({ request }: { request: AccommodationRequest }) {
  const { details } = request;
  if (!details) return null;

  return (
    <dl className="accommodation-details">
      <div><dt>Check-in date</dt><dd>{accommodationCheckInDate}</dd></div>
      {details.college && <div><dt>College</dt><dd>{details.college}</dd></div>}
      {details.boys != null && details.girls != null && (
        <div><dt>Rest room places</dt><dd>{details.boys} boys · {details.girls} girls</dd></div>
      )}
      {request.consent && <div><dt>Acknowledged by</dt><dd>{request.consent.participantName}</dd></div>}
      <div><dt>Members needing accommodation</dt><dd>{details.members.map(({ name }) => name).join(', ')}</dd></div>
      <div><dt>On-site contact</dt><dd>{details.contactName}{request.contact_phone && <> · <a href={`tel:${request.contact_phone}`}>{request.contact_phone}</a></>}</dd></div>
      {details.arrivalWindow && <div><dt>Expected arrival</dt><dd>{accommodationArrivalWindows[details.arrivalWindow]} IST</dd></div>}
      {details.needs && <div><dt>Accessibility or rooming needs</dt><dd>{details.needs}</dd></div>}
    </dl>
  );
}

export function SquadAccommodation({ apiBase, token }: Props) {
  const [state, setState] = useState<RequestState | null>(null);
  const [outstation, setOutstation] = useState('');
  const [college, setCollege] = useState('');
  const [origin, setOrigin] = useState('');
  const [boys, setBoys] = useState('');
  const [girls, setGirls] = useState('');
  const [minors, setMinors] = useState('');
  const [guardianPermission, setGuardianPermission] = useState(false);
  const [acknowledgments, setAcknowledgments] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [contactId, setContactId] = useState('');
  const [checkInDate, setCheckInDate] = useState('');
  const [arrivalWindow, setArrivalWindow] = useState('');
  const [needs, setNeeds] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const url = `${apiBase}/api/squad/accommodation`;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setState(null);
    setConsentOpen(false);
    void accommodationApi<RequestState>(url, token, { signal: controller.signal })
      .then((data) => {
        if (typeof data.teamName !== 'string' || typeof data.eligible !== 'boolean' || !Array.isArray(data.roster) || !data.roster.every(isMember)
          || (data.request !== null && !isAccommodationRequest(data.request))) {
          throw new Error(loadError);
        }
        if (!controller.signal.aborted) {
          setState(data);
          setMemberIds([]);
          setContactId(data.roster.find((member) => member.isCaptain)?.id ?? '');
        }
      })
      .catch((error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [url, token]);

  const countsMatch = boys !== '' && girls !== '' && Number(boys) + Number(girls) === memberIds.length;
  const canReview = outstation === 'yes' && Boolean(college.trim() && origin.trim() && contactId && memberIds.length)
    && countsMatch && checkInDate === accommodationCheckInDate;
  const canSubmit = canReview && minors !== '' && (minors === 'no' || guardianPermission)
    && Object.keys(accommodationAcknowledgments).every((key) => acknowledgments[key] === true);

  function reviewConsent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canReview) return;
    setAcknowledgments({});
    setMinors('');
    setGuardianPermission(false);
    setError('');
    setConsentOpen(true);
  }

  function closeConsent() {
    setError('');
    setConsentOpen(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state?.eligible || !consentOpen || !canSubmit || saving) return;
    setSaving(true);
    setError('');
    try {
      const { request } = await accommodationApi<{ request: AccommodationRequest }>(url, token, {
        method: 'POST',
        body: JSON.stringify({
          outstation: true, college, origin, memberIds, contactId, arrivalWindow: arrivalWindow || null, needs,
          boys: Number(boys), girls: Number(girls), hasMinors: minors === 'yes', guardianPermission,
          consentVersion: accommodationConsentVersion, acknowledgments,
        }),
      });
      if (!isAccommodationRequest(request)) throw new Error(loadError);
      setState({ ...state, request });
      setSubmitted(true);
      setConsentOpen(false);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-panel accommodation-panel" aria-labelledby="squad-accommodation-title">
      <h2 id="squad-accommodation-title" className="dashboard-panel-title">Accommodation</h2>
      <p className="dashboard-panel-copy">Outstation participants can submit one request per paid squad.</p>
      {error && !consentOpen && <p role="alert" className="dashboard-alert">{error}</p>}
      {!state && !error && <p role="status">Checking accommodation eligibility…</p>}
      {state?.request ? (
        <>
          {submitted && <p role="status">{accommodationReceipt}</p>}
          <p className="accommodation-status" role="status">
            <strong>{statusLabels[state.request.status]}</strong>
            <span>{state.request.places} {state.request.places === 1 ? 'place' : 'places'} · {state.request.origin}</span>
          </p>
          <AccommodationDetails request={state.request} />
        </>
      ) : state && !state.eligible ? (
        <p>Complete your squad payment to request accommodation.</p>
      ) : state?.eligible && state.roster.length > 0 && (
        <form className="accommodation-form" onSubmit={reviewConsent}>
          <div className="accommodation-layout">
            <label className="dashboard-field">
              <span>Team name</span>
              <input className="dashboard-control" value={state.teamName} readOnly />
            </label>
            <label className="dashboard-field">
              <span>Is your team travelling from out of town?</span>
              <select className="dashboard-control" value={outstation} onChange={(event) => {
                setOutstation(event.target.value);
                setAcknowledgments({});
                setGuardianPermission(false);
              }} required>
                <option value="">Select an option</option>
                <option value="yes">Yes, we are an outstation team</option>
                <option value="no">No, we are a local team</option>
              </select>
            </label>
          </div>
          {outstation === 'no' && <p role="status">{outstationOnlyMessage}</p>}
          {outstation === 'yes' && <>
            <div className="accommodation-layout">
              <fieldset className="accommodation-roster">
                <legend>Members needing accommodation</legend>
                <p className="accommodation-help">Select everyone in your squad who needs a place to stay.</p>
                <div className="accommodation-roster-list">
                  {state.roster.map((member) => (
                    <label className="accommodation-member" key={member.id}>
                      <input type="checkbox" checked={memberIds.includes(member.id)} onChange={(event) => {
                        const checked = event.target.checked;
                        setMemberIds((current) => checked ? [...current, member.id] : current.filter((id) => id !== member.id));
                      }} />
                      <span>{member.name}</span>
                      {member.isCaptain && <small aria-hidden="true">Captain</small>}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="accommodation-travel">
                <h3>Travel and contact</h3>
                <label className="dashboard-field">
                  <span>College</span>
                  <input className="dashboard-control" value={college} onChange={(event) => setCollege(event.target.value)}
                    maxLength={160} placeholder="e.g. Chalapathi University" required />
                </label>
                <label className="dashboard-field">
                  <span>City travelling from</span>
                  <input className="dashboard-control" value={origin} onChange={(event) => setOrigin(event.target.value)}
                    maxLength={120} placeholder="e.g. Hyderabad" required />
                </label>
                <label className="dashboard-field">
                  <span>On-site contact</span>
                  <select className="dashboard-control" value={contactId} onChange={(event) => setContactId(event.target.value)}
                    aria-describedby="accommodation-contact-help" required>
                    <option value="" disabled>Select a squad member</option>
                    {state.roster.map((member) => (
                      <option key={member.id} value={member.id}>{member.name}{member.isCaptain ? ' (captain)' : ''}</option>
                    ))}
                  </select>
                </label>
                <p className="accommodation-help" id="accommodation-contact-help">Organizers will use this member’s registered phone number.</p>
              </div>
            </div>

            <fieldset className="accommodation-roster">
              <legend>Rest room places</legend>
              <p className="accommodation-help" id="accommodation-count-help">The total must match the number of selected squad members.</p>
              <div className="accommodation-layout accommodation-counts">
                <label className="dashboard-field">
                  <span>Boys needing rest rooms</span>
                  <input className="dashboard-control" type="number" min="0" max={memberIds.length} step="1"
                    value={boys} onChange={(event) => setBoys(event.target.value)} placeholder="Enter count"
                    aria-describedby="accommodation-count-help" required />
                </label>
                <label className="dashboard-field">
                  <span>Girls needing rest rooms</span>
                  <input className="dashboard-control" type="number" min="0" max={memberIds.length} step="1"
                    value={girls} onChange={(event) => setGirls(event.target.value)} placeholder="Enter count"
                    aria-describedby="accommodation-count-help" required />
                </label>
              </div>
            </fieldset>

            <div className="accommodation-optional">
              <label className="dashboard-field">
                <span>Check-in date</span>
                <select className="dashboard-control" value={checkInDate} onChange={(event) => setCheckInDate(event.target.value)} required>
                  <option value="">Select check-in date</option>
                  <option value={accommodationCheckInDate}>{accommodationCheckInDate}</option>
                </select>
              </label>
              <label className="dashboard-field">
                <span>Expected arrival time (IST) <em>Optional</em></span>
                <select className="dashboard-control" value={arrivalWindow} onChange={(event) => setArrivalWindow(event.target.value)}>
                  <option value="">Select a time window</option>
                  {Object.entries(accommodationArrivalWindows).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="dashboard-field dashboard-field-wide">
                <span>Accessibility or rooming needs <em>Optional</em></span>
                <textarea className="dashboard-control" value={needs} onChange={(event) => setNeeds(event.target.value)}
                  maxLength={500} rows={3} placeholder="Describe any arrangements you need." aria-describedby="accommodation-needs-help" />
                <small className="accommodation-help" id="accommodation-needs-help">Please leave out medical details.</small>
              </label>
            </div>

            <div className="accommodation-submit">
              <p aria-live="polite"><strong>{memberIds.length}</strong> {memberIds.length === 1 ? 'place' : 'places'} requested</p>
              <button type="submit" className="btn-builder-orange" disabled={!canReview}>
                Review and agree
              </button>
            </div>
          </>}
        </form>
      )}
      {consentOpen && (
        <ActionDialog title="Accommodation consent" description="Review the rest room rules before sending your request."
          busy={saving} onClose={closeConsent}>
          <form className="accommodation-consent" onSubmit={submit}>
            <h3>Rest room rules</h3>
            <ul>{accommodationRules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
            <fieldset className="accommodation-roster">
              <legend>Required acknowledgments</legend>
              <div className="accommodation-roster-list">
                {Object.entries(accommodationAcknowledgments).map(([key, label]) => (
                  <label className="accommodation-member" key={key}>
                    <input type="checkbox" checked={acknowledgments[key] === true} required onChange={(event) => {
                      const checked = event.target.checked;
                      setAcknowledgments((current) => ({ ...current, [key]: checked }));
                    }} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="dashboard-field">
              <span>Are any participants in this request under 18?</span>
              <select className="dashboard-control" value={minors} onChange={(event) => {
                setMinors(event.target.value);
                setGuardianPermission(false);
              }} required>
                <option value="">Select an option</option>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>
            {minors === 'yes' && (
              <label className="accommodation-member">
                <input type="checkbox" checked={guardianPermission} required
                  onChange={(event) => setGuardianPermission(event.target.checked)} />
                <span>I confirm that a parent or legal guardian has given permission for each participant under 18 to use the rest rooms.</span>
              </label>
            )}
            {error && <p role="alert" className="dashboard-alert">{error}</p>}
            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={saving} onClick={closeConsent}>Back to request</button>
              <button type="submit" className="btn-builder-orange" disabled={saving || !canSubmit}>
                {saving ? 'Submitting…' : 'Request accommodation'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}
    </section>
  );
}

export function AdminAccommodation({ apiBase, token }: Props) {
  const [requests, setRequests] = useState<AccommodationRequest[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = `${apiBase}/api/admin/accommodation`;

  async function load(signal?: AbortSignal) {
    setError('');
    try {
      const data = await accommodationApi<{ requests: AccommodationRequest[] }>(url, token, { signal });
      if (!Array.isArray(data.requests) || !data.requests.every(isAccommodationRequest)) {
        throw new Error(loadError);
      }
      if (!signal?.aborted) setRequests(data.requests);
    } catch (error) {
      if (!signal?.aborted) setError((error as Error).message);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [url, token]);

  async function review(request: AccommodationRequest, status: 'approved' | 'on_hold') {
    setBusy(true);
    setError('');
    try {
      const data = await accommodationApi<{ request: AccommodationRequest }>(`${url}/${request.team_id}`, token, {
        method: 'PATCH', body: JSON.stringify({ status, expectedStatus: request.status }),
      });
      if (!isAccommodationRequest(data.request)) throw new Error(loadError);
      setRequests((current) => current?.map((row) => row.team_id === request.team_id ? data.request : row) ?? null);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="dashboard-panel">
      <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void load()}>Refresh requests</button>
      {error && <p role="alert" className="dashboard-alert">{error}</p>}
      {!requests && !error && <p role="status">Loading requests…</p>}
      {requests?.length === 0 && <p>No accommodation requests yet.</p>}
      {requests?.map((request) => (
        <article key={request.team_id} className="dashboard-panel">
          <h3 className="dashboard-panel-title">{request.teams?.team_name || 'Squad'} {request.teams?.public_id && <small>{request.teams.public_id}</small>}</h3>
          <p className="dashboard-panel-copy">{request.origin} · {request.places} place(s)</p>
          <p role="status"><strong>{statusLabels[request.status]}</strong></p>
          <AccommodationDetails request={request} />
          <div className="dashboard-form-actions">
            {request.status !== 'approved' && (
              <button type="button" className="btn-builder-orange" disabled={busy} onClick={() => void review(request, 'approved')}>Approve</button>
            )}
            {request.status !== 'on_hold' && (
              <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void review(request, 'on_hold')}>Put on hold</button>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
