import { useCallback, useEffect, useRef, useState } from 'react';
import ActionDialog from '../../ActionDialog';
import DashboardLoader from '../../DashboardLoader';
import DashboardStatus from '../../DashboardStatus';
import {
  PRESENTATION_ACCOUNT_ROLES, PRESENTATION_PAYMENT_STATUSES, SHOWCASE_MODES, SHOWCASE_STATUSES, SHOWCASE_TRACKS,
  type DirectorySquad, type PresentationAccount, type PresentationOverview as PresentationOverviewResult,
  type PresentationPage, type PresentationPayment, type PresentationSession, type ShowcasePresentationDetail,
} from '../../../../../../shared/showcase-registration';
import { ShowcaseSquadDetails } from './ShowcaseSquadDetails';
import { PresentationAccounts, PresentationOverview, PresentationPayments } from './ShowcasePresentationViews';
import { labelize, modeNames, showcaseRequest, type ShowcaseWorkspaceProps } from './showcase-ui-utils';
import './showcase-workspace.css';

const path = '/api/showcase/presentation';
const hashPath = '#admin/showcasePresentation';
const sections = [
  { id: 'overview', label: 'Overview', livePath: '#admin', scope: 'Presentation totals stay separate from the live dashboard.' },
  { id: 'squads', label: 'Squads', livePath: '#admin/squads', scope: 'Browse squads in the current presentation session.' },
  { id: 'accounts', label: 'Accounts', livePath: '#admin/users', scope: 'Captain and participant registrations. Contact details are not shown.' },
  { id: 'payments', label: 'Payments', livePath: '#admin/payments', scope: 'Current squad registration payments only. No transaction references or financial actions.' },
] as const;
type Tab = typeof sections[number]['id'];
type Panel =
  | { tab: 'overview'; data: PresentationOverviewResult }
  | { tab: 'squads'; data: PresentationPage<DirectorySquad> }
  | { tab: 'accounts'; data: PresentationPage<PresentationAccount> }
  | { tab: 'payments'; data: PresentationPage<PresentationPayment> };
type DetailRow = Pick<DirectorySquad, 'id' | 'teamName'>;
type DetailState = { requested: DetailRow; data?: ShowcasePresentationDetail; error?: string };
const initialCriteria = { q: '', status: '', track: '', role: '', page: 1 };

function sectionFromHash() {
  if (typeof window === 'undefined') return 'squads';
  const query = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  return sections.find(section => section.id === query.get('tab'))?.id ?? 'squads';
}

function validateSession(session: PresentationSession) {
  if (!SHOWCASE_MODES.includes(session.mode) || !Number.isSafeInteger(session.revision)) {
    throw new Error('The presentation session could not be verified.');
  }
}

function validatePanel(panel: Panel) {
  validateSession(panel.data);
  if (panel.tab === 'overview') {
    const counts = panel.data.counts;
    if (!counts || ![counts.squads, counts.confirmed, counts.accounts, counts.payments, counts.paidPayments, counts.paidAmount].every(
      value => typeof value === 'number' && Number.isFinite(value) && value >= 0,
    ) || counts.currency !== 'INR') throw new Error('The overview totals could not be verified.');
  } else if (!Array.isArray(panel.data.records) || !Number.isInteger(panel.data.total) || !Number.isInteger(panel.data.matched) ||
    !Number.isInteger(panel.data.pageSize) || panel.data.pageSize < 1) {
    throw new Error('The presentation records could not be verified.');
  }
}

function Disclosure({ sticky = false }: { sticky?: boolean }) {
  return <div className={sticky ? 'showcase-notice showcase-disclosure-sticky' : 'showcase-notice'}>
    <strong>Demo · includes simulated data</strong><p>Presentation only. Not an official count, payment record, or report.</p>
  </div>;
}

export function ShowcaseDirectory({ apiBase, token, dashboardTab, dashboardTitle, onOpenLiveDashboard }: ShowcaseWorkspaceProps & {
  dashboardTab?: Tab;
  dashboardTitle?: string;
  onOpenLiveDashboard?: () => void;
}) {
  const [legacyTab, setLegacyTab] = useState<Tab>(sectionFromHash);
  const tab = dashboardTab ?? legacyTab;
  const [query, setQuery] = useState('');
  const [criteria, setCriteria] = useState(initialCriteria);
  const [reload, setReload] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<DetailState | null>(null);
  const current = useRef<Panel | null>(null);
  const detailRequest = useRef<AbortController | null>(null);

  const closeDetail = useCallback(() => {
    detailRequest.current?.abort();
    detailRequest.current = null;
    setDetail(null);
  }, []);

  const clear = useCallback(() => {
    current.current = null;
    setPanel(null);
    closeDetail();
  }, [closeDetail]);

  useEffect(() => {
    if (dashboardTab) return;
    function changeSection() {
      if (!window.location.hash.toLowerCase().startsWith(hashPath.toLowerCase())) {
        clear();
        return;
      }
      const nextSection = sectionFromHash();
      if (nextSection === tab) return;
      clear();
      setError('');
      setQuery('');
      setCriteria(initialCriteria);
      setLegacyTab(nextSection);
    }
    window.addEventListener('hashchange', changeSection);
    return () => window.removeEventListener('hashchange', changeSection);
  }, [clear, tab, dashboardTab]);

  useEffect(() => {
    let sequence = 0;
    let alive = true;
    let active = document.visibilityState === 'visible';
    let request: AbortController | null = null;

    function abortCurrent() {
      ++sequence;
      request?.abort();
      request = null;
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
        if (criteria.role) params.set('role', criteria.role);
        const options = { signal: controller.signal };
        const config = { apiBase, token };
        let next: Panel;
        if (tab === 'overview') next = {
          tab, data: await showcaseRequest<PresentationOverviewResult>(config, path + '/overview', options),
        };
        else if (tab === 'accounts') next = {
          tab, data: await showcaseRequest<PresentationPage<PresentationAccount>>(config, path + '/accounts?' + params, options),
        };
        else if (tab === 'payments') next = {
          tab, data: await showcaseRequest<PresentationPage<PresentationPayment>>(config, path + '/payments?' + params, options),
        };
        else next = {
          tab, data: await showcaseRequest<PresentationPage<DirectorySquad>>(config, path + '?' + params, options),
        };
        validatePanel(next);
        if (!alive || !active || sequence !== key) return;
        if (dashboardTab && next.data.mode === 'live') return;
        current.current = next;
        setPanel(next);
      } catch (failure) {
        if (!alive || !active || sequence !== key) return;
        clear();
        setError(controller.signal.aborted ? 'The presentation took too long to load.' : failure instanceof Error ? failure.message : 'Unable to load the presentation.');
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) request = null;
      }
    }

    async function check() {
      const previous = current.current;
      if (!active || !previous || request) return;
      const key = sequence;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 3_000);
      try {
        const session = await showcaseRequest<PresentationSession>({ apiBase, token }, path + '/status', { signal: controller.signal });
        validateSession(session);
        if (!alive || !active || sequence !== key) return;
        if (session.mode !== previous.data.mode || session.revision !== previous.data.revision) void load();
      } catch (failure) {
        if (!alive || !active || sequence !== key) return;
        clear();
        setError(controller.signal.aborted ? 'The presentation session could not be verified in time.' : failure instanceof Error ? failure.message : 'The presentation session could not be verified.');
      } finally {
        window.clearTimeout(timeout);
        if (request === controller) request = null;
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
  }, [apiBase, token, criteria, reload, tab, clear, dashboardTab]);

  async function openDetail(row: DetailRow) {
    const showing = current.current;
    if (!showing) return;
    const session = showing.data;
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetail({ requested: row });
    const timeout = window.setTimeout(() => controller.abort('timed out'), 5_000);
    try {
      const data = await showcaseRequest<ShowcasePresentationDetail>({ apiBase, token },
        path + '/' + encodeURIComponent(row.id), { signal: controller.signal });
      validateSession(data);
      if (detailRequest.current !== controller || controller.signal.aborted || current.current !== showing) return;
      if (session.mode !== data.mode || session.revision !== data.revision || (data.details && data.mode === 'live')) {
        clear(); setReload(value => value + 1);
        return;
      }
      if (!data.record || data.record.id !== row.id) throw new Error('This squad could not be verified.');
      setDetail({ requested: row, data });
    } catch {
      if (detailRequest.current !== controller) return;
      // Revalidate on a rejected request so revoked or disabled presentation access
      // cannot leave synthetic rows or details visible.
      if (controller.signal.reason !== 'timed out') {
        clear(); setReload(value => value + 1);
      } else {
        setDetail({ requested: row, error: 'Squad detail took too long to load.' });
      }
    } finally {
      window.clearTimeout(timeout);
      if (detailRequest.current === controller) detailRequest.current = null;
    }
  }

  function changeCriteria(next: Partial<typeof criteria>) {
    clear();
    setCriteria(previous => ({ ...previous, page: 1, ...next }));
  }

  const displayed = panel?.tab === tab ? panel : null;
  const pageData = displayed?.tab !== 'overview' ? displayed?.data : undefined;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.matched / pageData.pageSize)) : 1;
  const synthetic = displayed && displayed.data.mode !== 'live';
  const section = sections.find(item => item.id === tab)!;

  return <div className="showcase-workspace">
    <div className="showcase-card">
      <div className="showcase-heading">
        <div><p className="dashboard-eyebrow">Read-only presentation</p>
          <h2 className="dashboard-panel-title">{dashboardTitle ?? (tab === 'squads' ? 'Squad presentation directory' : 'Presentation ' + section.label.toLowerCase())}</h2>
          <p className="dashboard-panel-copy">{displayed ? <><strong>{modeNames[displayed.data.mode]}</strong> · {section.scope}</> : 'Verifying presentation access'}</p>
        </div>
        {dashboardTab && onOpenLiveDashboard && <button type="button" className="btn-builder-white showcase-exit"
          onClick={onOpenLiveDashboard}>Switch to live data</button>}
        {!dashboardTab && <a className="btn-builder-white showcase-exit" href={section.livePath} onClick={event => {
          if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
            clear();
            onOpenLiveDashboard?.();
          }
        }}>Back to live dashboard</a>}
      </div>
      {!dashboardTab && <nav className="showcase-section-nav" aria-label="Presentation sections">
        {sections.map(item => <a key={item.id} href={hashPath + '?tab=' + item.id} aria-current={item.id === tab ? 'page' : undefined}>
          {item.label}
        </a>)}
      </nav>}
    </div>
    {synthetic && <Disclosure sticky />}
    <div className="showcase-card">
      {error ? <>
        <p role="alert" className="showcase-error">{error}</p>
        <div className="showcase-buttons"><button className="btn-builder-white" type="button" onClick={() => setReload(value => value + 1)}>Retry</button></div>
      </> : <>
        {tab !== 'overview' && <form className="showcase-action-bar" onSubmit={event => {
          event.preventDefault(); changeCriteria({ q: query.trim() });
        }}>
          <label className="showcase-label showcase-search">Search {section.label.toLowerCase()}
            <input className="dashboard-control" type="search" value={query} maxLength={100}
              placeholder={tab === 'squads' ? 'Squad ID, name, or institution' : tab === 'accounts' ? 'Account display name' : 'Squad ID or name'}
              onChange={event => setQuery(event.currentTarget.value)} />
          </label>
          {tab === 'squads' && <label className="showcase-label">Track<select className="dashboard-control" value={criteria.track}
            onChange={event => changeCriteria({ track: event.currentTarget.value })}>
            <option value="">All tracks</option>{SHOWCASE_TRACKS.map(track => <option key={track} value={track}>{labelize(track)}</option>)}
          </select></label>}
          {tab === 'accounts' ? <label className="showcase-label">Account role<select className="dashboard-control" value={criteria.role}
            onChange={event => changeCriteria({ role: event.currentTarget.value })}>
            <option value="">All roles</option>{PRESENTATION_ACCOUNT_ROLES.map(role => <option key={role} value={role}>{labelize(role)}</option>)}
          </select></label> : <label className="showcase-label">{tab === 'squads' ? 'Registration status' : 'Payment status'}
            <select className="dashboard-control" value={criteria.status} onChange={event => changeCriteria({ status: event.currentTarget.value })}>
              <option value="">All statuses</option>
              {(tab === 'squads' ? SHOWCASE_STATUSES : PRESENTATION_PAYMENT_STATUSES).map(status => <option key={status} value={status}>{labelize(status)}</option>)}
            </select>
          </label>}
          <div className="showcase-buttons"><button className="btn-builder-white" type="submit">Search</button>
            {(criteria.q || criteria.status || criteria.track || criteria.role) && <button className="btn-builder-white" type="button" onClick={() => {
              setQuery(''); changeCriteria(initialCriteria);
            }}>Clear filters</button>}</div>
        </form>}
        {!displayed ? <DashboardLoader>Verifying presentation session…</DashboardLoader> : <>
          {displayed.tab === 'overview' && <PresentationOverview counts={displayed.data.counts} />}
          {pageData && <>
            <p className="showcase-directory-meta">
              <strong>{new Intl.NumberFormat('en-IN').format(pageData.total)} {section.label.toLowerCase()} in this view</strong>
              {pageData.matched !== pageData.total ? ` · ${pageData.matched} match the filters` : ''}
            </p>
            {!pageData.records.length && <p>{criteria.page > 1 ? 'No records on this page. Go to the previous page.' : 'No records match this presentation view.'}</p>}
          </>}
          {displayed.tab === 'accounts' && <PresentationAccounts records={displayed.data.records} />}
          {displayed.tab === 'payments' && <PresentationPayments records={displayed.data.records} />}
          {displayed.tab === 'squads' && <ul className="showcase-list" aria-label="Presentation squads">{displayed.data.records.map(row => <li key={row.id}>
            <div><strong>{row.teamName}</strong>
              <span>{[row.squadId, row.institution, labelize(row.track), `${row.teamSize} ${row.teamSize === 1 ? 'member' : 'members'}`].filter(Boolean).join(' · ')}</span>
            </div>
            <DashboardStatus tone={row.status === 'confirmed' || row.status === 'checked_in' ? 'success' : row.status === 'pending_payment' ? 'warning' : 'neutral'}>{labelize(row.status)}</DashboardStatus>
            <div className="showcase-buttons"><button className="btn-builder-white" type="button" aria-label={`View ${row.teamName}`} onClick={() => void openDetail(row)}>View squad</button></div>
          </li>)}</ul>}
          {pageData && (criteria.page > 1 || totalPages > 1) && <div className="showcase-buttons" aria-label="Presentation pages">
            <button className="btn-builder-white" type="button" disabled={criteria.page <= 1} onClick={() => changeCriteria({ page: criteria.page - 1 })}>Previous</button>
            <span>Page {criteria.page} of {totalPages}</span>
            <button className="btn-builder-white" type="button" disabled={criteria.page >= totalPages} onClick={() => changeCriteria({ page: criteria.page + 1 })}>Next</button>
          </div>}
        </>}
      </>}
    </div>
    {detail && displayed && <ActionDialog title={detail.data?.record.teamName ?? detail.requested.teamName} onClose={closeDetail} maxWidth="760px">
      {synthetic && <Disclosure />}
      {detail.error ? <><p className="showcase-error" role="alert">{detail.error}</p>
        <div className="showcase-buttons"><button className="btn-builder-white" type="button" onClick={() => void openDetail(detail.requested)}>Retry squad detail</button></div></>
        : detail.data ? <ShowcaseSquadDetails record={detail.data.record} details={detail.data.details} />
        : <DashboardLoader>Loading squad detail…</DashboardLoader>}
    </ActionDialog>}
  </div>;
}
