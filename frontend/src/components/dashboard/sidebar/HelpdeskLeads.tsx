import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isRegistrationFollowUpStage, registrationFollowUpLabels, type RegistrationFollowUpStage } from '../../../../../shared/registration-follow-up';
import ModalPortal from '../ModalPortal';

type Props = { apiBase: string; token: string | null };
const stages = [
  ['new', 'New'], ['contacted', 'Contacted'], ['interested', 'Interested'],
  ['follow_up', 'Follow up'], ['converted', 'Converted'], ['not_interested', 'Not interested'],
];

function registrationStatus(lead: { registration_stage?: string; account_type?: string; status?: string }) {
  if (lead.registration_stage && isRegistrationFollowUpStage(lead.registration_stage)) {
    return registrationFollowUpLabels[lead.registration_stage];
  }
  return registrationFollowUpLabels[lead.account_type === 'user' ? 'squad_pending'
    : lead.status === 'waitlisted' ? 'waitlisted' : lead.status === 'draft' ? 'squad_incomplete' : 'payment_pending'];
}

export default function HelpdeskLeads({ apiBase, token }: Props) {
  const [query, setQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [registrationStage, setRegistrationStage] = useState<RegistrationFollowUpStage | ''>('');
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
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingLead, setSavingLead] = useState(false);
  const saveInFlight = useRef(false);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ query: string; registrationStage: RegistrationFollowUpStage | ''; page: number; message: string } | null>(null);
  const resultsMatchFilter = loadedQuery === activeQuery && loadedStage === registrationStage;
  const [saveMessage, setSaveMessage] = useState('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' }), [token]);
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
      if (registrationStage) params.set('registrationStage', registrationStage);
      const response = await fetch(`${apiBase}/api/helpdesk/leads?${params}`, { headers });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.leads)) throw new Error(data.error || 'Unable to load leads.');
      if (!isCurrent()) return;
      setLeads(data.leads); setPage(Number(data.page) || requestedPage); setTotal(Number(data.total) || 0);
      setLoadedQuery(search);
      setLoadedStage(registrationStage);
      setLoadFailure(failure => failure?.query === search && failure.registrationStage === registrationStage && failure.page === requestedPage ? null : failure);
    } catch (error: any) {
      if (isCurrent() && !silent) setLoadFailure({ query: search, registrationStage, page: requestedPage, message: error.message || 'Unable to load leads.' });
    } finally {
      if (silent && id === backgroundRequestId.current) backgroundRequestId.current = 0;
      if (!silent && id === foregroundRequestId.current) {
        foregroundRequestId.current = 0;
        if (id === requestId.current) setBusy(false);
      }
    }
  }, [apiBase, headers, registrationStage]);
  useEffect(() => {
    void load(activeQuery, 1);
    return () => { requestId.current++; };
  }, [load, activeQuery]);
  useEffect(() => {
    if (selectedId || busy) return;
    const refresh = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(activeQuery, resultsMatchFilter ? page : 1, true);
    }, 30000);
    return () => window.clearInterval(refresh);
  }, [load, activeQuery, page, resultsMatchFilter, selectedId, busy]);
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
  };
  const selected = leads.find((lead) => lead.id === selectedId) || null;
  useEffect(() => {
    setStage(selected?.lead?.stage || 'new');
    setFollowUp(selected?.lead?.next_follow_up_at || '');
    setNote('');
  }, [selectedId]);

  const save = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (!selected || saveInFlight.current) return;
    saveInFlight.current = true;
    setSavingLead(true); setSaveMessage('');
    try {
      const recordId = selected.account_type === 'user' ? `user:${selected.user_id}` : selected.id;
      const response = await fetch(`${apiBase}/api/helpdesk/leads/${encodeURIComponent(recordId)}`, { method: 'PUT', headers, body: JSON.stringify({ stage, nextFollowUpAt: followUp || null, note }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save lead details.');
      setLeads((items) => items.map((item) => item.id === selected.id ? { ...item, lead: data.lead, notes: data.lead.notes || [] } : item));
      setNote(''); setSaveMessage('Lead details saved.');
    } catch (error: any) { setSaveMessage(error.message || 'Unable to save lead details.'); }
    finally {
      saveInFlight.current = false;
      setSavingLead(false);
    }
  };
  const phone = String(selected?.captain_phone || selected?.participants?.find((person: any) => person.is_captain)?.phone || '').replace(/\D/g, '');
  const waPhone = phone.length === 10 ? `91${phone}` : phone;
  const stageLabel = (value: string) => stages.find(([key]) => key === value)?.[1] || 'New';
  const visibleLeads = resultsMatchFilter ? leads : [];
  const currentFailure = loadFailure?.query === activeQuery && loadFailure.registrationStage === registrationStage ? loadFailure : null;
  const listMessage = currentFailure?.message || (resultsMatchFilter && !busy && !visibleLeads.length
    ? (registrationStage ? 'No leads matched your filters.' : activeQuery ? 'No accounts matched your search.' : 'No pending registration leads were found.')
    : '');
  const openFollowUps = visibleLeads.filter((lead) => lead.lead?.next_follow_up_at).length;
  const totalPages = resultsMatchFilter ? Math.max(1, Math.ceil(total / pageSize)) : 1;

  return <div className="helpdesk-workspace">
    <section className="dashboard-panel dashboard-workspace-panel">
      <div className="helpdesk-leads-hero"><div><p className="dashboard-eyebrow">// PRIVATE SUPPORT DESK</p><h1 className="dashboard-panel-title">Manage leads</h1><p className="dashboard-panel-copy">Only accounts without a squad and squads with incomplete registration.</p></div><div className="helpdesk-leads-stats"><div><strong>{resultsMatchFilter ? visibleLeads.length : '—'}</strong><span>Accounts shown</span></div><div><strong>{resultsMatchFilter ? openFollowUps : '—'}</strong><span>Follow-ups set</span></div></div></div>
      <form className="helpdesk-search helpdesk-leads-search" onSubmit={(event) => { event.preventDefault(); setActiveQuery(query.trim()); if (activeQuery === query.trim()) void load(activeQuery, 1); }}>
        <input className="dashboard-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email, phone, organization, or squad" aria-label="Search leads" />
        <label className="helpdesk-registration-filter">Registration stage
          <select className="dashboard-control" value={registrationStage}
            onChange={(event) => {
              const value = event.target.value;
              setRegistrationStage(isRegistrationFollowUpStage(value) ? value : '');
            }}>
            <option value="">All registration stages</option>
            {Object.entries(registrationFollowUpLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Loading…' : 'Search'}</button>
        {(query || activeQuery) && <button className="btn-builder-white" type="button" disabled={busy} onClick={() => { setQuery(''); setActiveQuery(''); if (!activeQuery) void load('', 1); }}>Clear</button>}
      </form>
      <div className="helpdesk-leads-list-head"><div><h2>Registration follow-up</h2><p>Filter by registration stage to see who still needs to create a squad or complete checkout.</p></div><span>{busy ? 'Refreshing…' : resultsMatchFilter ? `${total} total` : '—'}</span></div>
      {listMessage && <p className="helpdesk-message" role="status">{listMessage}</p>}
      {currentFailure && <button className="btn-builder-white" type="button" disabled={busy}
        onClick={() => void load(currentFailure.query, currentFailure.page)}>Retry loading leads</button>}
      <div className="helpdesk-leads-table-wrap"><table className="helpdesk-leads-table"><thead><tr><th>Name</th><th>Registration stage</th><th>Squad / User</th><th>Lead Stage</th><th>Next Follow-up</th><th><span className="sr-only">Open account</span></th></tr></thead><tbody>{visibleLeads.map((lead) => <tr key={`${lead.account_type}:${lead.account_id}`} onClick={() => openLead(lead.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openLead(lead.id); } }}><td><div className="helpdesk-table-name"><span className="helpdesk-lead-avatar">{String(lead.captain_name || '?').trim().slice(0, 1).toUpperCase()}</span><strong>{lead.captain_name || 'Unnamed lead'}</strong></div></td><td>{registrationStatus(lead)}</td><td><span className={`helpdesk-type-badge ${lead.account_type}`}>{lead.account_type === 'user' ? 'User' : 'Squad'}</span><span className="helpdesk-table-squad">{lead.account_type === 'user' ? (lead.team_name === 'No squad linked' ? 'No squad' : lead.team_name || 'No squad') : (lead.team_name || '—')}</span></td><td><span className={`helpdesk-stage-badge stage-${lead.lead?.stage || 'new'}`}>{stageLabel(lead.lead?.stage || 'new')}</span></td><td>{lead.lead?.next_follow_up_at ? new Date(`${lead.lead.next_follow_up_at}T00:00:00`).toLocaleDateString() : '—'}</td><td><span className="helpdesk-lead-chevron" aria-hidden="true">›</span></td></tr>)}</tbody></table></div>
      {totalPages > 1 && <nav className="helpdesk-pagination" aria-label="Lead list pages"><span>Page {page} of {totalPages}</span><div><button type="button" className="btn-builder-white" disabled={busy || page <= 1} onClick={() => void load(activeQuery, page - 1)}>Previous</button><button type="button" className="btn-builder-white" disabled={busy || page >= totalPages} onClick={() => void load(activeQuery, page + 1)}>Next</button></div></nav>}
    </section>
    <ModalPortal isOpen={Boolean(selected)} onClose={closeLead} maxWidth="640px" ariaLabel="Lead account details">
    {selected && <section className="helpdesk-lead-dialog">
      <header className="dashboard-action-dialog-header helpdesk-lead-dialog-head"><div className="helpdesk-lead-avatar large">{String(selected.captain_name || '?').trim().slice(0, 1).toUpperCase()}</div><div className="helpdesk-lead-dialog-title"><p className="dashboard-eyebrow">{selected.account_type === 'user' ? 'USER ACCOUNT' : 'SQUAD ACCOUNT'}</p><h2 id="helpdesk-lead-dialog-title">{selected.captain_name || 'Lead details'}</h2><p>{selected.team_name || 'Participant account'}{selected.public_id ? ` · ${selected.public_id}` : ''}</p></div><div className="helpdesk-lead-header-badges"><span className={`helpdesk-stage-badge stage-${selected.lead?.stage || 'new'}`}>{stageLabel(selected.lead?.stage || 'new')}</span><span className="helpdesk-pending-badge">{registrationStatus(selected)}</span></div><button type="button" className="helpdesk-dialog-close" aria-label="Close lead details" disabled={savingLead} onClick={(event) => { event.preventDefault(); event.stopPropagation(); closeLead(); }}>×</button></header>
      <div className="helpdesk-lead-dialog-body">
      <section className="helpdesk-lead-section helpdesk-lead-contact"><div className="helpdesk-lead-section-heading"><h3>Contact</h3></div><div className="helpdesk-contact-summary"><div><span>Email</span><strong>{selected.captain_email || '—'}</strong></div><div><span>Phone</span><strong>{selected.captain_phone || selected.participants?.find((person: any) => person.is_captain)?.phone || '—'}</strong></div><div><span>Created</span><strong>{selected.created_at ? new Date(selected.created_at).toLocaleDateString() : '—'}</strong></div></div><div className="helpdesk-contact-actions">{selected.captain_email && <a className="btn-builder-white" href={`mailto:${selected.captain_email}`}>Email</a>}{phone && <a className="btn-builder-white" href={`tel:${phone}`}>Call</a>}{waPhone.length >= 10 && <a className="btn-builder-white" href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}</div></section>
      {selected.participants?.length > 0 && <div className="helpdesk-lead-section"><h3>Participants</h3><div className="helpdesk-lead-participants">{selected.participants.map((person: any) => <div key={person.id}><strong>{person.name || 'Participant'}</strong><span>{person.is_captain ? 'Captain · ' : ''}{person.email || person.phone || 'No contact on file'}</span></div>)}</div></div>}
      <form onSubmit={save} className="helpdesk-lead-form">
        <div className="helpdesk-lead-section-heading"><div><h3>Follow-up</h3><p>Track the conversation and set a reminder date.</p></div></div><div className="helpdesk-actions">
          <label>Stage<select aria-label="Follow-up stage" className="dashboard-control" disabled={savingLead} value={stage} onChange={(event) => setStage(event.target.value)}>{stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Next follow-up<input className="dashboard-control" type="date" disabled={savingLead} value={followUp} onChange={(event) => setFollowUp(event.target.value)} /></label>
        </div>
        <label className="helpdesk-note-label">Internal note<textarea className="dashboard-control" disabled={savingLead} value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} placeholder="Add a conversation summary or agreed next step…" /></label>
        <div className="helpdesk-save-row">{saveMessage && <span role="status">{saveMessage}</span>}<button type="submit" className="btn-builder-orange" disabled={savingLead}>{savingLead ? 'Saving…' : 'Save follow-up'}</button></div>
      </form>
      <div className="helpdesk-lead-section"><div className="helpdesk-lead-section-heading"><div><h3>Notes history</h3><p>Private notes for helpdesk staff.</p></div><span>{(selected.notes || selected.lead?.notes || []).length}</span></div>{(selected.notes || selected.lead?.notes || []).length ? <div className="helpdesk-notes-timeline">{[...(selected.notes || selected.lead.notes)].reverse().map((item: any) => <article key={item.id}><span className="helpdesk-note-dot"/><time>{new Date(item.created_at).toLocaleString()}</time><p>{item.note}</p></article>)}</div> : <p className="helpdesk-notes-empty">No internal notes yet. Add one above to keep the conversation history here.</p>}</div>
      </div>
    </section>}
    </ModalPortal>
  </div>;
}
