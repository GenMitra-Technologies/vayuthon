import "./crm-manual-leads.css";
import "./crm-lead-dialog.css";
import { crmManualStatusLabels } from '../../../../../shared/crm-manual-leads';
import CrmManualLeadForm from './CrmManualLeadForm';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRegistrationFollowUpStage, registrationFollowUpLabels, type RegistrationFollowUpStage } from '../../../../../shared/registration-follow-up';
import { crmContactChannels, crmQueues, crmStatuses, matchesCrmQueue, type CrmContactChannel, type CrmQueue } from '../../../../../shared/crm-follow-up';
import { latestCompletedCrmContact } from '../../../../../shared/crm-outreach';
import CrmOutreach from './CrmOutreach';
import CrmPaymentGuidance from './CrmPaymentGuidance';
import ModalPortal from '../ModalPortal';

type Props = { apiBase: string; token: string | null };
type CrmOwner = { id: string; name: string };
const stages = Object.entries(crmStatuses);
const istDateTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
const istDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' });
const formatFollowUp = (date?: string | null, time?: string | null) =>
  date ? (time ? `${istDateTime.format(new Date(`${date}T${time.slice(0, 5)}:00+05:30`))} IST` : `${istDate.format(new Date(`${date}T00:00:00+05:30`))} IST`) : '—';
const stageLabel = (value: string) => crmStatuses[value as keyof typeof crmStatuses] || crmStatuses.new;
const stageAge = (stamp?: string) => {
  const hours = Math.floor((Date.now() - Date.parse(stamp || '')) / 3_600_000);
  if (!Number.isFinite(hours) || hours < 0) return '';
  if (!hours) return 'Less than 1h';
  if (hours < 24) return `${hours}h in stage`;
  return `${Math.floor(hours / 24)}d in stage`;
};
function registrationEvents(lead: any) {
  return [
    { id: 'manual-created', kind: 'system', created_at: lead.account_type === 'manual' ? lead.created_at : null, label: 'Manual lead added' },
    { id: 'account-created', kind: 'system', created_at: lead.account_type === 'user' ? lead.created_at : lead.account_created_at, label: 'Account created' },
    { id: 'squad-created', kind: 'system', created_at: lead.account_type === 'squad' ? lead.created_at : lead.squad_created_at, label: 'Squad created' },
    { id: 'checkout-started', kind: 'system', created_at: lead.checkout_at, label: 'Checkout started' },
  ].filter(item => item.created_at);
}

function registrationStageFor(lead: { registration_stage?: string; account_type?: string; status?: string }): RegistrationFollowUpStage {
  if (lead.registration_stage && isRegistrationFollowUpStage(lead.registration_stage)) {
    return lead.registration_stage;
  }
  return lead.account_type === 'user' ? 'squad_pending'
    : lead.status === 'waitlisted' ? 'waitlisted' : lead.status === 'draft' ? 'squad_incomplete' : 'payment_pending';
}

const registrationStatus = (lead: Parameters<typeof registrationStageFor>[0]) =>
  lead.account_type === 'manual' && Object.hasOwn(crmManualStatusLabels, lead.registration_stage || '')
    ? crmManualStatusLabels[lead.registration_stage as keyof typeof crmManualStatusLabels]
    : registrationFollowUpLabels[registrationStageFor(lead)];

export default function HelpdeskLeads({ apiBase, token }: Props) {
  const [source, setSource] = useState<'registration' | 'manual'>('registration');
  const [loadedSource, setLoadedSource] = useState('registration');
  const [addOpen, setAddOpen] = useState(false);
  const [leadAdded, setLeadAdded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [registrationStage, setRegistrationStage] = useState<RegistrationFollowUpStage | ''>('');
  const [queue, setQueue] = useState<CrmQueue | ''>('');
  const [loadedQueue, setLoadedQueue] = useState<CrmQueue | ''>('');
  const [owners, setOwners] = useState<CrmOwner[]>([]);
  const [viewerId, setViewerId] = useState('');
  const [ownersStatus, setOwnersStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshAfterEditor, setRefreshAfterEditor] = useState(false);
  const [loadedStage, setLoadedStage] = useState<RegistrationFollowUpStage | ''>('');
  const requestId = useRef(0);
  const foregroundRequestId = useRef(0);
  const backgroundRequestId = useRef(0);
  const editor = useRef({ open: false, generation: 0 });
  const [leads, setLeads] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 10;
  const [selectedId, setSelectedId] = useState('');
  const [stage, setStage] = useState('new');
  const [followUp, setFollowUp] = useState('');
  const [followUpTime, setFollowUpTime] = useState('');
  const [owner, setOwner] = useState('');
  const [channel, setChannel] = useState<CrmContactChannel | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingLead, setSavingLead] = useState(false);
  const saveInFlight = useRef(false);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ query: string; registrationStage: RegistrationFollowUpStage | ''; queue: CrmQueue | ''; source: string; page: number; message: string } | null>(null);
  const resultsMatchFilter = loadedQuery === activeQuery && loadedStage === registrationStage && loadedQueue === queue && loadedSource === source;
  const [saveMessage, setSaveMessage] = useState('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' }), [token]);
  const loadOwners = useCallback(async (signal?: AbortSignal) => {
    setOwnersStatus('loading');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/leads/owners`, { headers, signal });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.owners)) throw new Error('Could not load lead owners.');
      if (!signal?.aborted) { setOwners(data.owners); setViewerId(data.viewerId || ''); setOwnersStatus('ready'); }
    } catch { if (!signal?.aborted) setOwnersStatus('error'); }
  }, [apiBase, headers]);
  useEffect(() => {
    const controller = new AbortController();
    void loadOwners(controller.signal);
    return () => controller.abort();
  }, [loadOwners]);
  const load = useCallback(async (search = '', requestedPage = 1, silent = false) => {
    if (editor.current.open || (silent && (foregroundRequestId.current || backgroundRequestId.current))) return;
    const generation = editor.current.generation;
    const id = ++requestId.current;
    const isCurrent = () => id === requestId.current && generation === editor.current.generation;
    if (silent) backgroundRequestId.current = id;
    else { foregroundRequestId.current = id; setBusy(true); setLoadFailure(null); }
    try {
      const params = new URLSearchParams({ page: String(requestedPage), pageSize: String(pageSize) });
      if (search) params.set('q', search);
      if (source === 'manual') params.set('source', 'manual');
      if (source === 'registration' && registrationStage) params.set('registrationStage', registrationStage);
      if (queue) params.set('queue', queue);
      const response = await fetch(`${apiBase}/api/helpdesk/leads?${params}`, { headers });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.leads)) throw new Error(data.error || 'Unable to load leads.');
      if (!isCurrent()) return;
      setLeads(data.leads); setPage(Number(data.page) || requestedPage); setTotal(Number(data.total) || 0);
      setLoadedSource(source);
      setLoadedQuery(search);
      setLoadedStage(registrationStage);
      setLoadedQueue(queue);
      setLoadFailure(failure => failure?.query === search && failure.registrationStage === registrationStage && failure.queue === queue && failure.source === source && failure.page === requestedPage ? null : failure);
    } catch (error: any) {
      if (isCurrent() && !silent) setLoadFailure({ query: search, registrationStage, queue, source, page: requestedPage, message: error.message || 'Unable to load leads.' });
    } finally {
      if (silent && id === backgroundRequestId.current) backgroundRequestId.current = 0;
      if (!silent && id === foregroundRequestId.current) {
        foregroundRequestId.current = 0;
        if (id === requestId.current) setBusy(false);
      }
    }
  }, [apiBase, headers, registrationStage, queue, source]);
  useEffect(() => {
    void load(activeQuery, 1);
    return () => { requestId.current++; };
  }, [load, activeQuery, reloadKey]);
  useEffect(() => {
    if (selectedId || addOpen || busy) return;
    const refresh = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(activeQuery, resultsMatchFilter ? page : 1, true);
    }, 30000);
    return () => window.clearInterval(refresh);
  }, [load, activeQuery, page, resultsMatchFilter, selectedId, addOpen, busy]);
  const openLead = (id: string) => {
    // Invalidate responses started before this editor opened, even if it closes before they finish.
    editor.current.open = true;
    editor.current.generation++;
    setSaveMessage('');
    setSelectedId(id);
  };
  const closeLead = () => {
    if (saveInFlight.current) return;
    editor.current.open = false;
    setSelectedId('');
    if (refreshAfterEditor) {
      setRefreshAfterEditor(false);
      void load(activeQuery, page);
    }
  };
  const selected = leads.find((lead) => lead.id === selectedId) || null;
  useEffect(() => {
    setStage(selected?.lead?.stage || 'new');
    setFollowUp(selected?.lead?.next_follow_up_at || '');
    setFollowUpTime(selected?.lead?.follow_up_time?.slice(0, 5) || '');
    setOwner(selected?.lead?.owner_id || '');
    setChannel('');
    setNote('');
  }, [selectedId]);

  const save = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (!selected || saveInFlight.current) return;
    saveInFlight.current = true;
    setSavingLead(true); setSaveMessage('');
    try {
      const recordId = selected.account_type === 'user' ? `user:${selected.user_id}` : selected.id;
      const response = await fetch(`${apiBase}/api/helpdesk/leads/${encodeURIComponent(recordId)}`, { method: 'PUT', headers, body: JSON.stringify({
        stage, nextFollowUpAt: followUp || null, followUpTime: followUp && followUpTime ? followUpTime : null,
        ...(owner !== (selected.lead?.owner_id || '') ? { ownerId: owner || null } : {}),
        ...(channel ? { channel } : {}), expectedUpdatedAt: selected.lead?.updated_at ?? null, note,
      }) });
      const data = await response.json();
      if (response.status === 409) setRefreshAfterEditor(true);
      if (!response.ok || !data.success || !data.lead) throw new Error(data.error || 'Unable to save lead details.');
      const { notes: savedNotes, ...tracking } = data.lead;
      setLeads(items => items.map(item => item.id === selected.id ? {
        ...item,
        lead: tracking,
        notes: [...new Map([...(item.notes || []), ...(savedNotes || [])].map(entry => [entry.id, entry])).values()],
      } : item));
      setNote(''); setChannel(''); setRefreshAfterEditor(true); setSaveMessage('Lead details saved.');
    } catch (error: any) { setSaveMessage(error.message || 'Unable to save lead details.'); }
    finally {
      saveInFlight.current = false;
      setSavingLead(false);
    }
  };
  const phone = String(selected?.captain_phone || selected?.participants?.find((person: any) => person.is_captain)?.phone || '').replace(/\D/g, '');
  const waPhone = phone.length === 10 ? `91${phone}` : phone;
  const visibleLeads = resultsMatchFilter ? leads : [];
  const currentFailure = loadFailure?.query === activeQuery && loadFailure.registrationStage === registrationStage && loadFailure.queue === queue && loadFailure.source === source ? loadFailure : null;
  const ownerNames = useMemo(() => new Map(owners.map(item => [item.id, item.name])), [owners]);
  const ownerName = (id?: string) => id ? selected?.staff_names?.[id] || ownerNames.get(id) || 'Staff member' : 'Unassigned';
  const lastContact = latestCompletedCrmContact(selected?.notes || selected?.lead?.notes);
  const outreachBlocked = selected?.unsubscribed_from_reminders ? 'This squad opted out of registration reminders. Don’t use a follow-up draft to contact them.'
    : ['converted', 'not_interested'].includes(selected?.lead?.stage) ? 'This follow-up is closed. Reopen it before preparing another draft.' : undefined;
  const timeline = selected ? [...registrationEvents(selected), ...(selected.notes || selected.lead?.notes || [])]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))) : [];
  const eventLabel = (item: any) => {
    if (item.kind === 'system') return item.label;
    if (item.kind === 'assignment') return item.owner_id ? `Assigned to ${ownerName(item.owner_id)}` : 'Owner cleared';
    if (item.kind === 'follow_up') return `Follow-up: ${stageLabel(item.stage)}${item.date ? ` · ${formatFollowUp(item.date, item.time)}` : ''}`;
    if (item.kind === 'contact') return `${crmContactChannels[item.channel as CrmContactChannel] || 'Contact'} logged · ${stageLabel(item.stage)}`;
    return 'Internal note';
  };
  const listMessage = currentFailure?.message || (resultsMatchFilter && !busy && !visibleLeads.length
    ? ((registrationStage || queue) ? 'No leads matched your filters.' : activeQuery ? (source === 'manual' ? 'No manual leads matched your search.' : 'No accounts matched your search.') : source === 'manual' ? 'No manual leads yet.' : 'No pending registration leads were found.')
    : '');
  const openFollowUps = visibleLeads.filter((lead) => lead.lead?.next_follow_up_at).length;
  const totalPages = resultsMatchFilter ? Math.max(1, Math.ceil(total / pageSize)) : 1;

  const changeSource = (next: 'registration' | 'manual') => {
    setSource(next); setRegistrationStage(''); setQueue(''); setQuery(''); setActiveQuery(''); setLeadAdded(false);
  };

  return <div className="helpdesk-workspace">
    <section className="dashboard-panel dashboard-workspace-panel">
      <div className="helpdesk-leads-hero crm-board-head">
        <div><p className="dashboard-eyebrow">CRM · LEAD FOLLOW-UP</p><h1 className="dashboard-panel-title">Manage leads</h1>
          <p className="dashboard-panel-copy">Track prospects and follow up on incomplete registrations.</p></div>
        <button className="btn-builder-orange crm-board-add" type="button" onClick={() => { setLeadAdded(false); setAddOpen(true); }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          Add manual lead
        </button>
      </div>
      <div className="crm-board-toolbar">
        <div className="crm-lead-source-actions" role="group" aria-label="Lead source">
          <button type="button" aria-pressed={source === 'registration'} onClick={() => { if (source !== 'registration') changeSource('registration'); }}>Registration leads</button>
          <button type="button" aria-pressed={source === 'manual'} onClick={() => { if (source !== 'manual') changeSource('manual'); }}>Manual leads</button>
        </div>
        <div className="crm-board-counts" aria-label="Current page summary">
          <span><strong>{resultsMatchFilter ? visibleLeads.length : '—'}</strong> shown</span>
          <span><strong>{resultsMatchFilter ? openFollowUps : '—'}</strong> with callbacks</span>
        </div>
      </div>
      {leadAdded && <p className="crm-board-saved" role="status"><strong>Manual lead saved.</strong> Open it below to add a note or set a callback.</p>}
      <form className="helpdesk-search helpdesk-leads-search" onSubmit={(event) => { event.preventDefault(); setActiveQuery(query.trim()); if (activeQuery === query.trim()) void load(activeQuery, 1); }}>
        <input className="dashboard-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email, phone, organization, or squad" aria-label="Search leads" />
        {source === 'registration' && <label className="helpdesk-registration-filter">Registration stage
          <select className="dashboard-control" value={registrationStage}
            onChange={(event) => {
              const value = event.target.value;
              setRegistrationStage(isRegistrationFollowUpStage(value) ? value : '');
            }}>
            <option value="">All registration stages</option>
            {Object.entries(registrationFollowUpLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
        <label className="helpdesk-registration-filter">Follow-up queue
          <select className="dashboard-control" value={queue} onChange={(event) => setQueue(event.target.value as CrmQueue | '')}>
            <option value="">All follow-ups</option>
            {Object.entries(crmQueues).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Loading…' : 'Search'}</button>
        {(query || activeQuery) && <button className="btn-builder-white" type="button" disabled={busy} onClick={() => { setQuery(''); setActiveQuery(''); if (!activeQuery) void load('', 1); }}>Clear</button>}
      </form>
      <div className="helpdesk-leads-list-head"><div><h2>{source === 'manual' ? 'Manual lead follow-up' : 'Registration follow-up'}</h2><p>{source === 'manual' ? 'People your staff added. Registration matches appear here without affecting signup.' : 'Filter by registration stage to see who still needs to create a squad or complete checkout.'}</p></div><span>{busy ? 'Refreshing…' : resultsMatchFilter ? `${total} total` : '—'}</span></div>
      {listMessage && <p className="helpdesk-message" role="status">{listMessage}</p>}
      {source === 'manual' && resultsMatchFilter && !busy && !currentFailure && !activeQuery && !queue && !visibleLeads.length &&
        <p className="dashboard-panel-copy">Use Add manual lead to save a name and mobile number, then set a callback when you’re ready.</p>}
      {currentFailure && <button className="btn-builder-white" type="button" disabled={busy}
        onClick={() => void load(currentFailure.query, currentFailure.page)}>Retry loading leads</button>}
      <div className="helpdesk-leads-table-wrap"><table className="helpdesk-leads-table crm-tracking-table"><thead><tr>
        <th>Name / Squad</th><th>Registration stage</th><th>Follow-up status</th><th>Owner</th><th>Next follow-up</th><th><span className="sr-only">Open account</span></th>
      </tr></thead><tbody>{visibleLeads.map((lead) => {
        const age = stageAge(lead.stage_since);
        const overdue = matchesCrmQueue(lead.lead, 'overdue', viewerId);
        return <tr key={`${lead.account_type}:${lead.account_id}`} onClick={() => openLead(lead.id)} tabIndex={0}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openLead(lead.id); } }}>
          <td><div className="helpdesk-table-name"><span className="helpdesk-lead-avatar">{String(lead.captain_name || '?').trim().slice(0, 1).toUpperCase()}</span><div><strong>{lead.captain_name || 'Unnamed lead'}</strong><span className="helpdesk-table-squad">{lead.account_type === 'manual' ? lead.organization || 'Manual lead' : lead.account_type === 'user' ? 'No squad' : lead.team_name || 'Squad'}</span></div></div></td>
          <td><strong className="crm-mobile-label" aria-hidden="true">Registration</strong>{registrationStatus(lead)}{age && <span className="crm-row-detail">{age}</span>}</td>
          <td><strong className="crm-mobile-label" aria-hidden="true">Follow-up</strong><span className={`helpdesk-stage-badge stage-${lead.lead?.stage || 'new'}`}>{stageLabel(lead.lead?.stage || 'new')}</span></td>
          <td><strong className="crm-mobile-label" aria-hidden="true">Owner</strong>{lead.staff_names?.[lead.lead?.owner_id] || ownerName(lead.lead?.owner_id)}</td>
          <td><strong className="crm-mobile-label" aria-hidden="true">Next follow-up</strong>{formatFollowUp(lead.lead?.next_follow_up_at, lead.lead?.follow_up_time)}{overdue && <span className="crm-row-detail crm-overdue">Overdue</span>}</td>
          <td className="crm-row-chevron"><span className="helpdesk-lead-chevron" aria-hidden="true">›</span></td>
        </tr>;
      })}</tbody></table></div>
      {totalPages > 1 && <nav className="helpdesk-pagination" aria-label="Lead list pages"><span>Page {page} of {totalPages}</span><div><button type="button" className="btn-builder-white" disabled={busy || page <= 1} onClick={() => void load(activeQuery, page - 1)}>Previous</button><button type="button" className="btn-builder-white" disabled={busy || page >= totalPages} onClick={() => void load(activeQuery, page + 1)}>Next</button></div></nav>}
    </section>
    {addOpen && <CrmManualLeadForm apiBase={apiBase} headers={headers} onClose={() => setAddOpen(false)}
      onSaved={() => { setAddOpen(false); changeSource('manual'); setLeadAdded(true); setReloadKey(key => key + 1); }} />}
    <ModalPortal isOpen={Boolean(selected)} onClose={closeLead} maxWidth="640px" ariaLabel="Lead account details">
    {selected && <section className="helpdesk-lead-dialog crm-lead-detail">
      <header className="dashboard-action-dialog-header helpdesk-lead-dialog-head">
        <span className="helpdesk-lead-avatar large" aria-hidden="true">{String(selected.captain_name || '?').trim().slice(0, 1).toUpperCase()}</span>
        <div className="helpdesk-lead-dialog-title">
          <p className="dashboard-eyebrow">{selected.account_type === 'manual' ? 'MANUAL LEAD' : selected.account_type === 'user' ? 'USER ACCOUNT' : 'SQUAD ACCOUNT'}</p>
          <h2 id="helpdesk-lead-dialog-title" tabIndex={-1} data-dialog-initial-focus>{selected.captain_name || 'Lead details'}</h2>
          <p className="crm-lead-detail-context">{selected.account_type === 'manual' ? selected.organization || 'CRM prospect' : selected.team_name || 'Participant account'}{selected.public_id ? ` · ${selected.public_id}` : ''}{selected.matched_public_id ? ` · ${selected.matched_public_id}` : ''}</p>
          <div className="helpdesk-lead-header-badges">
            <span className={`helpdesk-stage-badge stage-${selected.lead?.stage || 'new'}`}>{stageLabel(selected.lead?.stage || 'new')}</span>
            <span className="helpdesk-pending-badge">{registrationStatus(selected)}</span>
          </div>
        </div>
        <button type="button" className="helpdesk-dialog-close" aria-label="Close lead details" disabled={savingLead} onClick={(event) => { event.preventDefault(); event.stopPropagation(); closeLead(); }}>×</button>
      </header>
      <div className="helpdesk-lead-dialog-body" role="region" aria-label="Lead contact, follow-up and activity" tabIndex={0}>
      <section className="helpdesk-lead-section helpdesk-lead-contact" aria-labelledby="crm-lead-contact-title">
        <div className="helpdesk-lead-section-heading"><h3 id="crm-lead-contact-title">Contact</h3></div>
        <div className="helpdesk-contact-summary">
          <div><span>Email</span><strong>{selected.captain_email || '—'}</strong></div>
          <div><span>Phone</span><strong>{selected.captain_phone || selected.participants?.find((person: any) => person.is_captain)?.phone || '—'}</strong></div>
          <div><span>Created</span><strong>{selected.created_at ? new Date(selected.created_at).toLocaleDateString() : '—'}</strong></div>
        </div>
        <div className="helpdesk-contact-actions">
          {selected.captain_email && <a className="btn-builder-white" href={`mailto:${selected.captain_email}`}>Email</a>}
          {phone && <a className="btn-builder-white" href={`tel:${phone}`}>Call</a>}
          {waPhone.length >= 10 && <a className="btn-builder-white" href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        </div>
        <p className="crm-last-contact">{lastContact
          ? <>Last logged contact: <strong>{crmContactChannels[lastContact.channel]}</strong> · {istDateTime.format(new Date(lastContact.created_at))} IST{lastContact.author_id ? ` · ${ownerName(lastContact.author_id)}` : ''}</>
          : 'No completed contact logged.'}</p>
      </section>
      {selected.account_type !== 'manual' && <CrmOutreach key={`outreach:${selected.id}`} stage={registrationStageFor(selected)} email={selected.captain_email}
        phone={selected.captain_phone || selected.participants?.find((person: any) => person.is_captain)?.phone} blocked={outreachBlocked} />}
      {selected.account_type === 'squad' && <CrmPaymentGuidance key={selected.id} apiBase={apiBase} token={token} teamId={selected.id} />}
      {selected.participants?.length > 0 && <div className="helpdesk-lead-section"><h3>Participants</h3><div className="helpdesk-lead-participants">{selected.participants.map((person: any) => <div key={person.id}><strong>{person.name || 'Participant'}</strong><span>{person.is_captain ? 'Captain · ' : ''}{person.email || person.phone || 'No contact on file'}</span></div>)}</div></div>}
      <form id="crm-lead-follow-up" onSubmit={save} className="helpdesk-lead-form">
        <div className="helpdesk-lead-section-heading"><div><h3>Follow-up</h3><p>Assign the lead and record the next action. This does not change the registration or payment status.</p></div></div><div className="helpdesk-actions">
          <label>Follow-up status<select aria-label="Follow-up status" className="dashboard-control" disabled={savingLead} value={stage} onChange={(event) => setStage(event.target.value)}>{stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Lead owner<select className="dashboard-control" disabled={savingLead || ownersStatus !== 'ready'} value={owner} onChange={(event) => setOwner(event.target.value)}>
            <option value="">Unassigned</option>
            {owner && !ownerNames.has(owner) && <option value={owner}>{ownerName(owner)} (not assignable)</option>}
            {owners.map(item => <option key={item.id} value={item.id}>{item.name}{item.id === viewerId ? ' (me)' : ''}</option>)}
          </select></label>
          <label>Next follow-up date (IST)<input className="dashboard-control" type="date" disabled={savingLead} value={followUp}
            onChange={(event) => { const date = event.target.value; setFollowUp(date); if (!date) setFollowUpTime(''); }} /></label>
          <label>Time (IST, optional)<input className="dashboard-control" type="time" disabled={savingLead || !followUp} value={followUpTime}
            onChange={(event) => setFollowUpTime(event.target.value)} /></label>
          <label>Log completed contact<select className="dashboard-control" disabled={savingLead} value={channel} onChange={event => setChannel(event.target.value as CrmContactChannel | '')}>
            <option value="">No contact to log</option>
            {Object.entries(crmContactChannels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        {ownersStatus === 'error' && <button type="button" className="btn-builder-white" disabled={savingLead} onClick={() => void loadOwners()}>Retry loading lead owners</button>}
        <label className="helpdesk-note-label">Internal note<textarea className="dashboard-control" disabled={savingLead} value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} placeholder="Add a conversation summary or agreed next step…" /></label>
      </form>
      <div className="helpdesk-lead-section">
        <div className="helpdesk-lead-section-heading"><div><h3>Activity timeline</h3><p>Registration milestones and private staff activity. Opening a contact link does not log it as completed.</p></div><span>{timeline.length}</span></div>
        {timeline.length ? <div className="helpdesk-notes-timeline">{timeline.map((item: any, index) => <article key={item.id || `legacy-${index}`}>
          <span className="helpdesk-note-dot" aria-hidden="true" />
          <strong>{eventLabel(item)}</strong>
          <time dateTime={item.created_at}>{item.created_at && Number.isFinite(Date.parse(item.created_at)) ? `${istDateTime.format(new Date(item.created_at))} IST` : 'Time not recorded'}
            {item.kind !== 'system' && item.author_id ? ` · ${ownerName(item.author_id)}` : ''}</time>
          {item.note && <p>{item.note}</p>}
        </article>)}</div> : <p className="helpdesk-notes-empty">No activity recorded yet.</p>}
      </div>
      </div>
      <footer className="crm-lead-detail-footer">
        {saveMessage && <p role="status">{saveMessage}</p>}
        <button type="submit" form="crm-lead-follow-up" className="btn-builder-orange" disabled={savingLead}>{savingLead ? 'Saving…' : 'Save follow-up'}</button>
      </footer>
    </section>}
    </ModalPortal>
  </div>;
}
