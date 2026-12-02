import React, { useEffect, useMemo, useState } from 'react';
import ModalPortal from '../ModalPortal';

type Props = { apiBase: string; token: string | null };
const stages = [
  ['new', 'New'], ['contacted', 'Contacted'], ['interested', 'Interested'],
  ['follow_up', 'Follow up'], ['converted', 'Converted'], ['not_interested', 'Not interested'],
];

export default function HelpdeskLeads({ apiBase, token }: Props) {
  const [query, setQuery] = useState('');
  const [leads, setLeads] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [stage, setStage] = useState('new');
  const [followUp, setFollowUp] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const headers = useMemo(() => ({ Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' }), [token]);
  const load = async (search = '') => {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/leads${search ? `?q=${encodeURIComponent(search)}` : ''}`, { headers });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load leads.');
      setLeads(data.leads || []);
      setSelectedId((current) => (data.leads || []).some((lead: any) => lead.id === current) ? current : '');
      if (!data.leads?.length) setMessage(search ? 'No accounts matched your search.' : 'No participant or captain accounts were found.');
    } catch (error: any) { setMessage(error.message || 'Unable to load leads.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, [apiBase, token]);
  const selected = leads.find((lead) => lead.id === selectedId) || null;
  useEffect(() => {
    setStage(selected?.lead?.stage || 'new');
    setFollowUp(selected?.lead?.next_follow_up_at || '');
    setNote('');
  }, [selectedId, leads]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setMessage('');
    try {
      const recordId = selected.account_type === 'user' ? `user:${selected.user_id}` : selected.id;
      const response = await fetch(`${apiBase}/api/helpdesk/leads/${encodeURIComponent(recordId)}`, { method: 'PUT', headers, body: JSON.stringify({ stage, nextFollowUpAt: followUp || null, note }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save lead details.');
      setLeads((items) => items.map((item) => item.id === selected.id ? { ...item, lead: data.lead, notes: data.lead.notes || [] } : item));
      setNote(''); setMessage('Lead details saved.');
    } catch (error: any) { setMessage(error.message || 'Unable to save lead details.'); }
    finally { setBusy(false); }
  };
  const phone = String(selected?.captain_phone || selected?.participants?.find((person: any) => person.is_captain)?.phone || '').replace(/\D/g, '');
  const waPhone = phone.length === 10 ? `91${phone}` : phone;
  const stageLabel = (value: string) => stages.find(([key]) => key === value)?.[1] || 'New';
  const openFollowUps = leads.filter((lead) => lead.lead?.next_follow_up_at).length;

  return <div className="helpdesk-workspace">
    <section className="dashboard-panel dashboard-workspace-panel">
      <div className="helpdesk-leads-hero"><div><p className="dashboard-eyebrow">// PRIVATE SUPPORT DESK</p><h1 className="dashboard-panel-title">Manage leads</h1><p className="dashboard-panel-copy">Keep participant accounts, squads, and follow-ups organized in one place.</p></div><div className="helpdesk-leads-stats"><div><strong>{leads.length}</strong><span>Accounts shown</span></div><div><strong>{openFollowUps}</strong><span>Follow-ups set</span></div></div></div>
      <form className="helpdesk-search helpdesk-leads-search" onSubmit={(event) => { event.preventDefault(); void load(query.trim()); }}>
        <input className="dashboard-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email, phone, organization, or squad" aria-label="Search leads" />
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Loading…' : 'Search'}</button>
        {query && <button className="btn-builder-white" type="button" disabled={busy} onClick={() => { setQuery(''); void load(); }}>Clear</button>}
      </form>
      <div className="helpdesk-leads-list-head"><div><h2>Accounts</h2><p>Choose an account to view contacts and manage follow-ups.</p></div><span>{busy ? 'Refreshing…' : `${leads.length} shown`}</span></div>
      {message && <p className="helpdesk-message" role="status">{message}</p>}
      <div className="helpdesk-results" aria-label="Lead accounts">{leads.map((lead) => <button key={`${lead.account_type}:${lead.account_id}`} type="button" className="helpdesk-result helpdesk-lead-row" onClick={() => setSelectedId(lead.id)}><span className="helpdesk-lead-avatar">{String(lead.captain_name || '?').trim().slice(0, 1).toUpperCase()}</span><span className="helpdesk-lead-primary"><strong>{lead.captain_name || 'Unnamed lead'}</strong><span>{lead.captain_email || 'No email on file'}{lead.captain_phone ? ` · ${lead.captain_phone}` : ''}</span></span><span className="helpdesk-lead-context"><span className={`helpdesk-type-badge ${lead.account_type}`}>{lead.account_type === 'user' ? 'User account' : 'Squad'}</span><strong>{lead.team_name || 'Participant account'}</strong><span>{lead.account_type === 'user' ? `Squad ${lead.squad_status || 'not linked'}` : lead.status || 'Status unavailable'}</span></span><span className={`helpdesk-stage-badge stage-${lead.lead?.stage || 'new'}`}>{stageLabel(lead.lead?.stage || 'new')}</span><span className="helpdesk-lead-chevron" aria-hidden="true">›</span></button>)}</div>
    </section>
    <ModalPortal isOpen={Boolean(selected)} onClose={() => setSelectedId('')} maxWidth="780px" ariaLabel="Lead account details">
    {selected && <section className="helpdesk-lead-dialog">
      <header className="helpdesk-lead-dialog-head"><div className="helpdesk-lead-avatar large">{String(selected.captain_name || '?').trim().slice(0, 1).toUpperCase()}</div><div className="helpdesk-lead-dialog-title"><p className="dashboard-eyebrow">{selected.account_type === 'user' ? 'USER ACCOUNT' : 'SQUAD ACCOUNT'}</p><h2 id="helpdesk-lead-dialog-title">{selected.captain_name || 'Lead details'}</h2><p>{selected.team_name || 'Participant account'}{selected.public_id ? ` · ${selected.public_id}` : ''}</p></div><span className={`helpdesk-stage-badge stage-${selected.lead?.stage || 'new'}`}>{stageLabel(selected.lead?.stage || 'new')}</span><button type="button" className="helpdesk-dialog-close" aria-label="Close lead details" onClick={() => setSelectedId('')}>×</button></header>
      <div className="helpdesk-lead-dialog-body">
      <div className="helpdesk-details">
        <div><span>Email</span><strong>{selected.captain_email || '—'}</strong></div><div><span>Phone</span><strong>{selected.captain_phone || selected.participants?.find((person: any) => person.is_captain)?.phone || '—'}</strong></div>
        <div><span>Account status</span><strong>{selected.account_type === 'user' ? `Participant/captain account · ${selected.squad_status || 'no squad linked'}` : selected.status || '—'}</strong></div><div><span>Created</span><strong>{selected.created_at ? new Date(selected.created_at).toLocaleDateString() : '—'}</strong></div>
      </div>
      <div className="helpdesk-contact-actions">
        {selected.captain_email && <a className="btn-builder-white" href={`mailto:${selected.captain_email}`}>Email lead</a>}
        {phone && <a className="btn-builder-white" href={`tel:${phone}`}>Call lead</a>}
        {waPhone.length >= 10 && <a className="btn-builder-white" href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
      </div>
      {selected.participants?.length > 0 && <div className="helpdesk-lead-section"><h3>Participants</h3><div className="helpdesk-lead-participants">{selected.participants.map((person: any) => <div key={person.id}><strong>{person.name || 'Participant'}</strong><span>{person.is_captain ? 'Captain · ' : ''}{person.email || person.phone || 'No contact on file'}</span></div>)}</div></div>}
      <form onSubmit={save} className="helpdesk-lead-form">
        <div className="helpdesk-lead-section-heading"><div><h3>Follow-up</h3><p>Track the conversation and set a reminder date.</p></div></div><div className="helpdesk-actions">
          <label>Stage<select className="dashboard-control" value={stage} onChange={(event) => setStage(event.target.value)}>{stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Next follow-up<input className="dashboard-control" type="date" value={followUp} onChange={(event) => setFollowUp(event.target.value)} /></label>
        </div>
        <label className="helpdesk-note-label">Internal note<textarea className="dashboard-control" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} placeholder="Add a conversation summary or agreed next step…" /></label>
        <div className="helpdesk-save-row">{message && <span role="status">{message}</span>}<button type="submit" className="btn-builder-orange" disabled={busy}>{busy ? 'Saving…' : 'Save follow-up'}</button></div>
      </form>
      <div className="helpdesk-lead-section"><div className="helpdesk-lead-section-heading"><div><h3>Notes history</h3><p>Private notes for helpdesk staff.</p></div><span>{(selected.notes || selected.lead?.notes || []).length}</span></div>{(selected.notes || selected.lead?.notes || []).length ? <div className="helpdesk-notes-timeline">{[...(selected.notes || selected.lead.notes)].reverse().map((item: any) => <article key={item.id}><span className="helpdesk-note-dot"/><time>{new Date(item.created_at).toLocaleString()}</time><p>{item.note}</p></article>)}</div> : <p className="helpdesk-notes-empty">No internal notes yet. Add one above to keep the conversation history here.</p>}</div>
      </div>
    </section>}
    </ModalPortal>
  </div>;
}
