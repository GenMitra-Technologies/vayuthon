import { useCallback, useEffect, useState } from 'react';
import CertificateEditor from './CertificateEditor';
import ActionDialog from '../../ActionDialog';
import { createCertificateSvg, type ProgramCertificateDesign } from '../../../../utils/certificate-svg';

type Fields = Omit<ProgramCertificateDesign, 'reference'> & { name: string; is_active: boolean };
type Program = Fields & { id: string; revision: number };
type Issued = { id: string; name: string; reference: string; issuedAt: string; revoked: boolean };
const empty: Fields = { name: '', title: '', subtitle: 'PROUDLY PRESENTED TO', description: '', theme: 'classic', is_active: true };
const blankRecipient = { name: '', email: '', reference: '' };
const pageSize = 20;

function sampleSvg(design: Fields, name = 'Sample Recipient', reference = '') {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(createCertificateSvg({
    id: 'PREVIEW-NOT-VALID', recipient_name: name, award_title: design.name, role: 'custom',
    certificate_type: 'custom', program_design: { ...design, reference },
  }, new URL('/verify?id=PREVIEW-NOT-VALID', window.location.origin).toString()));
}

export default function CustomCertificatePrograms({ apiBase, token }: { apiBase: string; token: string }) {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [programPage, setProgramPage] = useState(1);
  const [programTotal, setProgramTotal] = useState(0);
  const [issuedPage, setIssuedPage] = useState(1);
  const [issuedTotal, setIssuedTotal] = useState(0);
  const [issued, setIssued] = useState<Issued[]>([]);
  const [active, setActive] = useState<Program | null>(null);
  const [edit, setEdit] = useState<{ program?: Program; fields: Fields } | null>(null);
  const [recipient, setRecipient] = useState(blankRecipient);
  const [assign, setAssign] = useState<{ layout?: ProgramCertificateDesign['layout'] } | null>(null);
  const [designer, setDesigner] = useState<Program | null>(null);
  const [manage, setManage] = useState<{ row: Issued; action: 'revoke' | 'correct'; value: string } | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; alreadyIssued: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();
  const [reload, setReload] = useState(0);
  const [historyReload, setHistoryReload] = useState(0);

  const fetchAdmin = useCallback(async (path: string, method = 'GET', body?: unknown, signal?: AbortSignal) => {
    const response = await fetch(`${apiBase}/api/admin/${path}`, {
      method, signal, cache: 'no-store', headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }),
      }, ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    if (!response.ok || data.success !== true) throw new Error(data.error || 'Request could not be confirmed.');
    return data;
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    void fetchAdmin(`certificate-programs?page=${programPage}`, 'GET', undefined, controller.signal).then(data => {
      if (!Array.isArray(data.programs) || !Number.isSafeInteger(data.total)) throw new Error('Could not verify certificate types.');
      if (!controller.signal.aborted) { setPrograms(data.programs); setProgramTotal(data.total); }
    }).catch(error => {
      if (!controller.signal.aborted) { setPrograms([]); setProgramTotal(0); setNotice({ error: true, text: error.message }); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [fetchAdmin, programPage, reload]);

  const activeId = active?.id;
  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    setIssued([]); setLoadingHistory(true); setHistoryError(false);
    void fetchAdmin(`certificate-programs/${activeId}/issued?page=${issuedPage}`, 'GET', undefined, controller.signal).then(data => {
      if (!Array.isArray(data.certificates) || !Number.isSafeInteger(data.total)) throw new Error('Could not verify history.');
      if (!controller.signal.aborted) { setIssued(data.certificates); setIssuedTotal(data.total); }
    }).catch(() => { if (!controller.signal.aborted) setHistoryError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoadingHistory(false); });
    return () => controller.abort();
  }, [activeId, issuedPage, historyReload, fetchAdmin]);

  const select = (program: Program) => {
    setActive(program); setIssuedPage(1); setIssued([]); setReceipt(null); setRecipient(blankRecipient);
  };
  const perform = async (action: () => Promise<void>) => {
    setPending(true); setNotice(undefined);
    try { await action(); }
    catch (error) { setNotice({ error: true, text: error instanceof Error ? error.message : 'Request could not be confirmed.' }); }
    finally { setPending(false); }
  };

  const pageButtons = (page: number, total: number, setter: (value: number) => void, label: string) => total > pageSize && <nav aria-label={label} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
    <button type="button" className="btn-builder-white" disabled={page === 1 || pending} onClick={() => setter(page - 1)}>Previous</button>
    <span>Page {page} of {Math.ceil(total / pageSize)}</span>
    <button type="button" className="btn-builder-white" disabled={page * pageSize >= total || pending} onClick={() => setter(page + 1)}>Next</button>
  </nav>;
  const receiptLink = (id: string) => `/verify?id=${encodeURIComponent(id)}`;
  const inputFields = ([
    ['name', 'Type name', 80], ['title', 'Printed certificate title', 100], ['subtitle', 'Subtitle', 100], ['description', 'Certificate wording', 300],
  ] as const);

  if (designer) return <CertificateEditor key={designer.id} apiBase={apiBase} token={token} custom={{
    id: designer.id, name: designer.name, onClose: () => setDesigner(null),
    onSaved: () => {
      setActive(null);
      setReload(value => value + 1);
    },
  }} />;

  return <section className="dashboard-panel" aria-labelledby="custom-programs-title" style={{ overflowWrap: 'anywhere' }}>
    <h3 className="dashboard-panel-title" id="custom-programs-title">Custom certificate types</h3>
    <p className="dashboard-panel-copy">Create reusable certificates for courses, internships, workshops, or other programmes. Assign them individually without changing event results. No emails are sent.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <button type="button" className="btn-builder-orange" disabled={pending} onClick={() => setEdit({ fields: { ...empty } })}>New certificate type</button>
      <button type="button" className="btn-builder-white" disabled={loading || pending} onClick={() => setReload(value => value + 1)}>Refresh types</button>
    </div>
    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {loading ? <p role="status">Loading certificate types…</p> : programs.length ? <div className="dashboard-workspace" style={{ gap: 8 }}>
      {programs.map(program => <article key={program.id} className="dashboard-list-card" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div><strong>{program.name}</strong><div>{program.title} · {program.is_active ? 'Active' : 'Archived'}</div></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn-builder-white" aria-pressed={active?.id === program.id} disabled={pending} onClick={() => select(program)}>Open {program.name}</button>
          <button type="button" className="btn-builder-white" disabled={pending} onClick={() => {
            const { id: _id, revision: _revision, ...fields } = program;
            setEdit({ program, fields });
          }}>Edit {program.name}</button>
          <button type="button" className="btn-builder-white" disabled={pending} aria-label={`Edit design for ${program.name}`} onClick={() => setDesigner(program)}>Edit design</button>
        </div>
      </article>)}
      {pageButtons(programPage, programTotal, setProgramPage, 'Certificate type pages')}
    </div> : <p>No certificate types on this page.</p>}
    {active && <section className="dashboard-workspace" aria-label={`Assignments for ${active.name}`} style={{ gap: 10 }}>
      <h4>{active.name} assignments</h4>
      {active.is_active ? <form className="dashboard-workspace" style={{ gap: 8 }} onSubmit={event => { event.preventDefault();
        void perform(async () => {
          const data = await fetchAdmin(`certificate-programs/${active.id}/design`);
          if (data.program?.revision !== active.revision) {
            setReload(value => value + 1); setActive(null);
            throw new Error('This type changed. Open it again to preview the current certificate.');
          }
          setAssign({ layout: data.design || undefined });
        }); }}>
        <label className="dashboard-field"><span>Recipient name</span><input className="dashboard-control" required minLength={2} maxLength={120} value={recipient.name} onChange={event => setRecipient({ ...recipient, name: event.target.value })} /></label>
        <label className="dashboard-field"><span>Recipient email</span><input className="dashboard-control" type="email" required maxLength={254} value={recipient.email} onChange={event => setRecipient({ ...recipient, email: event.target.value })} /></label>
        <label className="dashboard-field"><span>Batch or programme reference (optional)</span><input className="dashboard-control" maxLength={100} value={recipient.reference} onChange={event => setRecipient({ ...recipient, reference: event.target.value })} /></label>
        <p className="dashboard-panel-copy">Matching portal accounts can download in Certificates &amp; Badges. For other recipients, copy the verification link after assigning. The email address is not shown publicly.</p>
        <div><button type="submit" className="btn-builder-orange" disabled={pending || recipient.name.trim().length < 2 || !recipient.email.trim()}>Preview assignment</button></div>
      </form> : <p>This type is archived. Existing certificates stay valid.</p>}
      {receipt && <p role="status">{receipt.alreadyIssued ? 'A certificate is already on file for this recipient and reference. It was not changed.' : 'Certificate assigned. No email was sent.'} <a href={receiptLink(receipt.id)} target="_blank" rel="noopener noreferrer">Open verification link</a></p>}
      <h5>Assignment history</h5>
      {loadingHistory ? <p role="status">Loading history…</p> : historyError ? <div><p role="alert">Could not load assignment history.</p><button type="button" className="btn-builder-white" onClick={() => setHistoryReload(value => value + 1)}>Retry history</button></div>
        : issued.length ? <>
          {issued.map(row => <article key={row.id} className="dashboard-list-card" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div><strong>{row.name}</strong><div>{row.reference || 'No reference'} · {row.revoked ? 'Revoked' : 'Issued'}</div></div>
            {!row.revoked && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <a className="btn-builder-white" href={receiptLink(row.id)} target="_blank" rel="noopener noreferrer">Verify</a>
              <button type="button" className="btn-builder-white" onClick={() => setManage({ row, action: 'correct', value: row.name })}>Correct name</button>
              <button type="button" className="btn-builder-white" onClick={() => setManage({ row, action: 'revoke', value: '' })}>Revoke</button>
            </div>}
          </article>)}
          {pageButtons(issuedPage, issuedTotal, setIssuedPage, 'Assignment history pages')}
        </> : <p>No assignments yet.</p>}
    </section>}
    {edit && <ActionDialog title={edit.program ? 'Edit certificate type' : 'New certificate type'} onClose={() => setEdit(null)} busy={pending}
      description="Choose the starting style and wording. If you saved a visual layout, use Edit design to change what is printed. Existing assignments are unchanged.">
      <form className="dashboard-workspace" style={{ gap: 8 }} onSubmit={event => {
        event.preventDefault();
        void perform(async () => {
          const data = await fetchAdmin(edit.program ? `certificate-programs/${edit.program.id}` : 'certificate-programs',
            edit.program ? 'PATCH' : 'POST', { ...edit.fields, ...(edit.program && { revision: edit.program.revision }) });
          setEdit(null); select(data.program); setProgramPage(1); setReload(value => value + 1);
          setNotice({ error: false, text: 'Certificate type saved.' });
        });
      }}>
        {inputFields.map(([key, label, max]) => <label className="dashboard-field" key={key}><span>{label}</span><input className="dashboard-control"
          value={edit.fields[key]} required={key === 'name' || key === 'title'} minLength={key === 'name' || key === 'title' ? 2 : undefined}
          maxLength={max} disabled={pending} onChange={event => setEdit({ ...edit, fields: { ...edit.fields, [key]: event.target.value } })} /></label>)}
        <label className="dashboard-field"><span>Template style</span><select className="dashboard-control" value={edit.fields.theme} disabled={pending}
          onChange={event => setEdit({ ...edit, fields: { ...edit.fields, theme: event.target.value as Fields['theme'] } })}>
          <option value="classic">Classic gold</option><option value="academic">Academic green</option><option value="professional">Professional blue</option>
        </select></label>
        {edit.program && <label><input type="checkbox" checked={edit.fields.is_active} disabled={pending} onChange={event => setEdit({ ...edit, fields: { ...edit.fields, is_active: event.target.checked } })} /> Accept new assignments</label>}
        {edit.fields.title && <details><summary>Preview design</summary><img alt="Certificate template preview" src={sampleSvg(edit.fields)} style={{ maxWidth: '100%' }} /></details>}
        {notice?.error && <p role="alert">{notice.text}</p>}
        <button type="submit" className="btn-builder-orange" disabled={pending}>Save certificate type</button>
      </form>
    </ActionDialog>}
    {assign && active && <ActionDialog title="Confirm certificate assignment" busy={pending} onClose={() => setAssign(null)}
      description={`Assign ${active.name} to ${recipient.name} (${recipient.email})? Confirm they earned it. No email will be sent.`}>
      <img alt="Sample of the certificate being assigned" src={sampleSvg({ ...active, layout: assign.layout }, recipient.name, recipient.reference)} style={{ maxWidth: '100%' }} />
      {notice?.error && <p role="alert">{notice.text}</p>}
      <button type="button" className="btn-builder-orange" disabled={pending} onClick={() => void perform(async () => {
        const data = await fetchAdmin(`certificate-programs/${active.id}/issue`, 'POST', { ...recipient, revision: active.revision, approved: true });
        if (typeof data.id !== 'string' || typeof data.alreadyIssued !== 'boolean') throw new Error('Assignment was not confirmed. Check history before retrying.');
        setReceipt(data); setAssign(null); setRecipient(blankRecipient); setIssuedPage(1); setHistoryReload(value => value + 1);
      })}>Confirm and assign</button>
    </ActionDialog>}
    {manage && <ActionDialog title={manage.action === 'correct' ? 'Correct recipient name' : 'Revoke certificate'} busy={pending} onClose={() => setManage(null)}
      description="This changes only this certificate. Other certificates are not affected.">
      <form onSubmit={event => {
        event.preventDefault();
        void perform(async () => {
          await fetchAdmin(`credentials/${encodeURIComponent(manage.row.id)}`, 'PATCH', { action: manage.action, value: manage.value });
          setManage(null); setHistoryReload(value => value + 1); setNotice({ error: false, text: 'Certificate updated.' });
        });
      }}>
        <label className="dashboard-field"><span>{manage.action === 'correct' ? 'Corrected name' : 'Revocation reason'}</span>
          <input className="dashboard-control" required disabled={pending} minLength={manage.action === 'correct' ? 2 : 8}
            maxLength={manage.action === 'correct' ? 120 : 500} value={manage.value} onChange={event => setManage({ ...manage, value: event.target.value })} /></label>
        {notice?.error && <p role="alert">{notice.text}</p>}
        <button type="submit" className="btn-builder-orange" disabled={pending}>{manage.action === 'correct' ? 'Save corrected name' : 'Confirm revocation'}</button>
      </form>
    </ActionDialog>}
  </section>;
}
