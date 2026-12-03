import './admin-email-templates.css';
import { useEffect, useMemo, useState } from 'react';

interface EmailTemplate {
  template_id: string;
  name: string;
  description: string;
  subject: string;
  heading: string;
  body: string;
  variables: string[];
  updated_at?: string;
}

export default function AdminEmailTemplates({ apiBase, token }: { apiBase: string; token: string }) {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState({ subject: '', heading: '', body: '' });
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const template = templates.find(item => item.template_id === selectedId);
  const url = `${apiBase}/api/admin/email-templates`;
  const headers = useMemo(() => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }), [token]);

  async function load() {
    setMessage(null);
    try {
      const response = await fetch(url, { headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Templates could not be loaded.');
      setTemplates(data.templates);
      setSelectedId(current => current || data.templates[0]?.template_id || '');
    } catch (error) { setMessage({ text: error instanceof Error ? error.message : 'Templates could not be loaded.', error: true }); }
  }

  useEffect(() => { void load(); }, [url, headers]);
  useEffect(() => {
    if (template) {
      setDraft({ subject: template.subject, heading: template.heading, body: template.body });
      setPreview(null);
    }
  }, [selectedId, templates]);

  async function submit(path: string, method: string, body?: unknown) {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch(path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Request failed.');
      return data;
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Request failed.', error: true });
      return null;
    } finally { setBusy(false); }
  }

  async function save() {
    const data = await submit(`${url}/${selectedId}`, 'PUT', draft);
    if (!data) return;
    setMessage({ text: 'Template saved for this event edition.' });
    await load();
  }

  async function reset() {
    if (!confirm('Restore the built-in default for this template?')) return;
    const data = await submit(`${url}/${selectedId}`, 'DELETE');
    if (!data) return;
    setMessage({ text: 'Built-in default restored.' });
    await load();
  }

  async function showPreview() {
    const data = await submit(`${url}/${selectedId}/preview`, 'POST', draft);
    if (data) setPreview(data);
  }

  return <section className="admin-email-templates" aria-labelledby="admin-email-templates-heading">
    <div className="admin-email-templates__header"><div><h3 id="admin-email-templates-heading">Application email templates</h3><p>Edit the subject and message used by selected application email workflows. Sending rules and recipients stay managed by the event workflows.</p></div></div>
    {templates.length > 0 && <div className="admin-email-templates__layout">
      <nav aria-label="Email templates" className="admin-email-templates__list">{templates.map(item => <button type="button" key={item.template_id} aria-current={item.template_id === selectedId ? 'page' : undefined} onClick={() => setSelectedId(item.template_id)}><strong>{item.name}</strong><span>{item.description}</span></button>)}</nav>
      {template && <div className="admin-email-templates__editor">
        <div className="admin-email-templates__tokens"><strong>Available fields</strong>{template.variables.map(variable => <code key={variable}>{`{{${variable}}}`}</code>)}</div>
        <label>Subject<input maxLength={180} value={draft.subject} onChange={event => setDraft({ ...draft, subject: event.target.value })} /></label>
        <label>Heading<input maxLength={160} value={draft.heading} onChange={event => setDraft({ ...draft, heading: event.target.value })} /></label>
        <label>Message<textarea maxLength={4000} rows={7} value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} /></label>
        <div className="admin-email-templates__actions"><button type="button" disabled={busy} onClick={() => void showPreview()}>{busy ? 'Working…' : 'Preview'}</button><button type="button" disabled={busy} onClick={() => void reset()}>Restore default</button><button type="button" disabled={busy} onClick={() => void save()}>Save template</button></div>
        {preview && <div className="admin-email-templates__preview"><h4>Preview: {preview.subject}</h4><iframe title="Email preview" sandbox="" srcDoc={preview.html} /></div>}
      </div>}
    </div>}
    {templates.length === 0 && !message && <p role="status">Loading templates…</p>}
    {message && <p className="admin-email-templates__message" data-error={Boolean(message.error)} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
  </section>;
}
