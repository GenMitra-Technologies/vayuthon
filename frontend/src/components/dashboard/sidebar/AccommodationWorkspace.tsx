import DashboardLoader from '../DashboardLoader';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';

import {
  accommodationAcknowledgments, accommodationArrivalWindows, accommodationCheckInDate, accommodationConsentVersion,
  accommodationReceipt, accommodationRemarkMaxLength, accommodationRules, isAccommodationArrivalWindow, outstationOnlyMessage,
} from '../../../../../shared/accommodation';
import ActionDialog from '../ActionDialog';
import AdminRequestWindow from './admin/AdminRequestWindow';
import './accommodation-remarks.css';

type Status = 'pending' | 'approved' | 'on_hold' | 'rejected' | 'cancelled';
const isClosedRequest = (status: Status) => status === 'rejected' || status === 'cancelled';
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
  request_revision?: number;
  decision_reason?: string | null;
  guest_change_pending?: boolean;
  guest_change_outcome?: { status: 'accepted' | 'declined'; reason?: string } | null;
  pending_guest_change?: { memberNames: string[]; consent: { boys: number; girls: number } } | null;
  captain_remark?: string | null;
  captain_remark_revision?: number;
  contact_phone?: string | null;
  consent?: { participantName: string; acceptedAt: string } | null;
  teams?: { team_name: string; public_id: string };
}
const hasPendingGuestChange = (request: AccommodationRequest) =>
  !isClosedRequest(request.status) && request.pending_guest_change != null;

interface RequestState {
  requestsOpen?: boolean;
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
  rejected: 'Rejected',
  cancelled: 'Cancelled',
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
    && (request.captain_remark == null || typeof request.captain_remark === 'string')
    && (request.captain_remark_revision === undefined || (Number.isSafeInteger(request.captain_remark_revision) && request.captain_remark_revision >= 0))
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
    && typeof request.status === 'string' && Object.hasOwn(statusLabels, request.status);
}

class AccommodationApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function accommodationApi<T>(url: string, token: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success !== true) {
    throw new AccommodationApiError(typeof data?.error === 'string' ? data.error : loadError, response.status);
  }
  return data;
}

function roomCounts(request: AccommodationRequest) {
  const { boys, girls } = request.details ?? {};
  if (typeof boys !== 'number' || typeof girls !== 'number'
    || !Number.isSafeInteger(boys) || !Number.isSafeInteger(girls)
    || boys < 0 || girls < 0 || boys + girls !== request.places) return null;
  return { boys, girls };
}

function AccommodationHeadcounts({ requests }: { requests: AccommodationRequest[] }) {
  const totals = requests.reduce((total, request) => {
    const split = roomCounts(request);
    if (split) {
      total.boys += split.boys;
      total.girls += split.girls;
      total.recorded += 1;
    } else {
      total.unrecorded += request.places;
    }
    return total;
  }, { boys: 0, girls: 0, recorded: 0, unrecorded: 0 });
  const countsAvailable = totals.recorded > 0 || requests.length === 0;

  return (
    <section className="accommodation-headcounts" aria-labelledby="accommodation-headcounts-title">
      <h4 id="accommodation-headcounts-title" className="dash-panel-title">Accommodation headcount</h4>
      <p className="dashboard-panel-copy">Totals for all requests matching the search and status filters.</p>
      <dl>
        <div><dt>Boys</dt><dd>{countsAvailable ? totals.boys : 'Not recorded'}</dd></div>
        <div><dt>Girls</dt><dd>{countsAvailable ? totals.girls : 'Not recorded'}</dd></div>
        {totals.unrecorded > 0 && <div><dt>Places without a breakdown</dt><dd>{totals.unrecorded}</dd></div>}
      </dl>
    </section>
  );
}

function RequestStatus({ status }: { status: Status }) {
  const tone = status === 'approved' ? ' dashboard-status-success' : status === 'on_hold' ? ' accommodation-on-hold' : '';
  return <span role="status" className={`dashboard-status-pill${tone}`}>{statusLabels[status]}</span>;
}

function AccommodationDetails({ request }: { request: AccommodationRequest }) {
  const { details } = request;

  return (
    <div className="accommodation-summary">
      <div className="accommodation-summary-section">
        <h3 className="dash-panel-title">Stay details</h3>
        <dl className="accommodation-facts">
          <div><dt>Check-in date</dt><dd>{accommodationCheckInDate}</dd></div>
          {details?.arrivalWindow && <div><dt>Expected arrival</dt><dd>{accommodationArrivalWindows[details.arrivalWindow]} IST</dd></div>}
          <div><dt>Travelling from</dt><dd>{request.origin}</dd></div>
          {details?.college && <div><dt>College</dt><dd>{details.college}</dd></div>}
          {details && (
            <div>
              <dt>On-site contact</dt>
              <dd>{details.contactName}{request.contact_phone && <> · <a href={`tel:${request.contact_phone}`}>{request.contact_phone}</a></>}</dd>
            </div>
          )}
          {request.consent && <div><dt>Acknowledged by</dt><dd>{request.consent.participantName}</dd></div>}
        </dl>
      </div>

      <div className="accommodation-summary-section">
        <div className="team-roster-heading">
          <h3>Requested places</h3>
          <span className="team-roster-capacity">{request.places} {request.places === 1 ? 'place' : 'places'}</span>
        </div>
        {details?.boys != null && details.girls != null && (
          <p className="dashboard-panel-copy accommodation-room-count">{details.boys} boys · {details.girls} girls</p>
        )}
        {details && details.members.length > 0 && (
          <ul className="team-details-roster accommodation-summary-roster" aria-label="Members needing accommodation">
            {details.members.map((member) => (
              <li key={member.id} className="team-details-member">{member.name}</li>
            ))}
          </ul>
        )}
      </div>

      {details?.needs && (
        <div className="accommodation-summary-section accommodation-notes">
          <h3 className="dash-panel-title">Accessibility or rooming needs</h3>
          <p>{details.needs}</p>
        </div>
      )}
    </div>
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
  const [changingGuests, setChangingGuests] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [reviewAttempted, setReviewAttempted] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [contactId, setContactId] = useState('');
  const [checkInDate, setCheckInDate] = useState('');
  const [arrivalWindow, setArrivalWindow] = useState('');
  const [needs, setNeeds] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const url = `${apiBase}/api/squad/accommodation`;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setState(null);
    setChangingGuests(false);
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
  }, [url, token, loadAttempt]);

  const boysCount = Number(boys);
  const girlsCount = Number(girls);
  const validBoys = boys !== '' && Number.isSafeInteger(boysCount) && boysCount >= 0;
  const validGirls = girls !== '' && Number.isSafeInteger(girlsCount) && girlsCount >= 0;
  const fieldErrors = {
    members: memberIds.length ? '' : 'Select at least one squad member who needs accommodation.',
    college: college.trim() && college.trim().length <= 160 ? '' : 'Enter a college name of 1 to 160 characters.',
    city: origin.trim() && origin.trim().length <= 120 ? '' : 'Enter a travel city of 1 to 120 characters.',
    contact: state?.roster.some((member) => member.id === contactId) ? '' : 'Select an on-site contact from your squad.',
    boys: validBoys ? '' : 'Enter a whole number of boys, including 0 if none.',
    girls: validGirls ? '' : 'Enter a whole number of girls, including 0 if none.',
    counts: validBoys && validGirls && boysCount + girlsCount !== memberIds.length
      ? `Room counts must add up to the number of selected members (${memberIds.length}).` : '',
    date: checkInDate === accommodationCheckInDate ? '' : 'Select the check-in date.',
    arrival: !arrivalWindow || arrivalWindow === 'after_18' ? '' : 'Select the after 6 PM arrival window.',
    needs: needs.trim().length <= 500 ? '' : 'Keep accessibility or rooming needs to 500 characters or fewer.',
  };
  const reviewErrors = Object.values(fieldErrors).filter(Boolean);
  const canReview = outstation === 'yes' && reviewErrors.length === 0;
  const canSubmit = canReview && minors !== '' && (minors === 'no' || guardianPermission)
    && Object.keys(accommodationAcknowledgments).every((key) => acknowledgments[key] === true);

  function reviewConsent(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setReviewAttempted(true);
    if (!canReview) return;
    setReviewAttempted(false);
    setAcknowledgments({});
    setMinors('');
    setGuardianPermission(false);
    setError('');
    setConsentOpen(true);
  }

  function startGuestChange(request: AccommodationRequest) {
    const details = request.details;
    setError(''); setSubmitted(false); setReviewAttempted(false);
    setOutstation('yes');
    setCollege(details?.college ?? ''); setOrigin(request.origin);
    setBoys(details?.boys == null ? '' : String(details.boys));
    setGirls(details?.girls == null ? '' : String(details.girls));
    setMemberIds((details?.members ?? []).map(({ id }) => id)
      .filter(id => state?.roster.some(member => member.id === id)));
    setArrivalWindow(details?.arrivalWindow === 'after_18' ? 'after_18' : '');
    setCheckInDate(accommodationCheckInDate); setNeeds(details?.needs ?? '');
    setChangingGuests(true);
  }

  function closeConsent() {
    setError('');
    setConsentOpen(false);
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state?.eligible || !consentOpen || !canSubmit || saving) return;
    setSaving(true);
    setError('');
    try {
      const { request } = await accommodationApi<{ request: AccommodationRequest }>(url, token, {
        method: 'POST',
        body: JSON.stringify({
          outstation: true, college, origin, memberIds, contactId, arrivalWindow: arrivalWindow || null, needs,
          boys: boysCount, girls: girlsCount, checkInDate, hasMinors: minors === 'yes', guardianPermission,
          consentVersion: accommodationConsentVersion, acknowledgments,
          ...(changingGuests ? { guestChange: true, expectedRevision: state.request?.request_revision } : {}),
        }),
      });
      if (!isAccommodationRequest(request)) throw new Error(loadError);
      setState({ ...state, request });
      setSubmitted(!changingGuests);
      setChangingGuests(false);
      setConsentOpen(false);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-panel accommodation-panel" aria-labelledby="squad-accommodation-title">
      <div className="accommodation-summary-header">
        <h2 id="squad-accommodation-title" className="dashboard-panel-title">Accommodation</h2>
        {state?.request && <RequestStatus status={state.request.status} />}
      </div>
      {!state?.request && state?.requestsOpen !== false && <p className="dashboard-panel-copy">Outstation participants can submit one request per paid squad.</p>}
      {error && !consentOpen && <p role="alert" className="dashboard-alert">{error}</p>}
      {!state && error && <button type="button" className="btn-builder-white" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry loading accommodation</button>}
      {!state && !error && <p role="status">Checking accommodation eligibility…</p>}
      {state?.request && !changingGuests ? (
        <>
          {submitted && <p className="payment-workspace-message is-success" role="status">{accommodationReceipt}</p>}
          {state.request.captain_remark && (
            <section className="accommodation-summary-section accommodation-notes accommodation-remark" aria-label="Remark from organizers">
              <h3 className="dash-panel-title">Remark from organizers</h3>
              <p>{state.request.captain_remark}</p>
            </section>
          )}
          {state.request.decision_reason && <p className="dashboard-alert">Reason: {state.request.decision_reason}</p>}
          {state.request.guest_change_pending ? <p role="status">Guest change awaiting review. Your existing request is unchanged.</p>
            : state.request.guest_change_outcome && <p role="status">Guest change {state.request.guest_change_outcome.status === 'accepted' ? 'approved' : 'declined'}{state.request.guest_change_outcome.reason ? ': ' + state.request.guest_change_outcome.reason : '.'}</p>}
          <AccommodationDetails request={state.request} />
          <div className="accommodation-summary-footer">
            {state.eligible && state.requestsOpen !== false && state.request.request_revision !== undefined && !isClosedRequest(state.request.status) && !state.request.guest_change_pending && (
              <button type="button" className="btn-builder-orange" onClick={() => state.request && startGuestChange(state.request)}>Request guest change</button>
            )}
            <a className="btn-builder-white" href="/accommodation/#stay-rules">View stay rules</a>
          </div>
        </>
      ) : state?.requestsOpen === false ? (
        <p className="dashboard-panel-copy">Accommodation requests are closed.</p>
      ) : state && !state.eligible ? (
        <p>Complete your squad payment to request accommodation.</p>
      ) : state?.eligible && state.roster.length > 0 && (
        <form className="accommodation-form" onSubmit={reviewConsent} noValidate data-form-validation="custom">
          {changingGuests && <div className="dashboard-form-actions">
            <p className="dashboard-panel-copy">Add or remove guests below. Your existing request stays in place until staff approve the change.</p>
            <button type="button" className="btn-builder-white" onClick={() => { setChangingGuests(false); setError(''); }}>Back to accommodation</button>
          </div>}
          <div className="accommodation-layout">
            <label className="dashboard-field">
              <span>Team name</span>
              <input className="dashboard-control" value={state.teamName} readOnly />
            </label>
            <label className="dashboard-field">
              <span>Is your team travelling from out of town?</span>
              <select className="dashboard-control" value={outstation} onChange={(event) => {
                setOutstation(event.target.value);
                setReviewAttempted(false);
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
                  <input className="dashboard-control" value={college} aria-invalid={reviewAttempted && Boolean(fieldErrors.college)} onChange={(event) => setCollege(event.target.value)}
                    maxLength={160} placeholder="e.g. Chalapathi University" required />
                </label>
                <label className="dashboard-field">
                  <span>City travelling from</span>
                  <input className="dashboard-control" value={origin} aria-invalid={reviewAttempted && Boolean(fieldErrors.city)} onChange={(event) => setOrigin(event.target.value)}
                    maxLength={120} placeholder="e.g. Hyderabad" required />
                </label>
                <label className="dashboard-field">
                  <span>On-site contact</span>
                  <select className="dashboard-control" value={contactId} aria-invalid={reviewAttempted && Boolean(fieldErrors.contact)} onChange={(event) => setContactId(event.target.value)}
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
                    value={boys} aria-invalid={reviewAttempted && Boolean(fieldErrors.boys || fieldErrors.counts)} onChange={(event) => setBoys(event.target.value)} placeholder="Enter count"
                    aria-describedby="accommodation-count-help" required />
                </label>
                <label className="dashboard-field">
                  <span>Girls needing rest rooms</span>
                  <input className="dashboard-control" type="number" min="0" max={memberIds.length} step="1"
                    value={girls} aria-invalid={reviewAttempted && Boolean(fieldErrors.girls || fieldErrors.counts)} onChange={(event) => setGirls(event.target.value)} placeholder="Enter count"
                    aria-describedby="accommodation-count-help" required />
                </label>
              </div>
            </fieldset>

            <div className="accommodation-optional">
              <label className="dashboard-field">
                <span>Check-in date</span>
                <select className="dashboard-control" value={checkInDate} aria-invalid={reviewAttempted && Boolean(fieldErrors.date)} onChange={(event) => setCheckInDate(event.target.value)} required>
                  <option value="">Select check-in date</option>
                  <option value={accommodationCheckInDate}>{accommodationCheckInDate}</option>
                </select>
              </label>
              <label className="dashboard-field">
                <span>Expected arrival time (IST) <em>Optional</em></span>
                <select className="dashboard-control" value={arrivalWindow} aria-invalid={reviewAttempted && Boolean(fieldErrors.arrival)} onChange={(event) => setArrivalWindow(event.target.value)}>
                  <option value="">Select a time window</option>
                  <option value="after_18">{accommodationArrivalWindows.after_18}</option>
                </select>
              </label>
              <label className="dashboard-field dashboard-field-wide">
                <span>Accessibility or rooming needs <em>Optional</em></span>
                <textarea className="dashboard-control" value={needs} aria-invalid={reviewAttempted && Boolean(fieldErrors.needs)} onChange={(event) => setNeeds(event.target.value)}
                  maxLength={500} rows={3} placeholder="Describe any arrangements you need." aria-describedby="accommodation-needs-help" />
                <small className="accommodation-help" id="accommodation-needs-help">Please leave out medical details.</small>
              </label>
            </div>

            {reviewAttempted && reviewErrors.length > 0 && (
              <div className="dashboard-alert accommodation-form-errors" role="alert">
                <strong>Check your request details</strong>
                <ul>{reviewErrors.map((message) => <li key={message}>{message}</li>)}</ul>
              </div>
            )}
            <div className="accommodation-submit">
              <p aria-live="polite"><strong>{memberIds.length}</strong> {memberIds.length === 1 ? 'place' : 'places'} requested</p>
              <button type="submit" className="btn-builder-orange">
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
                {saving ? 'Submitting…' : changingGuests ? 'Send guest change request' : 'Request accommodation'}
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
  const [remarkDraft, setRemarkDraft] = useState<{ text: string; revision: number } | null>(null);
  const [remarkConflict, setRemarkConflict] = useState(false);
  const [remarkNotice, setRemarkNotice] = useState('');
  const remarkInput = useRef<HTMLTextAreaElement>(null);
  const remarkButton = useRef<HTMLButtonElement>(null);
  const restoreRemarkFocus = useRef(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const url = `${apiBase}/api/admin/accommodation`;

  async function load(signal?: AbortSignal) {
    setError('');
    setLoading(true);
    try {
      const data = await accommodationApi<{ requests: AccommodationRequest[] }>(url, token, { signal });
      if (!Array.isArray(data.requests) || !data.requests.every(isAccommodationRequest)) {
        throw new Error(loadError);
      }
      if (!signal?.aborted) {
        setRequests(data.requests);
        return data.requests;
      }
    } catch (error) {
      if (!signal?.aborted) setError((error as Error).message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [url, token]);

  const editingRemark = remarkDraft !== null;
  useEffect(() => {
    if (editingRemark) remarkInput.current?.focus();
    else if (restoreRemarkFocus.current) {
      restoreRemarkFocus.current = false;
      remarkButton.current?.focus();
    }
  }, [editingRemark]);

  async function saveRemark(event: SubmitEvent<HTMLFormElement>, request: AccommodationRequest) {
    event.preventDefault();
    if (!remarkDraft || !remarkDraft.text.trim() || busy || remarkConflict) return;
    const remark = remarkDraft.text.trim();
    setBusy(true);
    setError('');
    setRemarkNotice('');
    try {
      const data = await accommodationApi<{ request: AccommodationRequest }>(`${url}/${encodeURIComponent(request.team_id)}/remark`, token, {
        method: 'PATCH', body: JSON.stringify({ remark, expectedRevision: remarkDraft.revision }),
      });
      if (!isAccommodationRequest(data.request) || data.request.team_id !== request.team_id
        || data.request.captain_remark !== remark || data.request.captain_remark_revision !== remarkDraft.revision + 1) {
        throw new Error('Could not confirm that the remark was saved. Your draft is still here.');
      }
      setRequests((current) => current?.map((row) => row.team_id === request.team_id ? data.request : row) ?? null);
      restoreRemarkFocus.current = true;
      setRemarkDraft(null);
      setRemarkNotice('Remark saved.');
    } catch (error) {
      if (error instanceof AccommodationApiError && error.status === 409) setRemarkConflict(true);
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function reloadRemark(teamId: string) {
    setBusy(true);
    try {
      const status = (await load())?.find((row) => row.team_id === teamId);
      if (!status) return;
      setRemarkDraft((current) => current && { ...current, revision: status.captain_remark_revision ?? 0 });
      setRemarkConflict(false);
      setRemarkNotice('Latest remark loaded. Check it before saving your draft.');
    } finally {
      setBusy(false);
    }
  }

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

  const pageSize = 10;
  const query = search.trim().toLowerCase();
  const matches = (requests ?? []).filter((request) =>
    (statusFilter === 'all' || (statusFilter === 'guest_changes' ? hasPendingGuestChange(request) : request.status === statusFilter))
    && [request.teams?.team_name, request.teams?.public_id ?? request.team_id, request.origin, request.details?.college]
      .some((value) => value?.toLowerCase().includes(query)));
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const visible = matches.slice(start, start + pageSize);
  const selected = requests?.find((request) => request.team_id === selectedId);
  const counts = (requests ?? []).reduce((totals, request) => {
    totals[request.status] += 1;
    if (hasPendingGuestChange(request)) totals.guestChanges += 1;
    return totals;
  }, { pending: 0, approved: 0, on_hold: 0, rejected: 0, cancelled: 0, guestChanges: 0 });

  return (
    <section className="dashboard-panel" aria-label="Accommodation request queue">
      <div className="accommodation-summary-header accommodation-queue-header">
        <h3 className="dashboard-panel-title">Request queue</h3>
        <div className="accommodation-queue-actions" role="group" aria-label="Request queue actions">
          <AdminRequestWindow apiBase={apiBase} token={token} kind="accommodation" />
          <button type="button" className="btn-builder-white" disabled={loading || busy} onClick={() => void load()}>Refresh requests</button>
        </div>
      </div>
      {error && !selected && <p role="alert" className="dashboard-alert">{error}</p>}
      {!requests && loading && <DashboardLoader>Loading requests…</DashboardLoader>}
      {requests && (
        <>
          <div className="dashboard-queue-filters">
            <label>
              Search requests
              <input type="search" className="dashboard-control" placeholder="Squad, ID, college, or city" value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </label>
            <label>
              Status
              <select className="dashboard-control" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}>
                <option value="all">All requests ({requests.length})</option>
                <option value="pending">Awaiting review ({counts.pending})</option>
                <option value="guest_changes">Guest changes ({counts.guestChanges})</option>
                <option value="approved">Approved ({counts.approved})</option>
                <option value="on_hold">On hold ({counts.on_hold})</option>
                <option value="rejected">Rejected ({counts.rejected})</option>
                <option value="cancelled">Cancelled ({counts.cancelled})</option>
              </select>
            </label>
          </div>
          <AccommodationHeadcounts requests={matches.filter(request => !isClosedRequest(request.status))} />
          {!matches.length ? (
            <p className="dashboard-panel-copy">{requests.length ? 'No requests match your filters.' : 'No accommodation requests yet.'}</p>
          ) : (
            <>
              <div className="dashboard-table-scroll" role="region" aria-label="Accommodation requests" tabIndex={0}>
                <table className="dashboard-table">
                  <thead>
                    <tr><th scope="col">Squad</th><th scope="col">Travel city</th><th scope="col">Places</th><th scope="col">Status</th><th scope="col">Action</th></tr>
                  </thead>
                  <tbody>
                    {visible.map((request) => {
                      const name = request.teams?.team_name || 'Squad';
                      const split = roomCounts(request);
                      return (
                        <tr key={request.team_id}>
                          <td><strong>{name}</strong><small>{request.teams?.public_id || request.team_id}</small></td>
                          <td>{request.origin}</td>
                          <td>
                            {request.places}
                            <small className="accommodation-place-split">{split
                              ? `${split.boys} ${split.boys === 1 ? 'boy' : 'boys'} · ${split.girls} ${split.girls === 1 ? 'girl' : 'girls'}`
                              : 'Breakdown not recorded'}</small>
                          </td>
                          <td>
                            <div className="accommodation-queue-status">
                              <RequestStatus status={request.status} />
                              {hasPendingGuestChange(request) && (
                                <span className="dashboard-status-pill accommodation-on-hold">Guest change pending</span>
                              )}
                            </div>
                          </td>
                          <td><button type="button" className="btn-builder-white" aria-label={`Review ${request.teams?.team_name || request.team_id}`}
                            onClick={() => {
                              setError(''); setRemarkDraft(null); setRemarkConflict(false); setRemarkNotice(''); setSelectedId(request.team_id);
                            }}>Review</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="accommodation-queue-footer">
                <p role="status">Showing {start + 1}–{start + visible.length} of {matches.length}</p>
                {pageCount > 1 && (
                  <nav aria-label="Accommodation request pages">
                    <button type="button" className="btn-builder-white" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
                    <button type="button" className="btn-builder-white" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
                  </nav>
                )}
              </div>
            </>
          )}
        </>
      )}
      {selected && (
        <ActionDialog title={selected.teams?.team_name || 'Squad request'} description={selected.teams?.public_id}
          busy={busy} maxWidth="800px" onClose={() => { setError(''); setSelectedId(null); }}>
          <div className="accommodation-panel">
            <RequestStatus status={selected.status} />
            <AccommodationDetails request={selected} />
            <section className="accommodation-summary-section accommodation-notes accommodation-remark" aria-labelledby="captain-remark-heading">
              <h3 id="captain-remark-heading" className="dash-panel-title">Remark to captain</h3>
              <p id="captain-remark-help" className="dashboard-panel-copy">Only the squad captain who submitted the request can see this in their dashboard.</p>
              {selected.captain_remark && <p className="accommodation-remark-current">{selected.captain_remark}</p>}
              {remarkNotice && <p role="status">{remarkNotice}</p>}
              {remarkDraft ? (
                <form onSubmit={(event) => void saveRemark(event, selected)} className="accommodation-remark-editor">
                  <label className="dashboard-field">
                    {selected.captain_remark ? 'Edit remark text' : 'Enter a remark'}
                    <textarea className="dashboard-control" ref={remarkInput} rows={4} value={remarkDraft.text}
                      disabled={busy} maxLength={accommodationRemarkMaxLength} aria-describedby="captain-remark-help"
                      onChange={(event) => setRemarkDraft({ ...remarkDraft, text: event.target.value })} />
                  </label>
                  <div className="dashboard-form-actions">
                    {remarkConflict && <button type="button" className="btn-builder-white" disabled={busy}
                      onClick={() => void reloadRemark(selected.team_id)}>Refresh remark</button>}
                    <button type="button" className="btn-builder-white" disabled={busy} onClick={() => {
                      restoreRemarkFocus.current = true;
                      setRemarkDraft(null); setRemarkConflict(false); setError(''); setRemarkNotice('');
                    }}>Cancel edit</button>
                    <button type="submit" className="btn-builder-orange"
                      disabled={busy || remarkConflict || !remarkDraft.text.trim() || remarkDraft.text.trim() === selected.captain_remark}>Save remark</button>
                  </div>
                </form>
              ) : (
                <button type="button" className="btn-builder-white" ref={remarkButton} disabled={busy} onClick={() => {
                  setError(''); setRemarkNotice('');
                  setRemarkDraft({ text: selected.captain_remark ?? '', revision: selected.captain_remark_revision ?? 0 });
                }}>{selected.captain_remark ? 'Edit remark' : 'Add remark'}</button>
              )}
            </section>
            {error && <p role="alert" className="dashboard-alert">{error}</p>}
            {selected.request_revision !== undefined ? (
              <RequestManagement key={selected.team_id} request={selected} url={url} token={token}
                disabled={busy} onBusy={setBusy} onRefresh={load}
                onUpdate={request => setRequests(current => current?.map(row => row.team_id === request.team_id ? request : row) ?? null)} />
            ) : <div className="dashboard-form-actions">
              {selected.status !== 'approved' && (
                <button type="button" className="btn-builder-orange" disabled={busy} onClick={() => void review(selected, 'approved')}>Approve</button>
              )}
              {selected.status !== 'on_hold' && (
                <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void review(selected, 'on_hold')}>Put on hold</button>
              )}
            </div>}
          </div>
        </ActionDialog>
      )}
    </section>
  );
}

type ManageAction = 'edit' | 'approve' | 'hold' | 'reject' | 'cancel' | 'reopen' | 'accept_guests' | 'decline_guests';

function RequestManagement({ request, url, token, disabled, onBusy, onUpdate, onRefresh }: {
  request: AccommodationRequest; url: string; token: string; disabled: boolean;
  onBusy: (busy: boolean) => void; onUpdate: (row: AccommodationRequest) => void; onRefresh: () => Promise<unknown>;
}) {
  const [action, setAction] = useState<ManageAction | null>(null);
  const [revision, setRevision] = useState(request.request_revision);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [draft, setDraft] = useState({ origin: '', college: '', arrivalWindow: '', needs: '', boys: '', girls: '' });
  const closed = isClosedRequest(request.status);
  const change = request.pending_guest_change;

  function open(next: ManageAction) {
    setError(''); setNotice(''); setReason(''); setConfirmed(false);
    setRevision(request.request_revision);
    if (next === 'edit') {
      setDraft({
        origin: request.origin, college: request.details?.college ?? '',
        arrivalWindow: request.details?.arrivalWindow === 'after_18' ? 'after_18' : '',
        needs: request.details?.needs ?? '',
        boys: request.details?.boys == null ? '' : String(request.details.boys),
        girls: request.details?.girls == null ? '' : String(request.details.girls),
      });
    }
    setAction(next);
  }

  async function save(next: ManageAction, body: Record<string, unknown> = {}, expected = request.request_revision) {
    if (disabled) return;
    onBusy(true); setError(''); setNotice('');
    try {
      const data = await accommodationApi<{ request: AccommodationRequest }>(`${url}/${request.team_id}/manage`, token, {
        method: 'PATCH', body: JSON.stringify({ action: next, revision: expected, ...body }),
      });
      if (!isAccommodationRequest(data.request)) throw new Error(loadError);
      onUpdate(data.request); setAction(null); setNotice('Accommodation request updated.');
    } catch (error) {
      setError((error as Error).message);
    } finally {
      onBusy(false);
    }
  }

  const needsReason = action === 'reject' || action === 'cancel' || action === 'decline_guests';
  const labels: Record<ManageAction, string> = {
    edit: 'Save details', approve: 'Approve', hold: 'Put on hold', reject: 'Reject request',
    cancel: 'Cancel request', reopen: 'Reopen for review', accept_guests: 'Approve guest change', decline_guests: 'Decline guest change',
  };

  return <section className="accommodation-summary-section" aria-label="Manage accommodation request">
    {request.decision_reason && <p className="dashboard-panel-copy">Reason: {request.decision_reason}</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <div className="dashboard-alert" role="alert">{error}{' '}
      <button className="btn-builder-white" type="button" disabled={disabled}
        onClick={async () => { await onRefresh(); setAction(null); setError(''); }}>Refresh request</button>
    </div>}
    {change && <div className="accommodation-summary-section">
      <h3 className="dash-panel-title">Requested guest change</h3>
      <p className="dashboard-panel-copy">The existing guest list stays in place until this change is approved.</p>
      <ul>{change.memberNames.map((name, index) => <li key={index}>{name}</li>)}</ul>
      <p>{change.consent.boys} boys · {change.consent.girls} girls</p>
      {!action && <div className="dashboard-form-actions">
        <button type="button" className="btn-builder-orange" disabled={disabled} onClick={() => open('accept_guests')}>Approve guest change</button>
        <button type="button" className="btn-builder-white" disabled={disabled} onClick={() => open('decline_guests')}>Decline guest change</button>
      </div>}
    </div>}
    {action ? <form className="accommodation-remark-editor" onSubmit={event => {
      event.preventDefault();
      if (action === 'edit') {
        if (Number(draft.boys) + Number(draft.girls) !== request.places) {
          setError(`Room counts must add up to ${request.places} guests.`); return;
        }
        void save(action, { ...draft, arrivalWindow: draft.arrivalWindow || null, boys: Number(draft.boys), girls: Number(draft.girls) }, revision);
      } else if (needsReason && reason.trim()) void save(action, { reason: reason.trim() }, revision);
      else if (action === 'accept_guests' && confirmed) void save(action, { roomAvailabilityConfirmed: true }, revision);
    }}>
      {action === 'edit' && <div className="accommodation-layout">
        <label className="dashboard-field">College
          <input className="dashboard-control" required maxLength={160} value={draft.college} onChange={e => setDraft({ ...draft, college: e.target.value })} />
        </label>
        <label className="dashboard-field">Travel city
          <input className="dashboard-control" required maxLength={120} value={draft.origin} onChange={e => setDraft({ ...draft, origin: e.target.value })} />
        </label>
        <label className="dashboard-field">Boys
          <input className="dashboard-control" type="number" min={0} max={request.places} required value={draft.boys} onChange={e => setDraft({ ...draft, boys: e.target.value })} />
        </label>
        <label className="dashboard-field">Girls
          <input className="dashboard-control" type="number" min={0} max={request.places} required value={draft.girls} onChange={e => setDraft({ ...draft, girls: e.target.value })} />
        </label>
        <label className="dashboard-field">Expected arrival
          <select className="dashboard-control" value={draft.arrivalWindow} onChange={e => setDraft({ ...draft, arrivalWindow: e.target.value })}>
            <option value="">Not specified</option><option value="after_18">After 6 PM</option>
          </select>
        </label>
        <label className="dashboard-field">Rooming or accessibility needs
          <textarea rows={3} className="dashboard-control" maxLength={500} value={draft.needs} onChange={e => setDraft({ ...draft, needs: e.target.value })} />
        </label>
      </div>}
      {needsReason && <>
        <p className="dashboard-panel-copy">{action === 'decline_guests'
          ? 'Declining this change leaves the existing guest list and booking in place.'
          : 'This closes the request and removes it from active room counts.'}</p>
        <label className="dashboard-field">Reason visible to the captain
          <textarea className="dashboard-control" required rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
        </label>
      </>}
      {action === 'accept_guests' && <label className="accommodation-member">
        <input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        <span>I checked that rooms are available for the proposed guest list.</span>
      </label>}
      <div className="dashboard-form-actions">
        <button className="btn-builder-white" type="button" disabled={disabled} onClick={() => { setAction(null); setError(''); }}>Back</button>
        <button className="btn-builder-orange" type="submit" disabled={disabled || (needsReason && !reason.trim()) || (action === 'accept_guests' && !confirmed)}>{labels[action]}</button>
      </div>
    </form> : <div className="dashboard-form-actions">
      {closed ? <button className="btn-builder-white" type="button" disabled={disabled} onClick={() => void save('reopen')}>Reopen for review</button> : <>
        {request.status !== 'approved' && <button className="btn-builder-orange" type="button" disabled={disabled} onClick={() => void save('approve')}>Approve</button>}
        {request.status !== 'on_hold' && <button className="btn-builder-white" type="button" disabled={disabled} onClick={() => void save('hold')}>Put on hold</button>}
        <button className="btn-builder-white" type="button" disabled={disabled} onClick={() => open('edit')}>Edit details</button>
        <button className="btn-builder-white" type="button" disabled={disabled} onClick={() => open(request.status === 'approved' ? 'cancel' : 'reject')}>
          {request.status === 'approved' ? 'Cancel request' : 'Reject request'}
        </button>
      </>}
    </div>}
  </section>;
}
