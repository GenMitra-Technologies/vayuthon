import './admin-email-provider.css';
import { useEffect, useState } from 'react';
import { emailProviders, type EmailProvider } from '../../../../../../shared/email-providers';

interface ProviderSettings {
  provider: EmailProvider | null;
  defaultProvider: string | null;
  available: EmailProvider[];
}

export default function AdminEmailProvider({ apiBase, token }: { apiBase: string; token: string | null }) {
  const [settings, setSettings] = useState<ProviderSettings | null>(null);
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const url = `${apiBase}/api/admin/config/email-provider`;

  useEffect(() => {
    const controller = new AbortController();
    setSettings(null);
    setMessage(null);
    fetch(url, { headers: { Authorization: `Bearer ${token || ''}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load email provider settings.');
        const data = await response.json() as ProviderSettings;
        if (!Array.isArray(data?.available)) throw new Error('Invalid email provider settings.');
        setSettings(data);
        setChoice(data.provider ?? '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage({ text: 'Email provider settings could not be loaded. Refresh to try again.', error: true });
      });
    return () => controller.abort();
  }, [url, token]);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: choice || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save the email provider.');
      setSettings(current => current && { ...current, provider: data.provider });
      setMessage({ text: 'Email provider saved.', error: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Unable to save the email provider.', error: true });
    } finally {
      setSaving(false);
    }
  }

  const defaultLabel = emailProviders.find(({ value }) => value === settings?.defaultProvider)?.label;
  const active = emailProviders.find(({ value }) => value === (settings?.provider ?? settings?.defaultProvider));
  const activeAvailable = active && settings?.available.includes(active.value);

  return (
    <section className="admin-email-provider" aria-labelledby="app-email-provider-heading">
      <div className="admin-email-provider__header">
        <div>
          <h3 id="app-email-provider-heading">Application email provider</h3>
          <p>Supabase Auth manages sign-up and password reset emails.</p>
        </div>
        {settings && (
          <span className="admin-email-provider__current" data-ready={Boolean(activeAvailable)}>
            {active ? `Current: ${active.label}${activeAvailable ? '' : ' (setup required)'}` : 'No provider configured'}
          </span>
        )}
      </div>

      {settings && (
        <>
          <div className="admin-email-provider__controls">
            <div className="admin-email-provider__field">
              <label htmlFor="app-email-provider">Delivery provider</label>
              <select id="app-email-provider" value={choice} disabled={saving} aria-describedby="app-email-provider-help" onChange={event => setChoice(event.target.value)}>
                <option value="">Deployment default{defaultLabel ? ` (${defaultLabel})` : ''}</option>
                {emailProviders.map(({ value, label }) => {
                  const available = settings.available.includes(value);
                  return <option key={value} value={value} disabled={!available}>{label}{available ? '' : ' (setup required)'}</option>;
                })}
              </select>
            </div>
            <button type="button" onClick={save} disabled={saving || choice === (settings.provider ?? '')}>
              {saving ? 'Saving…' : 'Save email provider'}
            </button>
          </div>
          <p id="app-email-provider-help">
            {settings.available.length === 0
              ? 'Add credentials to the backend serving this dashboard to enable a provider.'
              : 'Providers marked “setup required” need credentials in this environment.'}
          </p>
        </>
      )}

      {!settings && !message && <p role="status">Loading email provider settings…</p>}
      {message && <p className="admin-email-provider__message" data-error={message.error} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}
