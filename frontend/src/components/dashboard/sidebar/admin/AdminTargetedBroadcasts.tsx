import { useEffect, useRef, useState } from 'react';

type Counts = { dashboard: number; email: number };
type Squad = { id: string; team_name: string };
type Broadcast = {
  id: string;
  title: string;
  published_at: string;
  sender_id: string;
  audience: { kind: 'confirmed' | 'selected' | 'roles' | 'pending_squad'; scope?: 'all' | 'selected'; members?: 'captains' | 'all'; roles?: string[]; squadIds?: string[] };
  dashboard_count: number;
  email_counts: Record<string, number>;
};

const roleLabel = (role: string) => role.replace(/_/g, ' ').replace(/^./, letter => letter.toUpperCase());

function audienceLabel(audience: Broadcast['audience']) {
  if (audience.kind === 'pending_squad') return audience.scope === 'all' ? 'All eligible pending-squad accounts' : 'Selected pending-squad accounts';
  if (audience.kind === 'roles') return audience.roles?.map(roleLabel).join(', ');
  const squads = audience.kind === 'confirmed' ? 'All confirmed squads' : `${audience.squadIds?.length} selected squads`;
  return `${squads} · ${audience.members === 'all' ? 'All members' : 'Captains'}`;
}

export default function AdminTargetedBroadcasts({ apiBase, token, refreshVersion }: { apiBase: string; token: string; refreshVersion: number }) {
  const [history, setHistory] = useState<Broadcast[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const historyRequest = useRef(0);
  const historyEverLoaded = useRef(false);
  const [roles, setRoles] = useState<string[]>([]);
  const [kind, setKind] = useState<'confirmed' | 'selected' | 'roles'>('confirmed');
  const [members, setMembers] = useState<'captains' | 'all'>('captains');
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedSquads, setSelectedSquads] = useState<Squad[]>([]);
  const [squads, setSquads] = useState<Squad[]>([]);
  const [search, setSearch] = useState('');
  const [searchStatus, setSearchStatus] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [preview, setPreview] = useState<{ id: string; counts: Counts } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const base = `${apiBase}/api/admin/broadcasts`;
  const audience = kind === 'roles' ? { kind, roles: selectedRoles }
    : kind === 'selected' ? { kind, members, squadIds: selectedSquads.map(squad => squad.id) }
      : { kind, members };

  async function request(path = '', body?: object, signal?: AbortSignal) {
    const response = await fetch(base + path, {
      headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
      signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Broadcast request failed.');
    return data;
  }

  async function loadHistory(signal?: AbortSignal) {
    const version = ++historyRequest.current;
    const isCurrent = () => version === historyRequest.current && !signal?.aborted;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const data = await request('', undefined, signal);
      if (!Array.isArray(data?.broadcasts) || !Array.isArray(data?.roles)) throw new Error('Invalid history response');
      if (!isCurrent()) return;
      historyEverLoaded.current = true;
      setHistory(data.broadcasts);
      setRoles(data.roles);
    } catch {
      if (isCurrent()) setHistoryError(historyEverLoaded.current
        ? 'Could not refresh broadcast history. Refresh history before running another email action.'
        : 'Could not load broadcast history. Open Recent targeted broadcasts to retry.');
    } finally {
      if (isCurrent()) setHistoryLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadHistory(controller.signal);
    return () => controller.abort();
  }, [base, token, refreshVersion]);

  useEffect(() => {
    if (kind !== 'selected') return;
    const controller = new AbortController();
    setSquads([]);
    setSearchStatus('Searching squads…');
    const timer = setTimeout(() => {
      request(`/squads?search=${encodeURIComponent(search)}`, undefined, controller.signal)
        .then(data => {
          setSquads(data.squads);
          setSearchStatus(data.squads.length === 50 ? 'Showing the first 50 matches. Search to narrow the list.' : data.squads.length ? '' : 'No matching squads.');
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchStatus('Could not load squads.');
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [base, token, kind, search]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Broadcast request failed.');
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    if (!preview) return;
    await run(async () => {
      await request('', {
        ...preview, audience, sendEmail, title: title.trim(), message: message.trim(), link: link.trim() || undefined,
      });
      setPreview(null);
      setTitle('');
      setMessage('');
      setLink('');
      setSendEmail(false);
      setStatus(sendEmail ? 'Broadcast published and email queued.' : 'Broadcast published.');
      await loadHistory();
    });
  }

  return (
    <div className="dashboard-workspace">
      <form onSubmit={event => {
        event.preventDefault();
        if (preview || busy) return;
        void run(async () => {
          const counts = await request('/preview', { audience, sendEmail });
          if (!counts.dashboard && !counts.email) {
            setStatus('This audience has no recipients on the selected channels.');
            return;
          }
          setPreview({ id: crypto.randomUUID(), counts });
        });
      }}>
        <fieldset disabled={busy || Boolean(preview)} className="dashboard-form-grid admin-broadcast-fields">
          <label className="dashboard-field">Audience{' '}
            <select className="dashboard-control" value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
              <option value="confirmed">All confirmed squads</option>
              <option value="selected">Selected squads</option>
              <option value="roles">Selected roles</option>
            </select>
          </label>
          {kind === 'roles' ? (
            <fieldset className="admin-broadcast-fields dashboard-field-wide">
              <legend className="dashboard-field">Roles</legend>
              <div className="admin-broadcast-role-options">
                {roles.map(role => (
                  <label key={role} className="admin-request-settings-toggle">
                    <input type="checkbox" checked={selectedRoles.includes(role)} onChange={event =>
                      setSelectedRoles(event.target.checked ? [...selectedRoles, role] : selectedRoles.filter(item => item !== role))
                    } />{' '}{roleLabel(role)}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <label className="dashboard-field">Squad recipients{' '}
              <select className="dashboard-control" value={members} onChange={event => setMembers(event.target.value as typeof members)}>
                <option value="captains">Captains only</option>
                <option value="all">All registered members</option>
              </select>
            </label>
          )}
          {kind === 'selected' && (
            <fieldset className="admin-broadcast-fields dashboard-field-wide">
              <legend className="dashboard-field">Squads</legend>
              <label className="dashboard-field">Search squads <input className="dashboard-control" type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
              <p>{selectedSquads.length} selected</p>
              {selectedSquads.map(squad => (
                <label key={squad.id} className="admin-request-settings-toggle">
                  <input type="checkbox" checked onChange={() => setSelectedSquads(selectedSquads.filter(item => item.id !== squad.id))} /> {squad.team_name}
                </label>
              ))}
              <div style={{ maxHeight: 160, overflowY: 'auto' }}>
                {squads.filter(squad => !selectedSquads.some(item => item.id === squad.id)).map(squad => (
                  <label key={squad.id} className="admin-request-settings-toggle">
                    <input type="checkbox" checked={false} disabled={selectedSquads.length >= 500}
                      onChange={() => setSelectedSquads([...selectedSquads, squad])} /> {squad.team_name}
                  </label>
                ))}
              </div>
              {searchStatus && <p role="status">{searchStatus}</p>}
            </fieldset>
          )}
          <label className="dashboard-field">Title <input className="dashboard-control" required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
          <label className="dashboard-field">Link (optional) <input className="dashboard-control" type="url" maxLength={2048} value={link} onChange={event => setLink(event.target.value)} /></label>
          <label className="dashboard-field dashboard-field-wide">Message
            <textarea className="dashboard-control dashboard-textarea" required rows={3} maxLength={3000} value={message} onChange={event => setMessage(event.target.value)} />
          </label>
          <div className="dashboard-card-actions admin-broadcast-footer">
            <label className="admin-request-settings-toggle"><input type="checkbox" checked={sendEmail} onChange={event => setSendEmail(event.target.checked)} /> Also send by email</label>
            <button type="submit" className="btn-builder-orange" disabled={!title.trim() || !message.trim() ||
              (kind === 'roles' && !selectedRoles.length) || (kind === 'selected' && !selectedSquads.length)}>Preview recipients</button>
          </div>
        </fieldset>
      </form>
      {preview && (
        <section className="dashboard-list-card" aria-label="Confirm broadcast">
          <div className="dashboard-list-card-copy">
            <strong>{audienceLabel(audience)}</strong>
            <p>{preview.counts.dashboard} dashboard recipients{sendEmail && ` · ${preview.counts.email} email recipients`}</p>
          </div>
          <div className="dashboard-card-actions">
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setPreview(null)}>Edit or refresh preview</button>
            <button type="button" className="btn-builder-orange" disabled={busy} onClick={publish}>Publish broadcast</button>
          </div>
        </section>
      )}
      {status && <p className="dashboard-panel-copy" role="status">{status}</p>}
      {historyError && <p className="dashboard-panel-copy" role="status">{historyError}</p>}
      <details className="admin-announcement-history">
        <summary>Recent targeted broadcasts</summary>
        <div className="dashboard-card-actions">
          <button type="button" className="btn-builder-white" disabled={historyLoading || busy} onClick={() => void loadHistory()}>Refresh history</button>
          {!historyError && !historyLoading && history.some(item => item.email_counts.pending || item.email_counts.sending) && (
            <button type="button" className="btn-builder-white" disabled={busy} onClick={() => run(async () => {
              await request('/send-batch', {});
              setStatus('Email batch processed.');
              await loadHistory();
            })}>Process next email batch</button>
          )}
        </div>
        {historyLoading && <p role="status">Loading broadcast history…</p>}
        {history.length > 0 && <div className="dashboard-list">{history.map(item => (
          <article key={item.id} className="dashboard-list-card">
            <div className="dashboard-list-card-copy">
              <strong>{item.title}</strong>
              <span>{audienceLabel(item.audience)} · {new Date(item.published_at).toLocaleString()}</span>
              <span>Sender {item.sender_id} · {item.audience.kind === 'pending_squad' ? 'Email only' : `${item.dashboard_count} dashboard recipients`}</span>
              {Object.keys(item.email_counts).length > 0 && (
                <span>Email · {Object.entries(item.email_counts).map(([state, count]) => `${count} ${state}`).join(' · ')}</span>
              )}
            </div>
            {!historyError && !historyLoading && Boolean(item.email_counts.failed) && (
              <button type="button" className="btn-builder-white" disabled={busy} onClick={() => run(async () => {
                await request(`/${item.id}/retry`, {});
                setStatus('Failed emails requeued.');
                await loadHistory();
              })}>Requeue failed emails</button>
            )}
          </article>
        ))}</div>}
      </details>
    </div>
  );
}
