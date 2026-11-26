import { useCallback, useEffect, useRef, useState } from 'react';
import {
  badgeLayoutError, badgeSheet, defaultBadgeLayout, type BadgeFlip, type BadgeLayout,
} from '../../../../../../shared/event-badges';
import { formatDateTimeIST } from '../../../../utils/timezone';
import EventBadgeDesk, { useBadgeRequest } from '../EventBadgeDesk';
import BadgeEditor from './BadgeEditor';
import { prepareBadgePrintFrame, printBadgeSheets, sampleBadge, type PrintableBadge } from './badge-print';
import './badges.css';

type DesignVersion = { id: string; name: string; created_at: string };
type Batch = { id: string; name: string; quantity: number; created_at: string; flip?: BadgeFlip | null };
export default function AdminBadgesPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [tab, setTab] = useState<'batches' | 'design' | 'versions' | 'desk'>('batches');
  const [layout, setLayout] = useState(defaultBadgeLayout);
  const [defaultLayout, setDefaultLayout] = useState(defaultBadgeLayout);
  const latestLayout = useRef(layout);
  latestLayout.current = layout;
  const [versions, setVersions] = useState<DesignVersion[]>([]);
  const [versionLoad, setVersionLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [activeVersion, setActiveVersion] = useState<DesignVersion>();
  const [versionName, setVersionName] = useState('');
  const [editorRevision, setEditorRevision] = useState(0);
  const [savedLayout, setSavedLayout] = useState(defaultBadgeLayout);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [busy, setBusy] = useState(false);
  const [load, setLoad] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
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
        if (data.batch.layout.flip) setMessage({ text: `Use duplex printing and flip on the ${data.batch.layout.flip === 'long-edge' ? 'long' : 'short'} edge for this batch.` });
      } else {
        await printBadgeSheets(frame, layout, [sampleBadge], 'Event badge proof');
        if (layout.flip) setMessage({ text: `Use duplex printing and flip on the ${layout.flip === 'long-edge' ? 'long' : 'short'} edge for this proof.` });
      }
    } catch (error) {
      frame.remove();
      throw error;
    }
  });
  const save = () => run(async () => {
    await request('/design', { method: 'PUT', body: JSON.stringify(layout) });
    setSavedLayout(layout);
    setDefaultLayout(layout);
    setActiveVersion(undefined);
    setSelectedVersionId('default');
    setMessage({ text: 'Saved the badge design.' });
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
    setMessage({ text: `Saved design version “${version.name}”.` });
  });

  const useVersion = () => run(async () => {
    const isDefault = selectedVersionId === 'default';
    const result = isDefault ? undefined : await request<{ version: DesignVersion & { layout: BadgeLayout } }>(
      `/design-versions/${selectedVersionId}`,
    );
    if (latestLayout.current !== savedLayout && !window.confirm('Replace the current unsaved edits with this saved design?')) return;
    const loaded = result?.version.layout ?? defaultLayout;
    setLayout(loaded);
    setSavedLayout(loaded);
    setActiveVersion(result?.version);
    setEditorRevision(previous => previous + 1);
    setMessage({ text: result ? `Loaded “${result.version.name}”.` : 'Loaded the default design.' });
  });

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
    {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    {tab === 'desk' ? <EventBadgeDesk apiBase={apiBase} token={token} admin /> : <>
      {load === 'loading' && <p role="status">Loading badge layouts and batches…</p>}
      {load === 'failed' && <button type="button" className="btn-builder-white" onClick={() => void refresh()}>Retry loading</button>}
      {load === 'ready' && tab === 'versions' && <section className="dashboard-panel badge-controls" aria-labelledby="badge-saved-designs-title">
        <h3 id="badge-saved-designs-title" className="dashboard-panel-title">Saved designs</h3>
        {versionLoad === 'loading' && <p role="status">Loading saved designs…</p>}
        {versionLoad === 'failed' && <div className="badge-actions">
          <p>Could not load saved designs.</p>
          <button type="button" className="btn-builder-white" onClick={() => void refreshVersions()}>Retry saved designs</button>
        </div>}
        {versionLoad === 'ready' && <>
          <div className="badge-actions">
            <label>Saved version
              <select value={selectedVersionId} disabled={busy} onChange={event => setSelectedVersionId(event.target.value)}>
                <option value="">Choose a saved design</option>
                <option value="default">Default design</option>
                {versions.map(version => <option key={version.id} value={version.id}>{version.name} · {formatDateTimeIST(version.created_at)}</option>)}
              </select>
            </label>
            <button type="button" className="btn-builder-white" disabled={busy || !selectedVersionId
              || (selectedVersionId === (activeVersion?.id ?? 'default') && layout === savedLayout)} onClick={useVersion}>Use design</button>
          </div>
          <form className="badge-actions" onSubmit={event => { event.preventDefault(); void saveVersion(); }}>
            <label>Version name<input required maxLength={100} value={versionName} disabled={busy} onChange={event => setVersionName(event.target.value)} /></label>
            <button className="btn-builder-white" disabled={busy || !versionName.trim() || Boolean(layoutError)}>Save as new version</button>
          </form>
          {layoutError && <p role="status">{layoutError}</p>}
          <p>Current design: {activeVersion?.name ?? 'Default'}{layout !== savedLayout ? ' · Unsaved edits' : ''}</p>
        </>}
      </section>}
      {load === 'ready' && tab === 'design' && <BadgeEditor key={editorRevision} layout={layout} onChange={setLayout} onSave={() => void save()} onPrint={() => void print()} busy={busy} />}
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
