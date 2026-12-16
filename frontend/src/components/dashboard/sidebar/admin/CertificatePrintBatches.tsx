import { useCallback, useEffect, useRef, useState } from 'react';
import ActionDialog from '../../ActionDialog';
import DashboardLoader from '../../DashboardLoader';
import {
  certificatePrintKinds, printedCertificateVerifyUrl, printCertificateSheets, type CertificatePrintKind,
} from '../../../../utils/certificate-print';
import type { CertificateTemplate } from '../../../../utils/certificate-svg';
import { formatDateTimeIST } from '../../../../utils/timezone';
import './certificate-print.css';

type Batch = { id: string; name: string; kind: CertificatePrintKind; quantity: number; created_at: string };
type Detail = Batch & { template: CertificateTemplate | null; template_is_variant?: boolean; edition_slug?: string };
type Card = { code: string; credential_id: string | null };
type Recipient = { id: string; recipient_name: string; award_title: string | null; squad_name: string | null };
type Design = { id: string; name: string; kind: CertificatePrintKind; created_at: string };
type Note = { text: string; error?: boolean };

const describeError = (err: unknown, fallback: string) => err instanceof Error ? err.message : fallback;
const batchPageSize = 50;

export default function CertificatePrintBatches({ apiBase, token }: { apiBase: string; token: string }) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState<number>();
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [listAttempt, setListAttempt] = useState(0);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<CertificatePrintKind>('participant');
  const [quantity, setQuantity] = useState('25');
  const [designs, setDesigns] = useState<Design[]>([]);
  const [designId, setDesignId] = useState('');
  const pending = useRef<{ id: string; key: string } | undefined>(undefined);
  const [creating, setCreating] = useState(false);

  const [selected, setSelected] = useState<string>();
  const [detail, setDetail] = useState<Detail>();
  const [cards, setCards] = useState<Card[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [note, setNote] = useState<Note>();

  const [card, setCard] = useState<Card>();
  const [term, setTerm] = useState('');
  const [recipients, setRecipients] = useState<Recipient[]>();
  const [recipient, setRecipient] = useState<Recipient>();
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');

  const request = useCallback(async <T,>(path: string, options: { body?: unknown; signal?: AbortSignal; designs?: boolean } = {}) => {
    const { body, designs, signal } = options;
    const response = await fetch(`${apiBase}/api/admin/${designs ? 'certificate-designs' : 'certificate-print'}${path}`, {
      method: body === undefined ? 'GET' : 'POST', signal, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : {
        'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest',
      }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.success !== true) {
      throw new Error(typeof result?.error === 'string' ? result.error : 'The certificate print request could not be confirmed.');
    }
    return result as T;
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true); setListError('');
    void request<{ batches: Batch[]; total?: number }>(`/batches?page=${page}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setBatches(result.batches);
      setTotal(result.total);
    }).catch(err => {
      if (!controller.signal.aborted) setListError(describeError(err, 'Could not load print batches.'));
    }).finally(() => { if (!controller.signal.aborted) setListLoading(false); });
    return () => controller.abort();
  }, [request, page, listAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    void request<{ designs: Design[] }>(`?kind=${encodeURIComponent(kind)}`, { signal: controller.signal, designs: true }).then(result => {
      if (!controller.signal.aborted) setDesigns(result.designs.filter(design => design.kind === kind));
    }).catch(() => { /* The current published design remains available without the library. */ });
    return () => controller.abort();
  }, [request, kind]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setDetailLoading(true); setDetailError('');
    void request<{ batch: Detail; cards: Card[] }>(`/batches/${encodeURIComponent(selected)}`, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setDetail(result.batch); setCards(result.cards);
    }).catch(err => {
      if (!controller.signal.aborted) setDetailError(describeError(err, 'Could not open the print batch.'));
    }).finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [request, selected, detailAttempt]);

  const selectBatch = (id: string) => {
    if (id === selected) return;
    setDetail(undefined); setCards([]); setDetailError(''); setSelected(id);
  };

  const createBatch = async () => {
    const count = Number(quantity);
    if (creating || !name.trim() || !Number.isInteger(count) || count < 1 || count > 100) return;
    const fields = { name: name.trim(), kind, quantity: count, ...(designId ? { designId } : {}) };
    const key = JSON.stringify(fields);
    const id = pending.current?.key === key ? pending.current.id : crypto.randomUUID();
    pending.current = { id, key };
    setNote(undefined); setCreating(true);
    try {
      const { batch } = await request<{ batch: Batch }>('/batches', { body: { id, ...fields } });
      pending.current = undefined;
      setName('');
      setPage(1); setListAttempt(value => value + 1);
      selectBatch(batch.id);
      setNote({ text: `Reserved ${batch.quantity} blank certificate IDs. No certificates issued.` });
    } catch (err) {
      setNote({ text: describeError(err, 'Could not confirm batch creation. Retry using the same details.'), error: true });
    } finally { setCreating(false); }
  };

  const blank = cards.filter(row => !row.credential_id);
  const print = async (one?: Card) => {
    if (!detail || printing) return;
    setNote(undefined); setPrinting(true);
    try { await printCertificateSheets(detail, one ? [one.code] : blank.map(row => row.code)); }
    catch (err) { setNote({ text: describeError(err, 'Unable to prepare certificates for printing.'), error: true }); }
    finally { setPrinting(false); }
  };

  const openAssign = (target: Card) => {
    setTerm(''); setRecipients(undefined); setRecipient(undefined); setAssignError(''); setSearched(false);
    setCard(target);
  };

  const findRecipients = async () => {
    if (!detail || searching || term.trim().length < 2) return;
    setAssignError(''); setRecipient(undefined); setRecipients(undefined); setSearched(true); setSearching(true);
    try {
      const query = new URLSearchParams({ kind: detail.kind, q: term.trim() });
      const result = await request<{ recipients: Recipient[] }>(`/eligible?${query}`);
      setRecipients(result.recipients);
    } catch (err) { setAssignError(describeError(err, 'Could not find issued certificates.')); }
    finally { setSearching(false); }
  };

  const assign = async () => {
    if (!detail || !card || !recipient || assigning) return;
    setAssignError(''); setAssigning(true);
    try {
      const result = await request<{ code: string; credentialId: string }>(`/batches/${encodeURIComponent(detail.id)}/assign`, {
        body: { code: card.code, credentialId: recipient.id },
      });
      if (result.code !== card.code || result.credentialId !== recipient.id) throw new Error('Assignment not confirmed. Reload the batch before trying again.');
      setCards(rows => rows.map(row => row.code === result.code ? { ...row, credential_id: result.credentialId } : row));
      setCard(undefined);
      setNote({ text: `Assigned ${result.code} to ${recipient.recipient_name}. Nothing was emailed.` });
    } catch (err) { setAssignError(describeError(err, 'Could not confirm the assignment.')); }
    finally { setAssigning(false); }
  };

  const disableNav = creating || printing || detailLoading || Boolean(card);

  return <div className="dashboard-workspace" style={{ gap: 16 }}>
    <section className="dashboard-panel" aria-labelledby="new-print-batch-title">
      <h3 className="dashboard-panel-title" id="new-print-batch-title">Create a certificate print batch</h3>
      <p className="dashboard-panel-copy">Print blank certificates before the event. Each sheet has a unique ID and QR code. It will not verify until you assign it to an issued certificate.</p>
      <form className="dashboard-workspace" style={{ gap: 12 }} onSubmit={event => { event.preventDefault(); void createBatch(); }}>
        <label className="dashboard-field">Batch name<input className="dashboard-control" required maxLength={100} disabled={creating} value={name} onChange={event => setName(event.target.value)} /></label>
        <label className="dashboard-field">Certificate type<select aria-label="Certificate type" className="dashboard-control" disabled={creating} value={kind} onChange={event => {
          setKind(event.target.value as CertificatePrintKind); setDesignId(''); setDesigns([]);
        }}>{Object.entries(certificatePrintKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="dashboard-field">Design<select aria-label="Design" className="dashboard-control" disabled={creating} value={designId} onChange={event => setDesignId(event.target.value)}>
          <option value="">Current published design</option>
          {designs.map(design => <option key={design.id} value={design.id}>{design.name}</option>)}
        </select></label>
        <label className="dashboard-field">Blank certificates<input className="dashboard-control" type="number" min={1} max={100} required disabled={creating} value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
        <div><button className="btn-builder" type="submit" disabled={disableNav || !name.trim()}>{creating ? 'Creating…' : 'Create print batch'}</button></div>
      </form>
    </section>
    {note && <p role={note.error ? 'alert' : 'status'}>{note.text}</p>}
    <section className="dashboard-panel" aria-labelledby="print-history-title">
      <h3 className="dashboard-panel-title" id="print-history-title">Saved print batches</h3>
      {listLoading && <DashboardLoader compact>Loading print batches…</DashboardLoader>}
      {listError && <div><p role="alert">{listError}</p><button type="button" className="btn-builder-white" onClick={() => setListAttempt(value => value + 1)}>Retry batches</button></div>}
      {!listLoading && !listError && batches.length === 0 && <p>No print batches found.</p>}
      {!listLoading && !listError && batches.length > 0 && <ul className="certificate-print-list">{batches.map(batch => <li key={batch.id}>
        <span><strong>{batch.name}</strong> · {certificatePrintKinds[batch.kind]} · {batch.quantity} blanks · {formatDateTimeIST(batch.created_at)}</span>
        <button className="btn-builder-white" type="button" disabled={disableNav} aria-pressed={selected === batch.id} aria-label={`Open batch ${batch.name}`} onClick={() => selectBatch(batch.id)}>Open batch</button>
      </li>)}</ul>}
      {(page > 1 || (total ?? 0) > batchPageSize) && <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button className="btn-builder-white" type="button" disabled={listLoading || page <= 1} onClick={() => setPage(value => value - 1)}>Previous batches</button>
        <span>Page {page}</span>
        <button className="btn-builder-white" type="button" disabled={listLoading || page * batchPageSize >= (total ?? 0)} onClick={() => setPage(value => value + 1)}>Next batches</button>
      </div>}
    </section>
    {detailLoading && <DashboardLoader compact>Opening print batch…</DashboardLoader>}
    {detailError && <div><p role="alert">{detailError}</p><button type="button" className="btn-builder-white" onClick={() => setDetailAttempt(value => value + 1)}>Retry batch</button></div>}
    {detail && !detailError && <section className="dashboard-panel" aria-labelledby="open-print-batch-title">
      <h3 className="dashboard-panel-title" id="open-print-batch-title">{detail.name}</h3>
      <p className="dashboard-panel-copy">{blank.length} unassigned · {cards.length - blank.length} assigned. Select A4 landscape and turn off browser headers and footers. Use the printed ID to pick the matching sheet below.</p>
      <button className="btn-builder" type="button" disabled={disableNav || blank.length === 0} onClick={() => void print()}>
        {printing ? 'Preparing sheets…' : 'Print blank certificates / Save PDF'}
      </button>
      <ul className="certificate-print-list">{cards.map(row => <li key={row.code}>
        <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}><strong>{row.code}</strong> · {row.credential_id ? 'Assigned' : 'Unassigned'}</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {row.credential_id ? <a className="btn-builder-white" href={printedCertificateVerifyUrl(row.code, window.location.origin)} target="_blank" rel="noopener noreferrer">Verify {row.code}</a> : <>
            <button type="button" className="btn-builder-white" disabled={disableNav} aria-label={`Print one ${row.code}`} onClick={() => void print(row)}>Print one</button>
            <button type="button" className="btn-builder-white" disabled={disableNav} aria-label={`Assign ${row.code}`} onClick={() => openAssign(row)}>Assign</button>
          </>}
        </div>
      </li>)}</ul>
    </section>}
    {card && <ActionDialog title="Assign printed certificate" description={`Link ${card.code} to an already issued certificate of the same type. This does not issue another certificate and cannot be reassigned.`}
      busy={searching || assigning} onClose={() => setCard(undefined)}>
      <form onSubmit={event => { event.preventDefault(); void findRecipients(); }} className="dashboard-workspace" style={{ gap: 8 }}>
        <label className="dashboard-field">Recipient name or certificate ID<input className="dashboard-control" value={term} minLength={2} maxLength={100} required disabled={searching || assigning} onChange={event => {
          setTerm(event.target.value); setRecipient(undefined); setRecipients(undefined); setSearched(false);
        }} /></label>
        <div><button type="submit" className="btn-builder-white" disabled={searching || assigning || term.trim().length < 2}>{searching ? 'Searching…' : 'Search issued certificates'}</button></div>
      </form>
      {assignError && <p role="alert">{assignError}</p>}
      {searched && recipients?.length === 0 && <p role="status">No matching issued certificates. If needed, issue the certificate in the Issue certificates tab first.</p>}
      {Boolean(recipients?.length) && <fieldset style={{ minWidth: 0, margin: '12px 0', padding: 8, border: 0 }}><legend>Select the correct issued certificate</legend>
        {recipients?.map(item => <label key={item.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 8, overflowWrap: 'anywhere' }}>
          <input type="radio" name="issued-certificate" checked={recipient?.id === item.id} disabled={assigning} onChange={() => setRecipient(item)} />
          <span><strong>{item.recipient_name}</strong> {[item.squad_name, item.award_title, item.id].filter(Boolean).join(' · ')}</span>
        </label>)}</fieldset>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        <button className="btn-builder-white" type="button" disabled={searching || assigning} onClick={() => setCard(undefined)}>Cancel</button>
        <button className="btn-builder" type="button" disabled={!recipient || searching || assigning} onClick={() => void assign()}>{assigning ? 'Assigning…' : 'Confirm assignment'}</button>
      </div>
    </ActionDialog>}
  </div>;
}
