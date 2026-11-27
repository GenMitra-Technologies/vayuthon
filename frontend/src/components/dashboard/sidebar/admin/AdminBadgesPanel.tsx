import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  badgeLayoutError, badgeSheet, defaultBadgeLayout, type BadgeFlip, type BadgeLayout,
} from '../../../../../../shared/event-badges';
import { formatDateTimeIST } from '../../../../utils/timezone';
import EventBadgeDesk, { useBadgeRequest } from '../EventBadgeDesk';
import BadgeDesignPreview from './BadgeDesignPreview';
import BadgeEditor from './BadgeEditor';
import { prepareBadgePrintFrame, printBadgeSheets, sampleBadge, type PrintableBadge } from './badge-print';
import './badges.css';

type DesignVersion = { id: string; name: string; created_at: string; revision: number };
type PreviewDesign = DesignVersion & { layout: BadgeLayout };
type VersionPreview = { id: string; version?: PreviewDesign; error?: string };
type Batch = { id: string; name: string; quantity: number; created_at: string; flip?: BadgeFlip | null };
export default function AdminBadgesPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [tab, setTab] = useState<'batches' | 'design' | 'versions' | 'desk'>('batches');
  const [layout, setLayout] = useState(defaultBadgeLayout);
  const [defaultLayout, setDefaultLayout] = useState(defaultBadgeLayout);
  const [versions, setVersions] = useState<DesignVersion[]>([]);
  const [versionLoad, setVersionLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [selectedVersionId, setSelectedVersionId] = useState('default');
  const [versionPreview, setVersionPreview] = useState<VersionPreview>();
  const [previewRetry, setPreviewRetry] = useState(0);
  const [activeVersion, setActiveVersion] = useState<DesignVersion>();
  const [versionName, setVersionName] = useState('');
  const [editorRevision, setEditorRevision] = useState(0);
  const [savedLayout, setSavedLayout] = useState(defaultBadgeLayout);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [message, setMessage] = useState<{ text: string; error?: boolean; toast?: boolean }>();
  const busyRef = useRef(false);
  const pendingVersion = useRef<{ layout: BadgeLayout; name: string; id: string } | undefined>(undefined);
  const pendingBatch = useRef<{ key: string; id: string } | undefined>(undefined);

  const request = useBadgeRequest(apiBase, token, true);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoad('loading');
    setMessage(undefined);
    try {
      const data = await request<{ layout: BadgeLayout | null; batches: Batch[] }>('', { signal });
      if (signal?.aborted) return;
      const current = data.layout ?? defaultBadgeLayout;
      setLayout(current);
      setDefaultLayout(current);
      setSavedLayout(current);
      setActiveVersion(undefined);
      setBatches(data.batches);
      setLoad('ready');
    } catch (error) {
      if (signal?.aborted) return;
      setLoad('failed');
      setMessage({ text: error instanceof Error ? error.message : 'Could not load badges.', error: true });
    }
  }, [request]);

  const refreshVersions = useCallback(async (signal?: AbortSignal) => {
    setVersionLoad('loading');
    try {
      const data = await request<{ versions: DesignVersion[] }>('/design-versions', { signal });
      if (signal?.aborted) return;
      setVersions(data.versions ?? []);
      setVersionLoad('ready');
    } catch {
      if (!signal?.aborted) setVersionLoad('failed');
    }
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    void refreshVersions(controller.signal);
    return () => controller.abort();
  }, [refresh, refreshVersions]);

  useEffect(() => {
    if (tab !== 'versions' || selectedVersionId === 'default') return;
    const controller = new AbortController();
    setVersionPreview(undefined);
    const loadPreview = async () => {
      try {
        const { version } = await request<{ version: PreviewDesign }>(
          `/design-versions/${selectedVersionId}`, { signal: controller.signal },
        );
        if (!controller.signal.aborted) setVersionPreview({ id: selectedVersionId, version });
      } catch (error) {
        if (!controller.signal.aborted) setVersionPreview({
          id: selectedVersionId,
          error: error instanceof Error ? error.message : 'Could not load the saved design preview.',
        });
      }
    };
    void loadPreview();
    return () => controller.abort();
  }, [tab, selectedVersionId, previewRetry, request]);

  useEffect(() => {
    if (!message?.toast) return;
    const timeout = window.setTimeout(() => setMessage(undefined), 4500);
    return () => window.clearTimeout(timeout);
  }, [message]);

  const run = async (task: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await task();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'The badge request failed.', error: true });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const generate = () => run(async () => {
    const input = { name: name.trim(), quantity: Number(quantity), layout };
    const key = JSON.stringify(input);
    if (pendingBatch.current?.key !== key) pendingBatch.current = { key, id: crypto.randomUUID() };
    const { id } = pendingBatch.current;
    await request('/batches', { method: 'POST', body: JSON.stringify({ id, ...input }) });
    const data = await request<{ batch: Batch }>(`/batches/${id}`);
    pendingBatch.current = undefined;
    setBatches(previous => [data.batch, ...previous.filter(batch => batch.id !== id)]);
    setName('');
    setMessage({ text: `Generated ${data.batch.quantity} blank cards for ${data.batch.name}.` });
  });
  const print = (id?: string) => run(async () => {
    const frame = prepareBadgePrintFrame();
    try {
      if (id) {
        const data = await request<{ batch: Batch & { layout: BadgeLayout }; cards: PrintableBadge[] }>(`/batches/${id}`);
        await printBadgeSheets(frame, data.batch.layout, data.cards, data.batch.name);
      } else {
        await printBadgeSheets(frame, layout, [sampleBadge], 'Event badge proof');
      }
    } catch (error) {
      frame.remove();
      throw error;
    }
  });
  const save = () => run(async () => {
    if (activeVersion) {
      const { version } = await request<{ version: DesignVersion }>(`/design-versions/${activeVersion.id}`, {
        method: 'PUT', body: JSON.stringify({ revision: activeVersion.revision, layout }),
      });
      setActiveVersion(version);
      setSavedLayout(layout);
      setVersions(previous => previous.map(item => item.id === version.id ? version : item));
      setVersionPreview({ id: version.id, version: { ...version, layout } });
      setSelectedVersionId(version.id);
      setMessage({ text: `Updated saved design “${version.name}”.`, toast: true });
      return;
    }
    await request('/design', { method: 'PUT', body: JSON.stringify(layout) });
    setSavedLayout(layout);
    setDefaultLayout(layout);
    setActiveVersion(undefined);
    setSelectedVersionId('default');
    setMessage({ text: 'Saved the badge design.', toast: true });
  });
  const saveVersion = () => run(async () => {
    const name = versionName.trim();
    if (pendingVersion.current?.layout !== layout || pendingVersion.current.name !== name) {
      pendingVersion.current = { id: crypto.randomUUID(), layout, name };
    }
    const { id } = pendingVersion.current;
    const { version } = await request<{ version: DesignVersion }>('/design-versions', {
      method: 'POST', body: JSON.stringify({ id, name, layout }),
    });
    pendingVersion.current = undefined;
    setVersions(previous => [version, ...previous.filter(item => item.id !== version.id)]);
    setActiveVersion(version);
    setSavedLayout(layout);
    setSelectedVersionId(version.id);
    setVersionName('');
    setMessage({ text: `Saved design version “${version.name}”.`, toast: true });
  });

  const selectedVersion = versions.find(version => version.id === selectedVersionId);
  const matchingPreview = versionPreview?.id === selectedVersionId ? versionPreview : undefined;
  const previewLayout = selectedVersionId === 'default' ? defaultLayout : matchingPreview?.version?.layout;

  const useVersion = (destination: 'design' | 'batches') => {
    if (busy || !previewLayout) return;
    const previewVersion = matchingPreview?.version;
    const alreadyActive = (activeVersion?.id ?? 'default') === selectedVersionId
      && activeVersion?.revision === previewVersion?.revision && layout === savedLayout;
    if (!alreadyActive) {
      if (layout !== savedLayout && !window.confirm('Replace the current unsaved edits with this saved design?')) return;
      setLayout(previewLayout);
      setSavedLayout(previewLayout);
      setActiveVersion(previewVersion);
      setEditorRevision(previous => previous + 1);
    }
    setTab(destination);
    setMessage({ text: `Using “${selectedVersion?.name ?? 'Default design'}”.` });
  };

  const layoutError = badgeLayoutError(layout);
  const sheet = badgeSheet(layout);

  return <div className="badge-workspace">
    <div className="admin-workspace-toolbar" role="group" aria-label="Event badge sections">
      <div className="badge-actions">
        {([['batches', 'Print batches'], ['design', 'Badge editor'], ['versions', 'Saved designs'], ['desk', 'Scan & assign']] as const).map(([id, label]) =>
          <button type="button" key={id} className={tab === id ? 'btn-builder' : 'btn-builder-white'}
            aria-pressed={tab === id} disabled={busy} onClick={() => { setTab(id); setMessage(undefined); }}>{label}</button>)}
      </div>
    </div>
    {message?.toast ? createPortal(
      <div className="badge-save-toast">
        <span aria-hidden="true">✓</span>
        <span role="status">{message.text}</span>
        <button type="button" aria-label="Dismiss save notification" onClick={() => setMessage(undefined)}>×</button>
      </div>,
      document.body,
    ) : message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    {tab === 'desk' ? <EventBadgeDesk apiBase={apiBase} token={token} admin /> : <>
      {load === 'loading' && <DashboardLoader>Loading badge layouts and batches…</DashboardLoader>}
      {load === 'failed' && <button type="button" className="btn-builder-white" onClick={() => void refresh()}>Retry loading</button>}
      {load === 'ready' && tab === 'versions' && <section className="dashboard-panel badge-controls badge-saved-designs" aria-labelledby="badge-saved-designs-title">
        <h3 id="badge-saved-designs-title" className="dashboard-panel-title">Saved designs</h3>
        {versionLoad === 'loading' && <DashboardLoader compact>Loading saved designs…</DashboardLoader>}
        {versionLoad === 'failed' && <div className="badge-actions">
          <p>Could not load saved designs.</p>
          <button type="button" className="btn-builder-white" onClick={() => void refreshVersions()}>Retry saved designs</button>
        </div>}
        {versionLoad === 'ready' && <>
          <div className="badge-design-library">
            <div className="badge-controls badge-design-library__picker">
              <label>Saved version
                <select value={selectedVersionId} disabled={busy} onChange={event => setSelectedVersionId(event.target.value)}>
                  <option value="default">Default design</option>
                  {versions.map(version => <option key={version.id} value={version.id}>{version.name} · {formatDateTimeIST(version.created_at)}</option>)}
                </select>
              </label>
            </div>
            <div className="badge-controls badge-design-library__preview">
              <h4>Design preview</h4>
              {matchingPreview?.error ? <div className="badge-actions">
                <p role="alert">{matchingPreview.error}</p>
                <button type="button" className="btn-builder-white" onClick={() => setPreviewRetry(attempt => attempt + 1)}>Retry preview</button>
              </div> : !previewLayout ? <DashboardLoader compact>Loading design preview…</DashboardLoader> : <>
                <BadgeDesignPreview layout={previewLayout} />
                <div className="badge-design-library__preview-footer">
                  <p>{previewLayout.width} × {previewLayout.height} mm · {previewLayout.flip ? 'Front and back' : 'Front only'}</p>
                  <div className="badge-actions">
                    <button type="button" className="btn-builder-white" disabled={busy} onClick={() => useVersion('design')}>Edit design</button>
                    <button type="button" className="btn-builder-orange" disabled={busy} onClick={() => useVersion('batches')}>Use for print batch</button>
                  </div>
                </div>
              </>}
            </div>
            <form className="badge-controls badge-design-library__save" aria-label="Save a copy of the current design"
              onSubmit={event => { event.preventDefault(); void saveVersion(); }}>
              <h4>Save current design as a version</h4>
              <p>Current design: {activeVersion?.name ?? 'Default'}{layout !== savedLayout ? ' · Unsaved edits' : ''}</p>
              <label>Version name<input required maxLength={100} value={versionName} disabled={busy} onChange={event => setVersionName(event.target.value)} /></label>
              <div className="badge-actions">
                <button className="btn-builder-white" disabled={busy || !versionName.trim() || Boolean(layoutError)}>Save as new version</button>
              </div>
              {layoutError && <p role="status">{layoutError}</p>}
            </form>
          </div>
        </>}
      </section>}
      {load === 'ready' && tab === 'design' && <BadgeEditor key={editorRevision} layout={layout} designName={activeVersion?.name} onChange={setLayout} onSave={() => void save()} onSaveVersion={() => { setTab('versions'); setMessage(undefined); }} onPrint={() => void print()} busy={busy} />}
      {load === 'ready' && tab === 'batches' && <>
        <form className="dashboard-panel badge-controls" onSubmit={event => { event.preventDefault(); void generate(); }}>
          <h3 className="dashboard-panel-title">Generate blank badges</h3>
          <p className="dashboard-panel-copy">Design: {activeVersion?.name ?? 'Default'}{layout !== savedLayout ? ' · Unsaved edits' : ''}</p>
          <div className="badge-fields">
            <label>Batch name<input value={name} required maxLength={100} onChange={event => setName(event.target.value)} /></label>
            <label>Quantity<input type="number" min="1" max="500" required value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
          </div>
          {layoutError ? <p role="status">{layoutError}</p> :
            <p>{layout.width} × {layout.height} mm cards · {layout.paperWidth} × {layout.paperHeight} mm sheets · {sheet.perSheet} cards per sheet · {layout.flip ? 'Front and back' : 'Front only'}</p>}
          <div className="badge-actions">
            <button className="btn-builder-orange" disabled={busy || !name.trim() || Boolean(layoutError)}>Generate batch</button>
          </div>
        </form>
        <section className="dashboard-panel badge-controls">
          <h3 className="dashboard-panel-title">Saved batches</h3>
          <p className="dashboard-panel-copy">Choose Save as PDF or a printer in the print dialog. Use actual size (100%) and match the sheet size.</p>
          {batches.length === 0 ? <p>No batches yet.</p> :
            <ul className="badge-list">{batches.map(batch => <li key={batch.id}>
              <span><strong>{batch.name}</strong> · {batch.quantity} cards · {batch.flip ? `Duplex, ${batch.flip === 'long-edge' ? 'long' : 'short'} edge` : 'Front only'}</span>
              <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void print(batch.id)}>Print / Save PDF</button>
            </li>)}</ul>}
        </section>
      </>}
    </>}
  </div>;
}
