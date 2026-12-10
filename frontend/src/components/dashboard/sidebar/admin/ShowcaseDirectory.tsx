import { useEffect, useRef, useState } from 'react';
import ActionDialog from '../../ActionDialog';
import DashboardLoader from '../../DashboardLoader';
import {
  SHOWCASE_DISCLOSURE, SHOWCASE_MODES, SHOWCASE_STATUSES, SHOWCASE_TRACKS,
  type DirectorySquad, type ShowcasePresentationDetail, type ShowcasePresentationResponse,
} from '../../../../../../shared/showcase-registration';
import { ShowcaseSquadDetails } from './ShowcaseSquadDetails';
import { labelize, modeNames, showcaseRequest, type ShowcaseWorkspaceProps } from './showcase-ui-utils';
import './showcase-workspace.css';

const path = '/api/showcase/presentation';
type Session = Pick<ShowcasePresentationResponse, 'mode' | 'revision' | 'disclosure'>;
type DetailState = { requested: DirectorySquad; data?: ShowcasePresentationDetail; error?: string };

function validateSession(session: Session) {
  if (!SHOWCASE_MODES.includes(session.mode) || !Number.isSafeInteger(session.revision)) {
    throw new Error('The presentation session could not be verified.');
  }
}

function Disclosure({ sticky = false }: { sticky?: boolean }) {
  return <div className={sticky ? "showcase-notice showcase-disclosure-sticky" : "showcase-notice"}>
    <strong>Demonstration session</strong><p>{SHOWCASE_DISCLOSURE}</p>
  </div>;
}

export function ShowcaseDirectory({ apiBase, token }: ShowcaseWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [criteria, setCriteria] = useState({ q: '', status: '', track: '', page: 1 });
  const [reload, setReload] = useState(0);
  const [directory, setDirectory] = useState<ShowcasePresentationResponse | null>(null);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<DetailState | null>(null);
  const current = useRef<ShowcasePresentationResponse | null>(null);
  const detailRequest = useRef<AbortController | null>(null);

  function closeDetail() {
    detailRequest.current?.abort();
    detailRequest.current = null;
    setDetail(null);
  }

  useEffect(() => {
    let sequence = 0;
    let alive = true;
    let active = document.visibilityState === 'visible';
    let request: AbortController | null = null;
    let checkBusy = false;

    function clear() {
      current.current = null;
      setDirectory(null);
      closeDetail();
    }

    function abortCurrent() {
      ++sequence;
      request?.abort();
      request = null;
      checkBusy = false;
    }

    async function load() {
      abortCurrent();
      clear();
      setError('');
      if (!active) return;
      const key = sequence;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 5_000);
      try {
        const params = new URLSearchParams({ page: String(criteria.page) });
        if (criteria.q) params.set('q', criteria.q);
        if (criteria.status) params.set('status', criteria.status);
        if (criteria.track) params.set('track', criteria.track);
        const list = await showcaseRequest<ShowcasePresentationResponse>({ apiBase, token }, path + '?' + params, { signal: controller.signal });
        validateSession(list);
        if (!Array.isArray(list.records) || !Number.isInteger(list.matched) || !Number.isInteger(list.pageSize) || list.pageSize < 1) {
          throw new Error('The presentation directory could not be verified.');
        }
        if (!alive || !active || sequence !== key) return;
        current.current = list;
        setDirectory(list);
      } catch (failure) {
        if (!alive || !active || sequence !== key) return;
        clear();
        setError(controller.signal.aborted ? 'The directory took too long to load.' : failure instanceof Error ? failure.message : 'Unable to load the presentation directory.');
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) request = null;
      }
    }

    async function check() {
      const previous = current.current;
      if (!active || !previous || checkBusy || request) return;
      checkBusy = true;
      const key = sequence;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 3_000);
      try {
        const session = await showcaseRequest<Session>({ apiBase, token }, path + '/status', { signal: controller.signal });
        validateSession(session);
        if (!alive || !active || sequence !== key) return;
        if (session.mode !== previous.mode || session.revision !== previous.revision) void load();
      } catch (failure) {
        if (!alive || !active || sequence !== key) return;
        clear();
        setError(controller.signal.aborted ? 'The presentation session could not be verified in time.' : failure instanceof Error ? failure.message : 'The presentation session could not be verified.');
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) { request = null; checkBusy = false; }
      }
    }

    function pause() { active = false; abortCurrent(); clear(); }
    function resume() {
      if (active || document.visibilityState !== 'visible') return;
      active = true;
      void load();
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') resume();
      else pause();
    }

    void load();
    const interval = window.setInterval(() => void check(), 4_000);
    window.addEventListener('blur', pause);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      abortCurrent();
      detailRequest.current?.abort();
      current.current = null;
      window.clearInterval(interval);
      window.removeEventListener('blur', pause);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [apiBase, token, criteria, reload]);

  async function openDetail(row: DirectorySquad) {
    const session = current.current;
    if (!session) return;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetail({ requested: row });
    const timeout = window.setTimeout(() => controller.abort('timed out'), 5_000);
    try {
      const data = await showcaseRequest<ShowcasePresentationDetail>({ apiBase, token },
        path + '/' + encodeURIComponent(row.id), { signal: controller.signal });
      validateSession(data);
      if (detailRequest.current !== controller || controller.signal.aborted || !current.current) return;
      if (session.mode !== data.mode || session.revision !== data.revision || (data.details && data.mode === 'live')) {
        closeDetail(); current.current = null; setDirectory(null); setReload(value => value + 1);
        return;
      }
      if (!data.record || data.record.id !== row.id) throw new Error('This squad could not be verified.');
      setDetail({ requested: row, data });
    } catch (failure) {
      if (detailRequest.current !== controller) return;
      // Fail closed: revalidate the directory on a rejected detail fetch so a revoked
      // or disabled presentation cannot leave synthetic rows or details visible.
      if (controller.signal.reason !== 'timed out') {
        closeDetail(); current.current = null; setDirectory(null); setReload(value => value + 1);
      } else {
        setDetail({ requested: row, error: controller.signal.aborted ? 'Squad detail took too long to load.' : failure instanceof Error ? failure.message : 'Unable to load this squad.' });
      }
    } finally {
      window.clearTimeout(timeout);
      if (detailRequest.current === controller) detailRequest.current = null;
    }
  }

  function changeCriteria(next: Partial<typeof criteria>) {
    closeDetail(); current.current = null; setDirectory(null);
    setCriteria(previous => ({ ...previous, page: 1, ...next }));
  }

  const totalPages = directory ? Math.max(1, Math.ceil(directory.matched / directory.pageSize)) : 1;
  const synthetic = directory && directory.mode !== 'live';

  return <div className="showcase-workspace">
    <div className="showcase-card">
      <div><p className="dashboard-eyebrow">Read-only presentation</p><h2 className="dashboard-panel-title">Squad presentation directory</h2>
        <p className="dashboard-panel-copy">This directory does not change official registrations or event operations.</p></div>
      {directory && <div><strong>{modeNames[directory.mode]}</strong></div>}
    </div>
    {synthetic && <Disclosure sticky />}
    <div className="showcase-card">
      {error ? <>
        <p role="alert" className="showcase-error">{error}</p>
        <div className="showcase-buttons"><button className="btn-builder-white" type="button" onClick={() => setReload(value => value + 1)}>Retry</button></div>
      </> : <>
        <form className="showcase-action-bar" onSubmit={event => {
          event.preventDefault(); changeCriteria({ q: query.trim() });
        }}>
          <label className="showcase-label showcase-search">Search squads<input className="dashboard-control" type="search" value={query} maxLength={100}
            placeholder="Squad ID, name, or institution" onChange={event => setQuery(event.currentTarget.value)} /></label>
          <label className="showcase-label">Track<select className="dashboard-control" value={criteria.track}
            onChange={event => changeCriteria({ track: event.currentTarget.value })}>
            <option value="">All tracks</option>{SHOWCASE_TRACKS.map(track => <option key={track} value={track}>{labelize(track)}</option>)}
          </select></label>
          <label className="showcase-label">Registration status<select className="dashboard-control" value={criteria.status}
            onChange={event => changeCriteria({ status: event.currentTarget.value })}>
            <option value="">All statuses</option>{SHOWCASE_STATUSES.map(status => <option key={status} value={status}>{labelize(status)}</option>)}
          </select></label>
          <div className="showcase-buttons"><button className="btn-builder-white" type="submit">Search</button>
            {(criteria.q || criteria.status || criteria.track) && <button className="btn-builder-white" type="button" onClick={() => {
              setQuery(''); changeCriteria({ q: '', status: '', track: '' });
            }}>Clear filters</button>}</div>
        </form>
        {!directory ? <DashboardLoader>Verifying presentation session…</DashboardLoader> : <>
          <p className="showcase-muted">{directory.matched} matching in this directory. Not an official event count.</p>
          {!directory.records.length && <p>{criteria.page > 1 ? 'No squads on this page. Go to the previous page.' : 'No squads match the current presentation filters.'}</p>}
          <ul className="showcase-list" aria-label="Presentation squads">{directory.records.map(row => <li key={row.id}>
            <div><strong>{row.teamName}</strong><span>{[row.squadId, row.institution, labelize(row.track), labelize(row.status), `${row.teamSize} ${row.teamSize === 1 ? "member" : "members"}`].filter(Boolean).join(' · ')}</span></div>
            <div className="showcase-buttons"><button className="btn-builder-white" type="button" aria-label={`View ${row.teamName}`} onClick={() => void openDetail(row)}>View squad</button></div>
          </li>)}</ul>
          {(criteria.page > 1 || totalPages > 1) && <div className="showcase-buttons" aria-label="Presentation pages">
            <button className="btn-builder-white" type="button" disabled={criteria.page <= 1} onClick={() => changeCriteria({ page: criteria.page - 1 })}>Previous</button>
            <span>Page {criteria.page} of {totalPages}</span>
            <button className="btn-builder-white" type="button" disabled={criteria.page >= totalPages} onClick={() => changeCriteria({ page: criteria.page + 1 })}>Next</button>
          </div>}
        </>}
      </>}
    </div>
    {detail && directory && <ActionDialog title={detail.data?.record.teamName ?? detail.requested.teamName} onClose={closeDetail} maxWidth="760px">
      {synthetic && <Disclosure />}
      {detail.error ? <><p className="showcase-error" role="alert">{detail.error}</p>
        <div className="showcase-buttons"><button className="btn-builder-white" type="button" onClick={() => void openDetail(detail.requested)}>Retry squad detail</button></div></>
        : detail.data ? <ShowcaseSquadDetails record={detail.data.record} details={detail.data.details} />
        : <DashboardLoader>Loading squad detail…</DashboardLoader>}
    </ActionDialog>}
  </div>;
}
