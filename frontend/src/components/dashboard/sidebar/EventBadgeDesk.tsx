import { useCallback, useRef, useState } from 'react';
import { badgeSerial, canManageBadgeAssignments } from '../../../../../shared/event-badges';
import QrCameraFrame from '../QrCameraFrame';
import { useQrCamera } from '../useQrCamera';
import './admin/badges.css';

type Participant = { id: string; name: string; team: string; role: string; affiliation: string };
type Badge = { serial: number; status: 'assigned' | 'unassigned' | 'voided'; participant: Participant | null };
type Change = { action: 'assign'; participant: string } | { action: 'replace'; replacement: string } | { action: 'void' };
type Request = <T>(path?: string, options?: RequestInit) => Promise<T>;

export function useBadgeRequest(apiBase: string, token?: string | null, admin = false): Request {
  return useCallback(async <T,>(path = '', options?: RequestInit): Promise<T> => {
    const response = await fetch(`${apiBase}/api/${admin ? 'admin/badges' : 'event-badges'}${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options?.body ? { 'Content-Type': 'application/json' } : {}) },
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'The badge request failed.');
    return data;
  }, [apiBase, token, admin]);
}

export default function EventBadgeDesk({ apiBase, token, admin = false, role }: {
  apiBase: string; token?: string | null; admin?: boolean; role?: string;
}) {
  const request = useBadgeRequest(apiBase, token, admin);
  const canManage = admin || canManageBadgeAssignments(role);
  const [code, setCode] = useState('');
  const [badge, setBadge] = useState<Badge>();
  const [query, setQuery] = useState('');
  const [participants, setParticipants] = useState<Participant[]>();
  const [selected, setSelected] = useState<Participant>();
  const [mode, setMode] = useState<'assign' | 'replace' | 'void'>();
  const [replacement, setReplacement] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [pendingRefresh, setPendingRefresh] = useState('');
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();

  const run = async (task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await task();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Badge operation failed.', error: true });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const fetchBadge = async (code: string) => {
    const data = await request<{ badge: Badge }>('/lookup', { method: 'POST', body: JSON.stringify({ code }) });
    if (!data.badge || !Number.isInteger(data.badge.serial)
      || !['assigned', 'unassigned', 'voided'].includes(data.badge.status)) throw new Error('Badge details could not be loaded.');
    setBadge(data.badge);
  };
  const clearBadge = () => {
    setBadge(undefined);
    setMode(undefined);
    setParticipants(undefined);
    setSelected(undefined);
    setQuery('');
    setReplacement('');
    setPendingRefresh('');
  };
  const lookup = (value: string) => run(async () => {
    clearBadge();
    await fetchBadge(value);
  });
  const camera = useQrCamera('admin-id-card-camera', decoded => {
    if (busyRef.current) return;
    if (mode === 'replace') setReplacement(decoded);
    else {
      setCode(decoded);
      void lookup(decoded);
    }
  }, () => setMessage({ text: 'Camera unavailable. Allow camera access or type the printed serial.', error: true }));

  const search = () => run(async () => {
    setSelected(undefined);
    setParticipants(undefined);
    const data = await request<{ participants: Participant[] }>(`/participants?q=${encodeURIComponent(query.trim())}`);
    if (!Array.isArray(data.participants)) throw new Error('Participant search results could not be loaded.');
    setParticipants(data.participants);
  });
  const change = (action: Change) => run(async () => {
    if (!badge) return;
    const data = await request<{ serial: number }>(`/${badge.serial}/change`, {
      method: 'POST', body: JSON.stringify({ ...action, expected: badge.participant?.id ?? null }),
    });
    setMode(undefined);
    setSelected(undefined);
    setParticipants(undefined);
    setQuery('');
    setReplacement('');
    const serial = badgeSerial(data.serial);
    setCode(serial);
    setBadge(undefined);
    setMessage({ text: action.action === 'replace' ? `Replacement issued as ${serial}. The old card is voided.` : action.action === 'assign' ? `${serial} assigned.` : `${serial} voided.` });
    await refreshSavedBadge(serial);
  });
  const refreshSavedBadge = async (serial: string) => {
    try {
      await fetchBadge(serial);
      setPendingRefresh('');
    } catch {
      setPendingRefresh(serial);
    }
  };
  const retrySavedBadge = async () => {
    if (!pendingRefresh || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await refreshSavedBadge(pendingRefresh);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const selectMode = (next: typeof mode) => {
    camera.close();
    setMode(next);
    setSelected(undefined);
  };

  return <section className="dashboard-panel badge-controls">
    <h3 className="dashboard-panel-title">Badge desk</h3>
    <form className="badge-actions" onSubmit={event => { event.preventDefault(); camera.close(); void lookup(code); }}>
      <label>Badge serial or QR token<input required maxLength={64} value={code} disabled={busy}
        onChange={event => { setCode(event.target.value); clearBadge(); setMessage(undefined); }} placeholder="VAY-0042" /></label>
      <button className="btn-builder" disabled={busy || !code.trim()}>Look up badge</button>
      {!camera.open && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => { selectMode(undefined); camera.start(); }}>Scan badge</button>}
    </form>
    {camera.open && <>
      <QrCameraFrame id="admin-id-card-camera" open loading={camera.loading} />
      <button type="button" className="btn-builder-white" onClick={camera.close}>Close camera</button>
    </>}
    {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    {pendingRefresh && <>
      <p role="alert">The change was saved, but badge details couldn’t be refreshed.</p>
      <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void retrySavedBadge()}>Reload badge details</button>
    </>}
    {badge && <>
      <h4>{badgeSerial(badge.serial)} · {badge.status === 'assigned' ? 'Assigned' : badge.status === 'unassigned' ? 'Unassigned' : 'Voided'}</h4>
      {badge.participant && <dl className="badge-person">
        <dt>Name</dt><dd>{badge.participant.name}</dd>
        <dt>Team &amp; role</dt><dd>{badge.participant.team} · {badge.participant.role}</dd>
        <dt>College / Organisation</dt><dd>{badge.participant.affiliation || '—'}</dd>
      </dl>}
      {(badge.status === 'unassigned' || (badge.status === 'assigned' && canManage)) && <div className="badge-actions">
        <button type="button" className="btn-builder" disabled={busy} onClick={() => selectMode('assign')}>{badge.participant ? 'Correct assignment' : 'Assign participant'}</button>
        {badge.participant && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => selectMode('replace')}>Replace lost badge</button>}
        {canManage && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => selectMode('void')}>Void badge</button>}
      </div>}
      {mode === 'assign' && <>
        <form className="badge-actions" onSubmit={event => { event.preventDefault(); void search(); }}>
          <label>Search by name, team, or affiliation<input value={query} disabled={busy} minLength={2} maxLength={100} required
            onChange={event => { setQuery(event.target.value); setSelected(undefined); setParticipants(undefined); }} /></label>
          <button className="btn-builder-white" disabled={busy || query.trim().length < 2}>Search</button>
        </form>
        {participants && (participants.length ? <ul className="badge-list">
          {participants.map(person => <li key={person.id}>
            <span><strong>{person.name}</strong> · {person.team} · {person.role}{person.affiliation && ` · ${person.affiliation}`}</span>
            <button type="button" className="btn-builder-white" disabled={busy || person.id === badge.participant?.id} aria-pressed={person.id === selected?.id} onClick={() => setSelected(person)}>Select</button>
          </li>)}
        </ul> : <p>No participants found.</p>)}
        {selected && <button type="button" className="btn-builder-orange" disabled={busy} onClick={() => void change({ action: 'assign', participant: selected.id })}>Confirm assignment to {selected.name}</button>}
      </>}
      {mode === 'replace' && <form className="badge-actions" onSubmit={event => { event.preventDefault(); camera.close(); void change({ action: 'replace', replacement }); }}>
        <label>Blank replacement serial or QR token<input required maxLength={64} value={replacement} disabled={busy} onChange={event => setReplacement(event.target.value)} /></label>
        {!camera.open && <button type="button" className="btn-builder-white" disabled={busy} onClick={camera.start}>Scan replacement</button>}
        <button className="btn-builder-orange" disabled={busy || !replacement.trim()}>Issue replacement and void old badge</button>
      </form>}
      {mode === 'void' && <div className="badge-actions">
        <p>Voiding permanently disables {badgeSerial(badge.serial)}.</p>
        <button type="button" className="btn-builder-orange" disabled={busy} onClick={() => void change({ action: 'void' })}>Confirm void</button>
      </div>}
      {mode && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => selectMode(undefined)}>Cancel</button>}
    </>}
  </section>;
}
