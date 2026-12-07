import { useRef, useState } from 'react';

export default function LoginEmailChange({ apiBase, token, onComplete }: { apiBase: string; token: string; onComplete?: (message: string) => void }) {
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const saving = useRef(false);

  return (
    <form className="dashboard-form" style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '20px', margin: 0, overflowY: 'auto' }} onSubmit={async event => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        setBusy(true);
        setNotice('');
        setError('');
        try {
          const response = await fetch(`${apiBase}/api/auth/login-email`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ newEmail: newEmail.trim(), password }),
          });
          const data = await response.json();
          if (!response.ok || data?.success !== true || data.status !== 'pending_confirmation') {
            throw new Error(data?.error || 'Unable to request an email change.');
          }
          setNewEmail('');
          const message = 'Check your current and new inboxes. Keep using your current login email until both confirmations are complete.';
          if (onComplete) onComplete(message);
          else setNotice(message);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to request an email change.');
        } finally {
          setPassword('');
          setBusy(false);
          saving.current = false;
        }
      }}>
        <p>Confirm the change from both email addresses. You keep the same account and squad.</p>
        <label className="dashboard-field">
          New login email
          <input type="email" autoComplete="email" maxLength={254} required disabled={busy} value={newEmail}
            onChange={event => setNewEmail(event.target.value)} className="dashboard-control" />
        </label>
        <label className="dashboard-field">
          Current password
          <input type="password" autoComplete="current-password" required disabled={busy} value={password}
            onChange={event => setPassword(event.target.value)} className="dashboard-control" />
        </label>
        {error && <p role="alert" className="dashboard-alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <button className="btn-builder-orange" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send confirmation emails'}</button>
    </form>
  );
}
