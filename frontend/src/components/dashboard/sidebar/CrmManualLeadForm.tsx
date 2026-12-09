import { useEffect, useRef, useState } from 'react';
import { crmMobile } from '../../../../../shared/crm-manual-leads';
import ModalPortal from '../ModalPortal';

type College = { id: string; name: string; city?: string | null; state?: string | null };
type Props = { apiBase: string; headers: Record<string, string>; onClose: () => void; onSaved: () => void };

export default function CrmManualLeadForm({ apiBase, headers, onClose, onSaved }: Props) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [college, setCollege] = useState<College | null>(null);
  const [results, setResults] = useState<College[]>([]);
  const [lookup, setLookup] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const query = organization.trim();
  useEffect(() => {
    setResults([]);
    if (college || query.length < 2) { setLookup('idle'); return; }
    const controller = new AbortController();
    setLookup('loading');
    const timer = window.setTimeout(async () => {
      try {
        const search = new URLSearchParams({ q: query, limit: '6' });
        const response = await fetch(`${apiBase}/api/colleges/search?${search}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.colleges)) throw new Error();
        if (controller.signal.aborted) return;
        setResults(data.colleges.filter((item: any) => typeof item?.id === 'string' && typeof item?.name === 'string'));
        setLookup('ready');
      } catch {
        if (!controller.signal.aborted) setLookup('error');
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [apiBase, college, query]);

  const save = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    const number = crmMobile(mobile);
    if (!name.trim() || !number) { setError('Enter a name and a valid 10-digit Indian mobile number.'); return; }
    inFlight.current = true;
    setSaving(true); setError('');
    try {
      const response = await fetch(`${apiBase}/api/helpdesk/leads/manual`, {
        method: 'POST', headers, body: JSON.stringify({
          name: name.trim(), mobile: number, email: email.trim() || null, organization: query || null, collegeId: college?.id || null,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success || typeof data.lead?.id !== 'string') throw new Error(data.error || 'Unable to save the lead.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save the lead.');
    } finally { inFlight.current = false; setSaving(false); }
  };

  return <ModalPortal isOpen onClose={() => { if (!inFlight.current) onClose(); }} maxWidth="540px" ariaLabel="Add manual lead">
    <section className="helpdesk-lead-dialog">
      <header className="dashboard-action-dialog-header helpdesk-lead-dialog-head">
        <div className="helpdesk-lead-dialog-title"><h2>Add manual lead</h2><p>Private to CRM. This won’t create an account or change registration.</p></div>
        <button type="button" className="helpdesk-dialog-close" aria-label="Close add lead" disabled={saving} onClick={onClose}>×</button>
      </header>
      <div className="helpdesk-lead-dialog-body">
        <form onSubmit={save} className="helpdesk-lead-form">
          <div className="helpdesk-actions">
            <label>Name<input className="dashboard-control" autoComplete="off" required maxLength={120} value={name} disabled={saving} onChange={event => setName(event.target.value)} /></label>
            <label>Mobile number<input className="dashboard-control" type="tel" autoComplete="off" required maxLength={32} value={mobile} disabled={saving} onChange={event => setMobile(event.target.value)} /></label>
            <label>Email (optional)<input className="dashboard-control" type="email" autoComplete="off" maxLength={254} value={email} disabled={saving} onChange={event => setEmail(event.target.value)} /></label>
            <label>College or organisation (optional)<input className="dashboard-control" autoComplete="off" maxLength={160} value={organization} disabled={saving} onChange={event => { setCollege(null); setResults([]); setOrganization(event.target.value); }} /></label>
          </div>
          <p className="dashboard-panel-copy" role="status">{college ? `Selected: ${college.name}` :
            lookup === 'loading' ? 'Searching colleges…' :
            lookup === 'error' ? 'College search is unavailable. You can still save the name you typed.' :
            'Select a listed college, enter any organisation, or leave it blank.'}</p>
          {!college && results.length > 0 && <ul aria-label="College search results" className="crm-college-results">
            {results.map(item => <li key={item.id}><button type="button" className="btn-builder-white" disabled={saving}
              onClick={() => { setCollege(item); setOrganization(item.name); setResults([]); }}>{item.name}{item.city || item.state ? ` · ${[item.city, item.state].filter(Boolean).join(', ')}` : ''}</button></li>)}
          </ul>}
          <div className="helpdesk-save-row">{error && <span role="alert">{error}</span>}
            <button type="submit" className="btn-builder-orange" disabled={saving}>{saving ? 'Saving…' : 'Save manual lead'}</button>
          </div>
        </form>
      </div>
    </section>
  </ModalPortal>;
}
