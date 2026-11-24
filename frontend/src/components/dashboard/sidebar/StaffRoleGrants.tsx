import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ADDITIONAL_STAFF_ROLES, type AdditionalStaffRole } from '../../../../../shared/staff-roles';
import { resolveApiBase } from '../../../utils/api-base';

interface StaffAccount {
  id: string;
  email: string;
  fullName: string;
  primaryRole: string;
  grants: AdditionalStaffRole[];
}

const roleLabels = { volunteer: 'Volunteer', helpdesk: 'Helpdesk' };

export default function StaffRoleGrants({ token, target, onClose }: {
  token: string;
  target?: { id: string; email: string };
  onClose?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState('');
  const [account, setAccount] = useState<StaffAccount | null>(null);
  const [busy, setBusy] = useState(Boolean(target));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const endpoint = `${resolveApiBase()}/api/admin/staff-role-grants`;
  const headers = { Authorization: `Bearer ${token}` };

  const loadAccount = useCallback(async (address: string, signal?: AbortSignal) => {
    const response = await fetch(`${endpoint}?${new URLSearchParams({ email: address })}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load the account.');
    if (target && result.account.id !== target.id) throw new Error('The selected account has changed.');
    setAccount(result.account);
  }, [endpoint, token, target]);

  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    dialogRef.current?.showModal();
    void loadAccount(target.email, controller.signal)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load the account.');
      })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [target, loadAccount]);

  const findAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setAccount(null);
    setNotice('');
    setError('');
    try {
      await loadAccount(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the account.');
    } finally {
      setBusy(false);
    }
  };

  const changeGrant = async (role: AdditionalStaffRole, granted: boolean) => {
    if (!account) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ profileId: account.id, role, granted }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || 'Could not save the role grant.');
      }
      setAccount(null);
      setNotice(granted ? `${roleLabels[role]} access granted.` : `${roleLabels[role]} access revoked.`);
      await loadAccount(account.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the role grant.');
    } finally {
      setBusy(false);
    }
  };

  const lookup = (
    <form className="helpdesk-search" onSubmit={findAccount}>
      <label>
        Account email
        <input className="form-input" type="email" required value={email} disabled={busy}
          onChange={(event) => { setEmail(event.target.value); setAccount(null); setNotice(''); setError(''); }} />
      </label>
      <button className="btn-builder" type="submit" disabled={busy}>Find account</button>
    </form>
  );

  const controls = (
    <>
      {busy && !account && <p role="status">Loading staff access…</p>}
      {account && (
        <div className="helpdesk-message">
          <strong>{account.fullName} ({account.email})</strong>
          <p>Primary role · {account.primaryRole}</p>
          <div className="helpdesk-actions">
            {ADDITIONAL_STAFF_ROLES.map((role) => {
              const assigned = account.grants.includes(role);
              if (!assigned && role === account.primaryRole) return null;
              return (
                <button key={role} className="btn-builder-white" type="button" disabled={busy}
                  onClick={() => void changeGrant(role, !assigned)}>
                  {assigned ? 'Revoke' : 'Grant'} {roleLabels[role]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );

  if (target) {
    return (
      <dialog ref={dialogRef} className="admin-role-dialog" aria-labelledby="staff-role-grants-title" onClose={onClose}>
        <div className="admin-role-dialog-head">
          <h2 id="staff-role-grants-title">Additional staff access</h2>
          <button type="button" autoFocus aria-label="Close dialog" onClick={() => dialogRef.current?.close()}>×</button>
        </div>
        {controls}
      </dialog>
    );
  }

  return (
    <section className="dash-card" aria-labelledby="staff-role-grants-title">
      <h2 id="staff-role-grants-title">Additional staff access</h2>
      {lookup}
      {controls}
    </section>
  );
}
