import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { createCertificateSvg, type CertificateTemplate } from '../../../../utils/certificate-svg';

import './certificate-design-library.css';

type Kind = 'participant' | 'winner' | 'special_award';
type Summary = { id: string; name: string; kind: Kind; created_at: string };
type Design = Summary & { design: CertificateTemplate };
const kindLabels: Record<Kind, string> = { participant: 'Participation', winner: 'Achievement', special_award: 'Special Award' };
const dates = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });

export default function CertificateDesignLibrary({ apiBase, token, kind, template, ready, onLoad }: {
  apiBase: string; token: string; kind: Kind; template: CertificateTemplate; ready: boolean;
  onLoad: (design: CertificateTemplate) => boolean;
}) {
  const [open, setOpen] = useState(false);
  return <details className="certificate-editor__group certificate-library" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="certificate-library__summary">
      <span className="certificate-editor__role-icon" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span className="certificate-library__heading"><strong>Saved designs</strong><small>Keep and reopen editable drafts.</small></span>
      <span className="certificate-library__type">{kindLabels[kind]}</span>
      <span className="certificate-library__arrow" aria-hidden="true">▾</span>
    </summary>
    {open && <LibraryContents key={kind} apiBase={apiBase} token={token} kind={kind} template={template} ready={ready} onLoad={onLoad} />}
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
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const previewId = useId();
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
  }, [selected, kind, previewAttempt, request]);

  const previewSvg = useMemo(() => {
    if (!preview || preview.id !== selected) return undefined;
    return createCertificateSvg({
      id: 'DESIGN-PREVIEW', recipient_name: 'Sample Participant', certificate_type: kind,
    }, 'https://example.invalid/certificate-design-preview', preview.design);
  }, [preview, selected, kind]);

  const selectedDesign = designs.find(design => design.id === selected);

  return <div className="certificate-library__content">
    <div className="certificate-library__list-pane">
      <form className="certificate-library__save-form" onSubmit={async event => {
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
          <input placeholder="e.g. Print proof" maxLength={100} required value={name} onChange={e => setName(e.target.value)} disabled={saving} />
        </label>
        <button type="submit" className="btn-builder-white" disabled={!ready || saving || !name.trim()}>{saving ? 'Saving copy…' : 'Save a copy'}</button>
      </form>
      {notice && <p role="status" className="certificate-editor__notice is-success">{notice}</p>}
      {saveError && <p role="alert" className="certificate-editor__notice">{saveError}</p>}
      <h4 className="certificate-library__label">Design library</h4>
      {loading ? <p className="certificate-library__empty" role="status">Loading saved designs…</p> : listError ? <>
        <p role="alert" className="certificate-editor__notice">{listError}</p>
        <button type="button" className="btn-builder-white" onClick={() => setRefresh(value => value + 1)}>Retry list</button>
      </> : <>
        {!designs.length ? <p className="certificate-library__empty">No saved designs yet. Name your current draft and choose <strong>Save a copy</strong>.</p> :
          <ul className="certificate-library__versions" aria-label="Saved versions">
            {designs.map(design => <li key={design.id}>
              <button type="button" aria-pressed={selected === design.id} aria-controls={previewId} onClick={() => setSelected(design.id)}>
                <strong>{design.name}</strong>
                <time dateTime={design.created_at}>{dates.format(new Date(design.created_at))} IST</time>
              </button>
            </li>)}
          </ul>}
        {(page > 1 || more) && <nav className="certificate-library__pager" aria-label="Saved designs pages">
          <button type="button" className="btn-builder-white" disabled={page <= 1} onClick={() => { setSelected(''); setPage(page - 1); }}>Previous</button>
          <span>Page {page}</span>
          <button type="button" className="btn-builder-white" disabled={!more || page >= 1000} onClick={() => { setSelected(''); setPage(page + 1); }}>Next</button>
        </nav>}
      </>}
    </div>
    <section className="certificate-library__preview" id={previewId} aria-labelledby={previewId + '-title'}>
      <div className="certificate-library__preview-heading">
        <h4 id={previewId + '-title'} className="certificate-library__label">Design preview</h4>
        <span className="certificate-library__type">Preview only</span>
      </div>
      {!selectedDesign ? <p className="certificate-library__empty">Choose a saved design to preview it here.</p> :
        previewError ? <>
          <p role="alert" className="certificate-editor__notice">{previewError}</p>
          <button type="button" className="btn-builder-white" onClick={() => setPreviewAttempt(value => value + 1)}>Retry preview</button>
        </> : !previewSvg ? <p role="status" className="certificate-library__empty">Loading design preview…</p> : <>
          <p className="certificate-library__preview-name">{selectedDesign.name}</p>
          <div className="certificate-library__preview-stage">
            <img alt="Saved certificate design preview" src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(previewSvg)} />
          </div>
          <div className="certificate-library__footer">
            <p>Loading changes only your draft. Use <strong>Save design</strong> in the editor to publish it.</p>
            <button type="button" className="btn-builder-orange" disabled={!ready} onClick={() => {
              if (preview && onLoad(preview.design)) setNotice('Loaded into the editor. Select Save design only when you want to publish it.');
            }}>Load into editor</button>
          </div>
        </>}
    </section>
  </div>;
}
