import React, { useEffect, useMemo, useState } from 'react';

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
      const response = await fetch(`${apiBase}/api/helpdesk/leads/${encodeURIComponent(selected.id)}`, { method: 'PUT', headers, body: JSON.stringify({ stage, nextFollowUpAt: followUp || null, note }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save lead details.');
      setLeads((items) => items.map((item) => item.id === selected.id ? { ...item, lead: data.lead } : item));
      setNote(''); setMessage('Lead details saved.');
    } catch (error: any) { setMessage(error.message || 'Unable to save lead details.'); }
    finally { setBusy(false); }
  };
  const phone = String(selected?.captain_phone || selected?.participants?.find((person: any) => person.is_captain)?.phone || '').replace(/\D/g, '');
  const waPhone = phone.length === 10 ? `91${phone}` : phone;

  return <div className="helpdesk-workspace">
    <section className="dashboard-panel dashboard-workspace-panel">
      <p className="dashboard-eyebrow">// PRIVATE SUPPORT DESK</p>
      <h1 className="dashboard-panel-title">Manage leads</h1>
      <p className="dashboard-panel-copy">Participant and captain accounts, contact details, outreach stage, and internal follow-up notes.</p>
      <form className="helpdesk-search" onSubmit={(event) => { event.preventDefault(); void load(query.trim()); }}>
        <input className="dashboard-control" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, email, phone, or squad" aria-label="Search leads" />
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Loading…' : 'Search leads'}</button>
        {query && <button className="btn-builder-white" type="button" disabled={busy} onClick={() => { setQuery(''); void load(); }}>Clear</button>}
      </form>
      {message && <p className="helpdesk-message" role="status">{message}</p>}
      <div className="helpdesk-results" aria-label="Lead accounts">{leads.map((lead) => <button key={lead.id} type="button" className="helpdesk-result" aria-pressed={selectedId === lead.id} onClick={() => setSelectedId(lead.id)}><strong>{lead.captain_name || 'Unnamed lead'} · {lead.team_name || 'Participant account'}</strong><span>{lead.public_id || lead.id} · {lead.captain_email || 'No email'} · {lead.lead?.stage || 'new'}</span></button>)}</div>
    </section>
    {selected && <section className="dashboard-panel dashboard-workspace-panel helpdesk-account">
      <div className="helpdesk-account-head"><div><p className="dashboard-eyebrow">// ACCOUNT CONTACT</p><h2 className="dashboard-panel-title">{selected.captain_name || 'Lead details'}</h2><p className="dashboard-panel-copy">{selected.team_name || 'Participant account'} · {selected.public_id || selected.id}</p></div></div>
      <div className="helpdesk-details">
        <div><span>Email</span><strong>{selected.captain_email || '—'}</strong></div><div><span>Phone</span><strong>{selected.captain_phone || selected.participants?.find((person: any) => person.is_captain)?.phone || '—'}</strong></div>
        <div><span>Account status</span><strong>{selected.status || '—'}</strong></div><div><span>Created</span><strong>{selected.created_at ? new Date(selected.created_at).toLocaleDateString() : '—'}</strong></div>
      </div>
      <div className="helpdesk-actions">
        {selected.captain_email && <a className="btn-builder-white" href={`mailto:${selected.captain_email}`}>Email lead</a>}
        {phone && <a className="btn-builder-white" href={`tel:${phone}`}>Call lead</a>}
        {waPhone.length >= 10 && <a className="btn-builder-white" href={`https://wa.me/${waPhone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
      </div>
      {selected.participants?.length > 0 && <div className="helpdesk-roster"><h3>Participants</h3><div>{selected.participants.map((person: any) => <p key={person.id}><strong>{person.name || 'Participant'}</strong><span>{person.is_captain ? 'Captain · ' : ''}{person.email || person.phone || 'No contact on file'}</span></p>)}</div></div>}
      <form onSubmit={save} className="helpdesk-lead-form">
        <p className="dashboard-eyebrow">// FOLLOW-UP TRACKER</p><div className="helpdesk-actions">
          <label>Stage<select className="dashboard-control" value={stage} onChange={(event) => setStage(event.target.value)}>{stages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Next follow-up<input className="dashboard-control" type="date" value={followUp} onChange={(event) => setFollowUp(event.target.value)} /></label>
        </div>
        <label className="helpdesk-note-label">Add internal note<textarea className="dashboard-control" value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} rows={3} placeholder="Conversation summary, question, or agreed next step" /></label>
        <button type="submit" className="btn-builder-orange" disabled={busy}>{busy ? 'Saving…' : 'Save lead update'}</button>
      </form>
      <div className="helpdesk-roster"><h3>Internal notes</h3>{(selected.lead?.notes || []).length ? [...selected.lead.notes].reverse().map((item: any) => <p key={item.id}><strong>{new Date(item.created_at).toLocaleString()}</strong><span>{item.note}</span></p>) : <p><span>No notes have been added.</span></p>}</div>
    </section>}
  </div>;
}
