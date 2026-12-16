import { useCallback, useEffect, useMemo, useState } from 'react';
import { createCertificateSvg, type CertificateTemplate } from '../../../../utils/certificate-svg';

type Kind = 'participant' | 'winner' | 'special_award';
type Summary = { id: string; name: string; kind: Kind; created_at: string };
type Design = Summary & { design: CertificateTemplate };
const dates = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function CertificateDesignLibrary({ apiBase, token, kind, template, ready, onLoad }: {
  apiBase: string; token: string; kind: Kind; template: CertificateTemplate; ready: boolean;
  onLoad: (design: CertificateTemplate) => boolean;
}) {
  const [open, setOpen] = useState(false);
  return <details className="certificate-editor__group" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="certificate-editor__group-heading"><strong>Saved designs</strong></summary>
    {open && <LibraryContents apiBase={apiBase} token={token} kind={kind} template={template} ready={ready} onLoad={onLoad} />}
  </details>;
}

function LibraryContents({ apiBase, token, kind, template, ready, onLoad }: {
  apiBase: string; token: string; kind: Kind; template: CertificateTemplate; ready: boolean;
  onLoad: (design: CertificateTemplate) => boolean;
}) {
  const [designs, setDesigns] = useState<Summary[]>([]);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState('');
  const [preview, setPreview] = useState<Design>();
  const [listError, setListError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');

  const request = useCallback(async <T,>(suffix: string, options: RequestInit = {}): Promise<T> => {
    const res = await fetch(apiBase + '/api/admin/certificate-designs' + suffix, {
      ...options, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.success !== true) throw new Error(payload?.error || 'Saved designs are unavailable.');
    return payload;
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError('');
    request<{ designs: Summary[]; hasMore: boolean }>('?kind=' + kind + '&page=' + page, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setDesigns(data.designs); setMore(data.hasMore); } })
      .catch(error => { if (!controller.signal.aborted) setListError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [kind, page, refresh, request]);

  useEffect(() => {
    const controller = new AbortController();
    setPreview(undefined);
    setPreviewError('');
    if (selected) {
      request<{ design: Design }>('/' + encodeURIComponent(selected), { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted && data.design.kind === kind) setPreview(data.design); })
        .catch(error => { if (!controller.signal.aborted) setPreviewError(error.message); });
    }
    return () => controller.abort();
  }, [selected, kind, request]);

  const previewSvg = useMemo(() => {
    if (!preview || preview.id !== selected) return undefined;
    return createCertificateSvg({
      id: 'DESIGN-PREVIEW', recipient_name: 'Sample Participant', certificate_type: kind,
    }, 'https://example.invalid/certificate-design-preview', preview.design);
  }, [preview, selected, kind]);

  return <div className="certificate-editor__group-content">
    <p className="dashboard-panel-copy">Keep named copies of this certificate type. Loading a copy changes your draft only, not the published certificate.</p>
    <form className="certificate-editor__header-actions" onSubmit={async event => {
      event.preventDefault();
      if (!name.trim() || !ready || saving) return;
      setSaving(true);
      setNotice('');
      setSaveError('');
      try {
        await request('', { method: 'POST', body: JSON.stringify({ name: name.trim(), kind, design: template }) });
        setName(''); setPage(1); setSelected('');
        setRefresh(value => value + 1);
        setNotice('Saved a named copy. The live certificate design was not changed.');
      } catch (error) { setSaveError(error instanceof Error ? error.message : 'Could not save this design.'); }
      finally { setSaving(false); }
    }}>
      <label className="certificate-editor__field">Design name
        <input maxLength={100} required value={name} onChange={e => setName(e.target.value)} disabled={saving} />
      </label>
      <button type="submit" className="btn-builder-white" disabled={!ready || saving || !name.trim()}>Save a copy</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {saveError && <p role="alert">{saveError}</p>}
    {loading ? <p role="status">Loading saved designs…</p> : listError ? <>
      <p role="alert">{listError}</p>
      <button type="button" className="btn-builder-white" onClick={() => setRefresh(value => value + 1)}>Retry list</button>
    </> : <>
      {!designs.length ? <p>No saved designs for this certificate type on this page.</p> :
        <label className="certificate-editor__field">Saved version
          <select value={selected} onChange={e => setSelected(e.target.value)}>
            <option value="">Choose a saved version</option>
            {designs.map(design => <option key={design.id} value={design.id}>
              {design.name} · {dates.format(new Date(design.created_at))} IST
            </option>)}
          </select>
        </label>}
      {(page > 1 || more) && <div className="certificate-editor__header-actions">
        <button type="button" className="btn-builder-white" disabled={page <= 1} onClick={() => { setSelected(''); setPage(page - 1); }}>Previous page</button>
        <button type="button" className="btn-builder-white" disabled={!more || page >= 1000} onClick={() => { setSelected(''); setPage(page + 1); }}>Next page</button>
      </div>}
      {selected && (previewError ? <p role="alert">{previewError} Select the version again to retry.</p> : !previewSvg ? <p role="status">Loading design preview…</p> : <>
        <p>Preview only. Not a valid credential.</p>
        <img alt="Saved certificate design preview" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(previewSvg)} style={{ display: 'block', width: 540, maxWidth: '100%' }} />
        <button type="button" className="btn-builder-orange" disabled={!ready} onClick={() => {
          if (preview && onLoad(preview.design)) setNotice('Loaded into the editor. Select Save design only when you want to publish it.');
        }}>Load into editor</button>
      </>)}
    </>}
  </div>;
}
