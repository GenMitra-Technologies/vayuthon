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
  const [message, setMessage] = useState('');
  const url = `${apiBase}/api/admin/config/email-provider`;

  useEffect(() => {
    const controller = new AbortController();
    setSettings(null);
    setMessage('');
    fetch(url, { headers: { Authorization: `Bearer ${token || ''}` }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load email provider settings.');
        const data = await response.json() as ProviderSettings;
        if (!Array.isArray(data?.available)) throw new Error('Invalid email provider settings.');
        setSettings(data);
        setChoice(data.provider ?? '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage('Unable to load email provider settings.');
      });
    return () => controller.abort();
  }, [url, token]);

  async function save() {
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token || ''}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: choice || null }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save the email provider.');
      setSettings(current => current && { ...current, provider: data.provider });
      setMessage('Email provider saved.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save the email provider.');
    } finally {
      setSaving(false);
    }
  }

  const defaultLabel = emailProviders.find(({ value }) => value === settings?.defaultProvider)?.label;
  return (
    <section style={{ display: 'grid', gap: '8px' }}>
      <label htmlFor="app-email-provider" style={{ fontWeight: 700 }}>Application email provider</label>
      <div style={{ fontSize: '12px', color: '#64748B' }}>
        Controls application notifications. Sign-up and password reset emails use Supabase Auth settings.
      </div>
      {settings && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <select id="app-email-provider" value={choice} disabled={saving} onChange={event => setChoice(event.target.value)}>
            <option value="">Deployment default{defaultLabel ? ` (${defaultLabel})` : ''}</option>
            {emailProviders.map(({ value, label }) => (
              <option key={value} value={value} disabled={!settings.available.includes(value)}>
                {label}{settings.available.includes(value) ? '' : ' (credentials required)'}
              </option>
            ))}
          </select>
          <button type="button" onClick={save} disabled={saving || choice === (settings.provider ?? '')}>
            {saving ? 'Saving…' : 'Save email provider'}
          </button>
        </div>
      )}
      {message && <div role="status">{message}</div>}
    </section>
  );
}
