import { useEffect, useState, type FormEvent } from 'react';

type Status = 'pending' | 'approved' | 'on_hold';
interface AccommodationRequest {
  team_id: string;
  origin: string;
  places: number;
  status: Status;
  teams?: { team_name: string; public_id: string };
}
interface RequestState {
  eligible: boolean;
  rosterSize: number;
  request: AccommodationRequest | null;
}
interface Props { apiBase: string; token: string }

const statusLabels: Record<Status, string> = {
  pending: 'Awaiting review',
  approved: 'Approved',
  on_hold: 'On hold',
};

async function accommodationApi<T>(url: string, token: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'Unable to access accommodation requests.');
  return data;
}

export function SquadAccommodation({ apiBase, token }: Props) {
  const [state, setState] = useState<RequestState | null>(null);
  const [origin, setOrigin] = useState('');
  const [places, setPlaces] = useState('1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const url = `${apiBase}/api/squad/accommodation`;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setState(null);
    void accommodationApi<RequestState>(url, token, { signal: controller.signal })
      .then(setState)
      .catch((error) => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [url, token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state?.eligible || saving) return;
    setSaving(true);
    setError('');
    try {
      const { request } = await accommodationApi<{ request: AccommodationRequest }>(url, token, {
        method: 'POST', body: JSON.stringify({ origin, places: Number(places) }),
      });
      setState({ ...state, request });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-panel" aria-labelledby="squad-accommodation-title">
      <h2 id="squad-accommodation-title" className="dashboard-panel-title">Accommodation</h2>
      <p className="dashboard-panel-copy">Outstation participants can submit one request per paid squad.</p>
      {error && <p role="alert" className="dashboard-alert">{error}</p>}
      {!state && !error && <p role="status">Checking accommodation eligibility…</p>}
      {state?.request ? (
        <p role="status"><strong>{statusLabels[state.request.status]}</strong> · {state.request.places} place(s) · {state.request.origin}</p>
      ) : state && !state.eligible ? (
        <p>Complete your squad payment to request accommodation.</p>
      ) : state?.eligible && state.rosterSize > 0 && (
        <form className="dashboard-form" onSubmit={submit}>
          <label className="dashboard-field">
            <span>City travelling from</span>
            <input className="dashboard-control" value={origin} onChange={(event) => setOrigin(event.target.value)} maxLength={120} required />
          </label>
          <label className="dashboard-field">
            <span>Places needed</span>
            <input className="dashboard-control" type="number" min="1" max={state.rosterSize} value={places} onChange={(event) => setPlaces(event.target.value)} required />
          </label>
          <div className="dashboard-form-actions">
            <button type="submit" className="btn-builder-orange" disabled={saving || !origin.trim()}>
              {saving ? 'Submitting…' : 'Request accommodation'}
            </button>
          </div>
        </form>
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
      setRequests(data.requests);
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
