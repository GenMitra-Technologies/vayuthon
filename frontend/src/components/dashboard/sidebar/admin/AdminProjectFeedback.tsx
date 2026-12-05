import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';
import type { SubmitEvent } from 'react';

export default function AdminProjectFeedback({ apiBase, token }: { apiBase: string; token: string }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/config`, { signal, cache: 'no-store' });
      const result = await response.json();
      const current = result.config?.projectFeedbackEnabled;
      if (!response.ok || !result.success || typeof current !== 'boolean') throw new Error('Could not load project feedback settings.');
      if (!signal?.aborted) {
        setSaved(current);
        setEnabled(current);
      }
    } catch {
      if (!signal?.aborted) setNotice({ error: true, text: 'Could not load project feedback settings.' });
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || saving || saved === null || saved === enabled) return;
    setSaving(true);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/admin/config`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_feedback_enabled: enabled }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not save project feedback settings.');
      setSaved(enabled);
      setNotice({ error: false, text: enabled ? 'Public project feedback is open.' : 'Public project feedback is closed.' });
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : 'Could not save project feedback settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dashboard-panel" aria-labelledby="project-feedback-settings">
      <h3 className="dashboard-panel-title" id="project-feedback-settings">Public feedback &amp; squad QR codes</h3>
      <p className="dashboard-panel-copy">Opening feedback makes squad QR codes available in the builder dashboard. Closing feedback makes public feedback links unavailable.</p>
      {loading && <DashboardLoader>Loading project feedback settings…</DashboardLoader>}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {!loading && saved === null && <button type="button" className="btn-builder-white" onClick={() => void load()}>Try again</button>}
      {saved !== null && (
        <form className="dashboard-form" onSubmit={save}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={enabled} disabled={saving} onChange={(event) => setEnabled(event.target.checked)} />
            Enable public project feedback
          </label>
          <div className="dashboard-form-actions">
            <button className="btn-builder-orange" type="submit" disabled={!token || saving || enabled === saved}>
              {saving ? 'Saving…' : 'Save project feedback settings'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
