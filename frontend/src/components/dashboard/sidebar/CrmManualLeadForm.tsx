import { useEffect, useId, useRef, useState } from 'react';
import { crmMobile } from '../../../../../shared/crm-manual-leads';
import ModalPortal from '../ModalPortal';

type College = { id: string; name: string; city?: string | null; state?: string | null };
type Props = { apiBase: string; headers: Record<string, string>; onClose: () => void; onSaved: () => void };
type Lookup = { query: string; state: 'loading' | 'ready' | 'error'; results: College[] };

export default function CrmManualLeadForm({ apiBase, headers, onClose, onSaved }: Props) {
  const id = useId();
  const collegeInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [selection, setSelection] = useState<{ name: string; college?: College } | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const query = organization.trim();
  const college = selection?.college;
  const useTypedName = Boolean(selection && !college);
  const result = !selection && query.length >= 2 ? lookup?.query === query ? lookup : null : null;
  const searching = !selection && query.length >= 2 && (!result || result.state === 'loading');

  useEffect(() => {
    if (selection || query.length < 2) return;
    const controller = new AbortController();
    setLookup({ query, state: 'loading', results: [] });
    const timer = window.setTimeout(async () => {
      try {
        const search = new URLSearchParams({ q: query, limit: '6' });
        const response = await fetch(`${apiBase}/api/colleges/search?${search}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.colleges)) throw new Error();
        if (!controller.signal.aborted) setLookup({ query, state: 'ready', results: data.colleges.filter((item: any) =>
          typeof item?.id === 'string' && typeof item?.name === 'string') });
      } catch {
        if (!controller.signal.aborted) setLookup({ query, state: 'error', results: [] });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [apiBase, selection, query]);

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

  return <ModalPortal isOpen onClose={() => { if (!inFlight.current) onClose(); }} maxWidth="590px" labelledBy={`${id}-title`}>
    <form onSubmit={save} className="helpdesk-lead-dialog crm-intake-dialog">
      <header className="dashboard-action-dialog-header helpdesk-lead-dialog-head crm-intake-head">
        <span className="crm-intake-icon" aria-hidden="true"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M16 21H4m1.5-1v-1a4 4 0 0 1 4-4h3M18 10v8m-4-4h8"/><circle cx="11" cy="8" r="4"/>
        </svg></span>
        <div className="helpdesk-lead-dialog-title"><p className="dashboard-eyebrow">CRM · MANUAL ENTRY</p>
          <h2 id={`${id}-title`}>Add manual lead</h2><p>Save a contact for your team to follow up.</p></div>
        <button type="button" className="helpdesk-dialog-close" aria-label="Close add lead" disabled={saving} onClick={onClose}>×</button>
      </header>
      <div className="helpdesk-lead-dialog-body crm-intake-body">
        <fieldset className="crm-intake-section">
          <legend>Contact details</legend>
          <p className="crm-intake-hint">Only name and mobile number are required.</p>
          <div className="crm-intake-grid">
            <label>Name<input className="dashboard-control" data-dialog-initial-focus autoComplete="off" required maxLength={120}
              placeholder="Full name" value={name} disabled={saving} onChange={event => setName(event.target.value)} /></label>
            <label>Mobile number<input className="dashboard-control" type="tel" autoComplete="off" required maxLength={32}
              placeholder="10-digit Indian mobile" value={mobile} disabled={saving} onChange={event => setMobile(event.target.value)} /></label>
          </div>
        </fieldset>
        <fieldset className="crm-intake-section">
          <legend>Additional details <span>Optional</span></legend>
          <div className="crm-intake-optional">
            <label>Email (optional)<input className="dashboard-control" type="email" autoComplete="off" maxLength={254}
              placeholder="name@example.com" value={email} disabled={saving} onChange={event => setEmail(event.target.value)} /></label>
            <label>College or organisation (optional)<input ref={collegeInput} className="dashboard-control" autoComplete="off"
              aria-describedby={`${id}-lookup`} maxLength={160} placeholder="Search by name or type an organisation"
              value={organization} disabled={saving} onChange={event => { setSelection(null); setOrganization(event.target.value); }} /></label>
            <p id={`${id}-lookup`} className="crm-intake-hint" role="status">{college ? `Selected: ${college.name}`
              : useTypedName ? 'Saved as a typed organisation when you add this lead.'
              : searching ? 'Searching the college directory…'
              : result?.state === 'error' ? 'College search is unavailable. You can use the name you typed.'
              : result?.state === 'ready' && !result.results.length ? 'No colleges match. You can use the name you typed.'
              : result?.results.length ? 'Select a college below or use your own text.'
              : 'Type at least 2 characters to find a college, or leave this blank.'}</p>
            {!selection && (Boolean(result?.results.length) || query.length >= 2 && !searching) &&
              <div className="crm-intake-picker">
                {Boolean(result?.results.length) && <ul aria-label="College search results" className="crm-college-results">
                  {result!.results.map(item => <li key={item.id}><button type="button" className="crm-intake-option" disabled={saving}
                    aria-label={item.name + (item.city || item.state ? ` · ${[item.city, item.state].filter(Boolean).join(', ')}` : '')}
                    onClick={() => { setSelection({ name: item.name, college: item }); setOrganization(item.name); collegeInput.current?.focus(); }}>
                    <strong>{item.name}</strong>{(item.city || item.state) && <span>{[item.city, item.state].filter(Boolean).join(', ')}</span>}
                  </button></li>)}
                </ul>}
                {!searching && query && <button type="button" className="crm-intake-option crm-intake-use-typed" disabled={saving}
                  onClick={() => { setSelection({ name: query }); setOrganization(query); collegeInput.current?.focus(); }}>
                  Use “{query}” as organisation
                </button>}
              </div>}
          </div>
        </fieldset>
        <p className="crm-intake-privacy">Private to CRM. Adding a lead does not create an account or change signup.</p>
      </div>
      <footer className="crm-intake-footer">
        {error && <p className="crm-intake-error" role="alert">{error}</p>}
        <div className="crm-intake-footer-actions">
          <button type="button" className="btn-builder-white" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-builder-orange" disabled={saving}>{saving ? 'Saving…' : 'Save manual lead'}</button>
        </div>
      </footer>
    </form>
  </ModalPortal>;
}
