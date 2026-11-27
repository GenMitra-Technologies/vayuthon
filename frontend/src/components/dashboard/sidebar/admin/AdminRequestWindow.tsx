import { useEffect, useState, type FormEvent } from 'react';
import ActionDialog from '../../ActionDialog';
import { toIstDateTimeLocal } from './ist-date-time';

const windows = {
  teamEdits: {
    title: 'Team edit settings',
    label: 'Allow team edits',
    deadlineLabel: 'Team edit deadline (IST)',
    enabledKey: 'team_edits_enabled',
    deadlineKey: 'team_edits_close_at',
  },
  accommodation: {
    title: 'Accommodation request settings',
    label: 'Allow accommodation requests',
    deadlineLabel: 'Accommodation request deadline (IST)',
    enabledKey: 'accommodation_requests_enabled',
    deadlineKey: 'accommodation_requests_close_at',
  },
} as const;

type Props = { apiBase: string; token: string; kind: keyof typeof windows };
type WindowSettings = { enabled: boolean; deadline: string };

function AdminRequestWindowDialog({ apiBase, token, kind, onClose }: Props & { onClose: () => void }) {
  const fields = windows[kind];
  const url = `${apiBase}/api/admin/config`;
  const [saved, setSaved] = useState<WindowSettings | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [deadline, setDeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setSaved(null);
    setError('');
    setNotice('');
    void (async () => {
      try {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok || !data.success || typeof data.config?.[fields.enabledKey] !== 'boolean'
          || !(fields.deadlineKey in data.config)) {
          throw new Error(data.error || 'Unable to load these settings.');
        }
        if (controller.signal.aborted) return;
        const settings = {
          enabled: data.config[fields.enabledKey],
          deadline: toIstDateTimeLocal(data.config[fields.deadlineKey]),
        };
        setSaved(settings);
        setEnabled(settings.enabled);
        setDeadline(settings.deadline);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load these settings.');
      }
    })();
    return () => controller.abort();
  }, [url, token, fields]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saved || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(enabled !== saved.enabled && { [fields.enabledKey]: enabled }),
          ...(deadline !== saved.deadline && { [fields.deadlineKey]: deadline || null }),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save these settings.');
      const settings = {
        enabled: data.config[fields.enabledKey],
        deadline: toIstDateTimeLocal(data.config[fields.deadlineKey]),
      };
      setSaved(settings);
      setEnabled(settings.enabled);
      setDeadline(settings.deadline);
      setNotice('Settings saved.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save these settings.');
    } finally {
      setSaving(false);
    }
  }

  const dirty = saved !== null && (enabled !== saved.enabled || deadline !== saved.deadline);
  return (
    <ActionDialog title={fields.title} onClose={onClose} busy={saving} maxWidth="520px">
      {saved ? (
        <form className="admin-request-settings-form" onSubmit={save}>
          <label className="admin-request-settings-toggle">
            <input type="checkbox" checked={enabled} disabled={saving} onChange={event => setEnabled(event.target.checked)} />
            {fields.label}
          </label>
          <label className="admin-request-settings-deadline dashboard-field">
            <span>{fields.deadlineLabel}</span>
            <input className="dashboard-control" type="datetime-local" value={deadline} disabled={saving}
              onChange={event => setDeadline(event.target.value)} />
          </label>
          <p className="dashboard-panel-copy admin-request-settings-help">Turn off to close immediately. Leave the deadline blank to use the toggle alone.</p>
          {error && <p className="dashboard-alert" role="alert">{error}</p>}
          {notice && <p className="payment-workspace-message is-success" role="status">{notice}</p>}
          <div className="dashboard-form-actions">
            <button type="button" className="btn-builder-white" onClick={onClose} disabled={saving}>
              {dirty ? 'Cancel' : 'Close'}
            </button>
            <button type="submit" className="btn-builder-orange" disabled={saving || !dirty}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>
      ) : error ? <p className="dashboard-alert" role="alert">{error}</p>
        : <p className="dashboard-panel-copy" role="status">Loading settings…</p>}
    </ActionDialog>
  );
}

export default function AdminRequestWindow({ apiBase, token, kind }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn-builder-white" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {windows[kind].title}
      </button>
      {open && <AdminRequestWindowDialog apiBase={apiBase} token={token} kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}
