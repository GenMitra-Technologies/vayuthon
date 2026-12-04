import DashboardLoader from '../../DashboardLoader';
import { workflowEmailSettings } from '../../../../../../shared/workflow-email-settings';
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
type WindowSettings = { enabled: boolean; deadline: string; emails: Record<string, boolean> };

function AdminRequestWindowDialog({ apiBase, token, kind, onClose }: Props & { onClose: () => void }) {
  const fields = windows[kind];
  const emailOptions = workflowEmailSettings[kind];
  const url = `${apiBase}/api/admin/config`;
  const [saved, setSaved] = useState<WindowSettings | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [deadline, setDeadline] = useState('');
  const [emails, setEmails] = useState<Record<string, boolean>>({});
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
          emails: Object.fromEntries(Object.keys(emailOptions).map(key => [key, data.config[key] !== false])),
        };
        setSaved(settings);
        setEnabled(settings.enabled);
        setDeadline(settings.deadline);
        setEmails(settings.emails);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Unable to load these settings.');
      }
    })();
    return () => controller.abort();
  }, [url, token, fields, emailOptions]);

  const emailUpdates = Object.entries(emails).filter(([key, value]) => value !== saved?.emails[key]);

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
          ...Object.fromEntries(emailUpdates),
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to save these settings.');
      const settings = {
        enabled: data.config[fields.enabledKey],
        deadline: toIstDateTimeLocal(data.config[fields.deadlineKey]),
        emails: Object.fromEntries(Object.keys(emailOptions).map(key => [key, data.config[key] !== false])),
      };
      setSaved(settings);
      setEnabled(settings.enabled);
      setDeadline(settings.deadline);
      setEmails(settings.emails);
      setNotice('Settings saved.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save these settings.');
    } finally {
      setSaving(false);
    }
  }

  const dirty = saved !== null && (enabled !== saved.enabled || deadline !== saved.deadline || emailUpdates.length > 0);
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
          <fieldset className="admin-workflow-email-settings">
            <legend>Email notifications</legend>
            {Object.entries(emailOptions).map(([key, label]) => (
              <label className="admin-request-settings-toggle" key={key}>
                <input type="checkbox" checked={emails[key] ?? true} disabled={saving}
                  onChange={event => setEmails({ ...emails, [key]: event.target.checked })} />
                {label}
              </label>
            ))}
          </fieldset>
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
        : <DashboardLoader compact>Loading settings…</DashboardLoader>}
    </ActionDialog>
  );
}

export default function AdminRequestWindow({ apiBase, token, kind, menuItem = false, onMenuAction }: Props & { menuItem?: boolean; onMenuAction?: () => void }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" role={menuItem ? 'menuitem' : undefined} className={`btn-builder-white${menuItem ? ' admin-squad-menuitem' : ''}`} aria-haspopup="dialog" onClick={() => { onMenuAction?.(); setOpen(true); }}>
        {menuItem && <span className="admin-squad-menuitem__icon" aria-hidden="true">✎</span>}
        <span>{windows[kind].title}</span>
      </button>
      {open && <AdminRequestWindowDialog apiBase={apiBase} token={token} kind={kind} onClose={() => setOpen(false)} />}
    </>
  );
}
