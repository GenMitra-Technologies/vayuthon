import DashboardLoader from '../../DashboardLoader';
import ActionDialog from '../../ActionDialog';
import ListPagination, { useListPagination } from '../../../ListPagination';
import { createCertificateSvg, loadCertificateTemplate } from '../../../../utils/certificate-svg';
import { useCallback, useEffect, useState } from 'react';
import CertificateEditor from './CertificateEditor';
import CustomCertificatePrograms from './CustomCertificatePrograms';
import CertificatePrintBatches from './CertificatePrintBatches';

type Kind = 'participant' | 'winner' | 'special_award';
type Scope = { kind: 'participant' | 'winner' } | { kind: 'special_award'; teamId: string; prizeId: string };
type Option = { id: string; name: string };
type Recipient = { id: string; certificateId: string | null; name: string; squad: string; award: string; status: 'eligible' | 'issued' | 'revoked' };
type Preview = { digest: string; recipients: Recipient[]; sample: string; scope: Scope };

const kindLabels: Record<Kind, string> = { participant: 'Participation', winner: 'Winner', special_award: 'Special Award' };

export default function AdminCertificatesPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [view, setView] = useState<'issuing' | 'design' | 'custom' | 'print'>('issuing');
  const [options, setOptions] = useState<{ teams: Option[]; awards: Option[] } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<Kind>('participant');
  const [teamId, setTeamId] = useState('');
  const [prizeId, setPrizeId] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [confirm, setConfirm] = useState<'all' | 'selected' | null>(null);
  const [manage, setManage] = useState<{ recipient: Recipient; action: 'correct' | 'revoke' } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const request = useCallback(async (path: string, method = 'GET', body?: unknown, signal?: AbortSignal) => {
    const response = await fetch(`${apiBase}/api/admin/credentials/${path}`, {
      method, signal, cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok || data.success !== true) throw new Error(data.error || 'The certificate request could not be confirmed.');
    return data;
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    setOptions(null);
    setPreview(null);
    setLoadError('');
    void request('options', 'GET', undefined, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (typeof data.unavailableReason === 'string' && data.unavailableReason) {
        setLoadError(data.unavailableReason);
      } else if (Array.isArray(data.teams) && Array.isArray(data.awards)) {
        setOptions(data);
      } else {
        setLoadError('Could not load certificate options.');
      }
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Could not load certificate options.');
    });
    return () => controller.abort();
  }, [request, attempt]);

  const visible = (preview?.recipients || []).filter(row => `${row.name} ${row.squad} ${row.award}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pages = useListPagination(visible, `${preview?.digest || ''}:${search}`);
  const eligible = preview?.recipients.filter(row => row.status === 'eligible').length ?? 0;

  const resetPreview = () => { setPreview(null); setSelection([]); setSearch(''); setFeedback(undefined); };
  const previewCertificates = async () => {
    if (!options || busy || (kind === 'special_award' && (!teamId || !prizeId))) return;
    const scope: Scope = kind === 'special_award' ? { kind, teamId, prizeId } : { kind };
    resetPreview();
    setBusy(true);
    try {
      const [data, template] = await Promise.all([
        request('preview', 'POST', scope),
        loadCertificateTemplate(`${apiBase}/api/config`),
      ]);
      if (typeof data.digest !== 'string' || !Array.isArray(data.recipients)) throw new Error('Certificate preview unavailable.');
      const sampleRow: Recipient | undefined = data.recipients[0];
      const sample = sampleRow ? createCertificateSvg({
        id: 'PREVIEW-NOT-VALID', recipient_name: sampleRow.name, squad_name: sampleRow.squad,
        award_title: sampleRow.award, role: kind, certificate_type: kind,
      }, new URL('/verify?id=PREVIEW-NOT-VALID', window.location.origin).toString(), template) : '';
      setPreview({ digest: data.digest, recipients: data.recipients, sample, scope });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Unable to preview certificates.' });
    } finally { setBusy(false); }
  };

  const issue = async () => {
    if (!preview || !confirm || busy) return;
    const payload = { scope: preview.scope, digest: preview.digest, ...(confirm === 'selected' && { selected: selection }) };
    setBusy(true);
    try {
      const data = await request('generate', 'POST', payload);
      if (!Number.isSafeInteger(data.issuedCount) || data.issuedCount < 0) throw new Error('Issuance was not confirmed. Preview again before retrying.');
      setFeedback({ error: false, text: `Issued ${data.issuedCount} ${kindLabels[preview.scope.kind]} certificate(s). No emails were sent.` });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Issuance was not confirmed. Preview again before retrying.' });
    } finally { setConfirm(null); setPreview(null); setSelection([]); setBusy(false); }
  };

  const updateCertificate = async () => {
    if (!manage?.recipient.certificateId || busy) return;
    setBusy(true);
    try {
      await request(encodeURIComponent(manage.recipient.certificateId), 'PATCH', { action: manage.action, value: editValue });
      setFeedback({ error: false, text: manage.action === 'revoke' ? 'Certificate revoked. Other certificates were not changed.' : 'Recipient name corrected. The verification link is unchanged.' });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Could not confirm the change.' });
    } finally { setManage(null); setPreview(null); setSelection([]); setBusy(false); }
  };

  return <div>
    <div className="admin-workspace-toolbar" role="group" aria-label="Certificate sections">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className={view === 'issuing' ? 'btn-builder' : 'btn-builder-white'} aria-pressed={view === 'issuing'} disabled={busy} onClick={() => setView('issuing')}>Issue certificates</button>
        <button type="button" className={view === 'design' ? 'btn-builder' : 'btn-builder-white'} aria-pressed={view === 'design'} disabled={busy} onClick={() => setView('design')}>Certificate design</button>
        <button type="button" className={view === 'print' ? 'btn-builder' : 'btn-builder-white'} aria-pressed={view === 'print'} disabled={busy} onClick={() => setView('print')}>Print batches</button>
        <button type="button" className={view === 'custom' ? 'btn-builder' : 'btn-builder-white'} aria-pressed={view === 'custom'} disabled={busy} onClick={() => setView('custom')}>Custom certificates</button>
      </div>
      <a className="btn-builder-white" href="#admin/deliberation?tab=winners">Final Judging &amp; Results</a>
    </div>
    {view === 'design' ? <CertificateEditor apiBase={apiBase} token={token} /> : view === 'print' ? <CertificatePrintBatches apiBase={apiBase} token={token} /> : view === 'custom' ? <CustomCertificatePrograms apiBase={apiBase} token={token} /> : <section className="dashboard-panel" aria-labelledby="certificate-issuance-heading">
      <h3 className="dashboard-panel-title" id="certificate-issuance-heading">Official certificate issuance</h3>
      <p className="dashboard-panel-copy">Preview a certificate type before issuing. Builders can earn more than one certificate. Repeated issuance skips existing certificates.</p>
      {!options && !loadError && <DashboardLoader compact>Checking published results…</DashboardLoader>}
      {loadError && <div><p role="alert">{loadError}</p><button type="button" className="btn-builder-white" onClick={() => setAttempt(value => value + 1)}>Check results again</button></div>}
      {options && <div className="dashboard-workspace" style={{ gap: 12 }}>
        <div className="dashboard-field"><label htmlFor="event-certificate-kind">Certificate type</label><select id="event-certificate-kind" className="dashboard-control" disabled={busy} value={kind}
          onChange={event => { setKind(event.target.value as Kind); resetPreview(); }}>
          {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></div>
        {kind === 'participant' && <p className="dashboard-panel-copy">Participation certificates require the builder’s own event check-in and a final project submission from their squad.</p>}
        {kind === 'special_award' && <>
          <label className="dashboard-field"><span>Special award</span><select className="dashboard-control" disabled={busy} value={prizeId} onChange={event => { setPrizeId(event.target.value); resetPreview(); }}>
            <option value="">Select a published special award</option>
            {options.awards.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select></label>
          {options.awards.length === 0 && <p>No published special awards are configured.</p>}
          <label className="dashboard-field"><span>Approved award squad</span><select className="dashboard-control" disabled={busy} value={teamId} onChange={event => { setTeamId(event.target.value); resetPreview(); }}>
            <option value="">Select the squad approved by the judging team</option>
            {options.teams.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select></label>
          <p className="dashboard-panel-copy">The podium does not assign special award recipients. Select only a squad explicitly approved for this award by the judging team.</p>
        </>}
        <div><button type="button" className="btn-builder-white" disabled={busy || (kind === 'special_award' && (!prizeId || !teamId))} onClick={() => void previewCertificates()}>{busy && !confirm && !manage ? 'Loading preview…' : 'Preview recipients'}</button></div>
      </div>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
      {preview && <section aria-labelledby="certificate-preview-heading" className="dashboard-workspace" style={{ gap: 10 }}>
        <h4 id="certificate-preview-heading">Batch preview</h4>
        <p>{eligible} eligible to issue · {preview.recipients.filter(row => row.status === 'issued').length} already issued · {preview.recipients.filter(row => row.status === 'revoked').length} revoked</p>
        {preview.sample && <details><summary>View sample certificate (not valid for verification)</summary><img alt="Sample certificate, not valid" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview.sample)}`} style={{ display: 'block', maxWidth: '100%', width: 540 }} /></details>}
        {preview.recipients.length ? <>
          <label className="dashboard-field"><span>Search recipients</span><input type="search" className="dashboard-control" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <ListPagination label="Certificate recipients" pagination={pages} />
          {pages.items.map(row => <article key={row.id} className="dashboard-list-card" style={{ flexWrap: 'wrap', gap: 8, overflowWrap: 'anywhere' }}>
            <div>{row.status === 'eligible' ? <label><input type="checkbox" checked={selection.includes(row.id)} onChange={event => {
              const checked = event.target.checked;
              setSelection(values => checked ? [...values, row.id] : values.filter(id => id !== row.id));
            }} /> {row.name}</label> : <strong>{row.name}</strong>}
            <div>{row.squad} · {row.award}</div><small>{row.status === 'eligible' ? 'Ready to issue' : row.status === 'issued' ? 'Issued' : 'Revoked'}</small></div>
            {row.status === 'issued' && row.certificateId && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <a className="btn-builder-white" href={`/verify?id=${encodeURIComponent(row.certificateId)}`} target="_blank" rel="noopener noreferrer">Verify</a>
              <button type="button" className="btn-builder-white" onClick={() => { setEditValue(row.name); setManage({ recipient: row, action: 'correct' }); }}>Correct name</button>
              <button type="button" className="btn-builder-white" onClick={() => { setEditValue(''); setManage({ recipient: row, action: 'revoke' }); }}>Revoke</button>
            </div>}
          </article>)}
          {!visible.length && <p>No recipients match this search.</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn-builder-orange" disabled={!selection.length || busy} onClick={() => setConfirm('selected')}>Issue selected ({selection.length})</button>
            <button type="button" className="btn-builder-white" disabled={!eligible || busy} onClick={() => setConfirm('all')}>Issue all eligible ({eligible})</button>
          </div>
        </> : <p>{preview.scope.kind === 'participant'
          ? 'No recipients qualify. Check individual attendance, final project submissions, and existing consent requirements.'
          : 'No confirmed adult builders with current event consent qualify for this batch.'}</p>}
      </section>}
    </section>}
    {confirm && <ActionDialog title="Confirm certificate issuance" busy={busy} onClose={() => setConfirm(null)}
      description={`Issue ${confirm === 'all' ? eligible : selection.length} ${kindLabels[kind]} certificate(s)? Existing certificates will not be replaced. No emails will be sent.`}>
      <button type="button" className="btn-builder-orange" disabled={busy} onClick={() => void issue()}>{busy ? 'Issuing…' : 'Confirm and issue'}</button>
    </ActionDialog>}
    {manage && <ActionDialog title={manage.action === 'revoke' ? 'Revoke one certificate' : 'Correct one certificate'} busy={busy} onClose={() => setManage(null)}
      description={manage.action === 'revoke' ? `Revoke the ${manage.recipient.award} certificate for ${manage.recipient.name}. Its verification link will no longer validate; other certificates are unchanged.` : 'Change the printed name on this certificate only. The verification link stays the same.'}>
      <form onSubmit={event => { event.preventDefault(); void updateCertificate(); }}>
        <label className="dashboard-field"><span>{manage.action === 'revoke' ? 'Revocation reason' : 'Corrected name'}</span><input className="dashboard-control" required autoFocus value={editValue}
          minLength={manage.action === 'revoke' ? 8 : 2} maxLength={manage.action === 'revoke' ? 500 : 120} disabled={busy} onChange={event => setEditValue(event.target.value)} /></label>
        <button type="submit" className="btn-builder-orange" disabled={busy}>{manage.action === 'revoke' ? 'Confirm revocation' : 'Save corrected name'}</button>
      </form>
    </ActionDialog>}
  </div>;
}
