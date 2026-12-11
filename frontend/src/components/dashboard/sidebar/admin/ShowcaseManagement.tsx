import ListPagination, { useListPagination } from '../../../ListPagination';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import ActionDialog from '../../ActionDialog';
import DashboardLoader from '../../DashboardLoader';
import {
  SHOWCASE_AUDIENCES, SHOWCASE_IMPORT_LIMIT, SHOWCASE_MODES,
  type ShowcaseAdminResponse, type ShowcaseCommand, type ShowcaseEntry, type ShowcaseRecordInput, type ShowcaseSettings,
} from '../../../../../../shared/showcase-registration';
import ShowcaseSquadEditor from './ShowcaseSquadEditor';
import { ShowcaseSquadDetails } from './ShowcaseSquadDetails';
import { ShowcaseHttpError, dateLabel, labelize, modeNames, showcaseRequest, type ShowcaseWorkspaceProps } from './showcase-ui-utils';
import './showcase-workspace.css';

export { ShowcaseDirectory } from './ShowcaseDirectory';
type Dialog = { kind: 'create' | 'import' } | { kind: 'edit' | 'preview' | 'delete'; entry: ShowcaseEntry };
const path = '/api/admin/showcase';

function ImportDialog({ plans, busy, error, onClose, onImport }: {
  plans: ShowcaseAdminResponse['plans']; busy: boolean; error: string; onClose: () => void;
  onImport: (records: ShowcaseRecordInput[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [reading, setReading] = useState(false);
  const importExample: ShowcaseRecordInput[] = [{
    squadId: 'SHOWCASE-EXAMPLE', teamName: 'Sample Campus Builders', registeredAt: '2026-12-10T08:30:00.000Z', status: 'draft',
    institution: 'Example Institute', track: 'software', problemStatement: 'Demonstrate a campus accessibility aid.',
    members: [{ name: 'Fictional Captain', role: 'captain', completed: false }],
    planId: plans[0]?.id ?? 'team_pass', registrationKind: 'regular', paymentStatus: 'not_started',
  }];

  function submit(event: FormEvent) {
    event.preventDefault(); setJsonError('');
    try {
      if (new TextEncoder().encode(draft).length > 95_000) throw new Error('Use a smaller batch (up to 95 KB).');
      const records = JSON.parse(draft) as unknown;
      if (!Array.isArray(records) || !records.length || records.length > SHOWCASE_IMPORT_LIMIT || records.some(record => record == null || typeof record !== 'object' || Array.isArray(record))) {
        throw new Error(`Supply an array of 1–${SHOWCASE_IMPORT_LIMIT} squad objects.`);
      }
      onImport(records as ShowcaseRecordInput[]);
    } catch (failure) {
      setJsonError(failure instanceof SyntaxError ? 'This is not valid JSON. Check the format and try again.' : failure instanceof Error ? failure.message : 'Could not read the import.');
    }
  }

  return <ActionDialog title="Bulk import showcase squads" onClose={onClose} busy={busy || reading} maxWidth="700px"
    description={`Upload or paste a JSON array of up to ${SHOWCASE_IMPORT_LIMIT} fictional squads. The full batch is validated before anything is saved.`}>
    <form className="showcase-form" onSubmit={submit}>
      <label className="showcase-label">JSON file<input className="dashboard-control" type="file" accept=".json,application/json"
        disabled={busy || reading} onChange={async event => {
          const file = event.currentTarget.files?.[0];
          if (!file) return;
          if (file.size > 95_000) { setJsonError('Choose a JSON file under 95 KB.'); return; }
          setReading(true); setJsonError('');
          try { setDraft(await file.text()); } catch { setJsonError('The selected file could not be read.'); }
          finally { setReading(false); }
        }} /></label>
      <label className="showcase-label">Squad records (JSON)<textarea className="dashboard-control" required rows={9}
        value={draft} disabled={busy || reading} data-dialog-initial-focus onChange={event => { setDraft(event.currentTarget.value); setJsonError(''); }} /></label>
      <details><summary>Example file format</summary><pre className="showcase-json">{JSON.stringify(importExample, null, 2)}</pre>
        <p className="showcase-muted">Use a unique SHOWCASE- squad ID and exactly one captain per squad. Leave contacts out to generate synthetic contacts.</p>
      </details>
      {(jsonError || error) && <p className="showcase-error" role="alert">{jsonError || error}</p>}
      <div className="dashboard-form-actions showcase-buttons"><button className="btn-builder-white" type="button" disabled={busy || reading} onClick={onClose}>Cancel</button>
        <button className="btn-builder-orange" type="submit" disabled={busy || reading || !draft.trim()}>{busy ? 'Importing…' : 'Validate and import'}</button></div>
    </form>
  </ActionDialog>;
}

export function ShowcaseManagement({ apiBase, token }: ShowcaseWorkspaceProps) {
  const [data, setData] = useState<ShowcaseAdminResponse | null>(null);
  const [settings, setSettings] = useState<ShowcaseSettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [query, setQuery] = useState('');
  const pendingMutation = useRef(false);
  const loadVersion = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    const current = ++loadVersion.current;
    setLoadError('');
    try {
      const next = await showcaseRequest<ShowcaseAdminResponse>({ apiBase, token }, path, { signal });
      if (!next.settings || !Array.isArray(next.records) || !Array.isArray(next.audit) || !Array.isArray(next.plans) || !next.counts) throw new Error('The showcase settings could not be verified.');
      if (signal?.aborted || current !== loadVersion.current) return;
      setData(next); setSettings(next.settings);
    } catch (failure) {
      if (signal?.aborted || current !== loadVersion.current) return;
      setData(null); setSettings(null);
      setLoadError(failure instanceof Error ? failure.message : 'The showcase settings could not be loaded.');
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    setData(null); setSettings(null);
    void load(controller.signal);
    return () => { controller.abort(); ++loadVersion.current; };
  }, [load]);

  const open = (next: Dialog) => { setError(''); setNotice(''); setDialog(next); };
  const close = () => { setDialog(null); setError(''); };
  async function mutate(command: ShowcaseCommand, success: string) {
    if (pendingMutation.current) return;
    pendingMutation.current = true; setSaving(true); setError(''); setNotice('');
    try {
      await showcaseRequest<unknown>({ apiBase, token }, path, { body: command });
      close();
      setNotice(success);
      await load();
    } catch (failure) {
      setError(failure instanceof ShowcaseHttpError && failure.status === 409 && !failure.message.includes('already exists')
        ? 'This record or its settings changed. Refresh the workspace, then try again.'
        : failure instanceof Error ? failure.message : 'Could not complete the showcase change.');
    } finally {
      setSaving(false); pendingMutation.current = false;
    }
  }

  const disableShowcase = () => void mutate({ action: 'disable', payload: {} }, 'Showcase visibility disabled. The dashboard now shows only genuine data.');

  const normalized = query.trim().toLocaleLowerCase();
  const records = (data?.records ?? []).filter(({ record }) => !normalized || [record.squadId, record.teamName, record.institution, record.projectTitle, record.problemStatement,
    ...record.members.map(member => member.name)].some(field => field?.toLocaleLowerCase().includes(normalized)));
  const squadsPage = useListPagination(records, normalized);
  const auditPage = useListPagination(data?.audit ?? []);

  if (!data || !settings) return <div className="showcase-workspace">
    <div className="showcase-card">
      <h2 className="dashboard-panel-title">Showcase Management</h2>
      {loadError ? <>
        <p className="showcase-error" role="alert">{loadError}</p>
        <div className="showcase-buttons">
          <button type="button" className="btn-builder-white" disabled={saving} onClick={() => void load()}>Retry</button>
          <button type="button" className="btn-builder-white" disabled={saving} onClick={disableShowcase}>Disable showcase now</button>
        </div>
      </> : <DashboardLoader>Loading showcase workspace…</DashboardLoader>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="showcase-error" role="alert">{error}</p>}
    </div>
  </div>;

  const actualMode = data.settings.enabled ? data.settings.mode : 'live';
  const dirty = settings.enabled !== data.settings.enabled || settings.mode !== data.settings.mode || settings.audience !== data.settings.audience;

  return <div className="showcase-workspace">
    <div className="showcase-card">
      <div className="showcase-heading">
        <div><p className="dashboard-eyebrow">Super Admin · Advanced Settings</p><h2 className="dashboard-panel-title">Showcase Management</h2>
          <p className="dashboard-panel-copy">Manage fictional registrations in an isolated presentation workspace. Official operations, reports, and financial records do not include them.</p></div>
        <div className="showcase-buttons"><a className="btn-builder-white" href="#admin">Open dashboard</a></div>
      </div>
      <dl className="showcase-panel-counts">
        <div><dt>Genuine registrations</dt><dd>{data.counts.live}</dd></div>
        <div><dt>Genuine confirmed</dt><dd>{data.counts.liveConfirmed ?? "—"}</dd></div>
        <div><dt>Showcase registrations</dt><dd>{data.counts.showcase}</dd></div>
        <div><dt>Showcase confirmed</dt><dd>{data.counts.showcaseConfirmed ?? "—"}</dd></div>
      </dl>
    </div>
    <div className="showcase-card">
      <div className="showcase-heading">
        <div><h3 className="dashboard-panel-title">Presentation controls</h3>
          <p className="dashboard-panel-copy">Active mode: <strong>{modeNames[actualMode]}</strong>. {data.settings.enabled ? 'Presentation is enabled.' : 'Showcase visibility is disabled.'}</p></div>
        {data.settings.enabled && <button className="btn-builder-white" type="button" disabled={saving}
          onClick={disableShowcase}>Disable showcase now</button>}
      </div>
      <form className="showcase-form" onSubmit={event => {
        event.preventDefault();
        const { revision, ...changes } = settings;
        void mutate({ action: 'settings', payload: { ...changes, expectedRevision: revision } }, 'Presentation settings saved.');
      }}>
        <label className="showcase-toggle"><input type="checkbox" checked={settings.enabled} disabled={saving}
          onChange={event => setSettings({ ...settings, enabled: event.currentTarget.checked, mode: event.currentTarget.checked ? 'combined' : 'live' })} /> Enable presentation mode</label>
        <div className="showcase-form-grid">
          <label>Presentation mode<select className="dashboard-control" value={settings.enabled ? settings.mode : 'live'} disabled={!settings.enabled || saving}
            onChange={event => { const mode = event.currentTarget.value as ShowcaseSettings['mode']; setSettings({ ...settings, mode, enabled: mode !== 'live' }); }}>
            {SHOWCASE_MODES.map(mode => <option key={mode} value={mode}>{modeNames[mode]}</option>)}
          </select></label>
          <label>Presentation access<select className="dashboard-control" value={settings.audience} disabled={!settings.enabled || saving}
            onChange={event => setSettings({ ...settings, audience: event.currentTarget.value as ShowcaseSettings['audience'] })}>
            {SHOWCASE_AUDIENCES.map(audience => <option key={audience} value={audience}>{audience === 'super_admin' ? 'Super Admin only' : 'Super Admin and signed-in Admin staff'}</option>)}
          </select></label>
        </div>
        <p className="showcase-muted">Changing presentation access never grants access to Showcase Management. Combined and Showcase Only sessions always disclose that they include synthetic data.</p>
        <div className="showcase-buttons"><button className="btn-builder-orange" type="submit" disabled={saving || !dirty}>Save settings</button>
          <button className="btn-builder-white" type="button" disabled={saving} onClick={() => void load()}>Refresh workspace</button></div>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && !dialog && <p className="showcase-error" role="alert">{error}</p>}
    </div>
    <div className="showcase-card">
      <div className="showcase-heading"><div><h3 className="dashboard-panel-title">Showcase squads</h3>
        <p className="dashboard-panel-copy">Create, preview, edit, or delete synthetic registrations.</p></div>
        <div className="showcase-buttons">
          <button className="btn-builder-orange" type="button" disabled={!data.plans.length || saving} onClick={() => open({ kind: 'create' })}>Create showcase squad</button>
          <button className="btn-builder-white" type="button" disabled={!data.plans.length || saving} onClick={() => open({ kind: 'import' })}>Bulk import</button>
        </div>
      </div>
      {!data.plans.length && <p className="showcase-muted">No registration packages are currently available. Creation and bulk import are paused.</p>}
      {data.records.length > 0 && <label className="showcase-label">Search showcase squads
        <input type="search" className="dashboard-control" value={query} onChange={event => setQuery(event.currentTarget.value)} />
      </label>}
      <ListPagination label="Showcase squads" pagination={squadsPage} disabled={saving} />
      {records.length ? <ul className="showcase-list" aria-label="Showcase squads">{squadsPage.items.map(entry => <li key={entry.id}>
        <div><strong>{entry.record.teamName}</strong>
          <span>{[entry.record.squadId, labelize(entry.record.track), labelize(entry.record.status)].join(' · ')}</span></div>
        <div className="showcase-buttons">
          <button className="btn-builder-white" type="button" disabled={saving} onClick={() => open({ kind: 'preview', entry })} aria-label={`Preview ${entry.record.teamName}`}>Preview</button>
          <button className="btn-builder-white" type="button" disabled={saving} onClick={() => open({ kind: 'edit', entry })} aria-label={`Edit ${entry.record.teamName}`}>Edit</button>
          <button className="btn-builder-white" type="button" disabled={saving} onClick={() => open({ kind: 'delete', entry })} aria-label={`Delete ${entry.record.teamName}`}>Delete</button>
        </div>
      </li>)}</ul> : <p className="showcase-muted">{normalized ? 'No showcase squads match your search.' : 'No showcase squads have been created.'}</p>}
    </div>
    <div className="showcase-card">
      <details><summary>Showcase audit history</summary>
        <ListPagination label="Showcase audit history" pagination={auditPage} />
        {data.audit.length ? <ul className="showcase-list">{auditPage.items.map(item => <li key={item.id}>
          <div><strong>{labelize(item.action)}{item.squadId ? ` · ${item.squadId}` : ''}</strong>
            <span>{dateLabel(item.createdAt)}{item.actor ? ` · Actor: ${item.actor}` : ''}</span></div>
        </li>)}</ul> : <p className="showcase-muted">No showcase changes have been recorded.</p>}
      </details>
    </div>
    {(dialog?.kind === 'create' || dialog?.kind === 'edit') && <ShowcaseSquadEditor
      entry={dialog.kind === 'edit' && 'entry' in dialog ? dialog.entry : undefined} plans={data.plans} limits={data.teamLimits ?? { min: 1, max: 5 }} error={error} busy={saving}
      onClose={close} onSave={record => void mutate({ action: 'save', payload: {
        record, ...('entry' in dialog ? { id: dialog.entry.id, expectedRevision: dialog.entry.revision } : {}),
      } }, 'Showcase squad saved.')} />}
    {dialog?.kind === 'import' && <ImportDialog plans={data.plans} busy={saving} error={error} onClose={close}
      onImport={records => void mutate({ action: 'import', payload: { records } }, `Imported ${records.length} showcase squads.`)} />}
    {dialog?.kind === 'preview' && 'entry' in dialog && <ActionDialog title={dialog.entry.record.teamName} maxWidth="760px"
      description="Showcase preview · This registration and its payments are synthetic." onClose={close}>
      <ShowcaseSquadDetails record={dialog.entry.record} details={dialog.entry.record} />
    </ActionDialog>}
    {dialog?.kind === 'delete' && 'entry' in dialog && <ActionDialog title="Delete showcase squad?" busy={saving} onClose={close}
      description={`${dialog.entry.record.teamName} and its simulated registration details will be removed. Live squads will not change.`}>
      {error && <p className="showcase-error" role="alert">{error}</p>}
      <div className="dashboard-form-actions showcase-buttons"><button type="button" className="btn-builder-white" disabled={saving} data-dialog-initial-focus onClick={close}>Keep squad</button>
        <button className="btn-builder-orange" type="button" disabled={saving}
          onClick={() => void mutate({ action: 'delete', payload: { id: dialog.entry.id, expectedRevision: dialog.entry.revision } }, 'Showcase squad deleted.')}>{saving ? 'Deleting…' : 'Delete showcase squad'}</button></div>
    </ActionDialog>}
  </div>;
}

export default ShowcaseManagement;
