import DashboardLoader from '../DashboardLoader';
import ActionDialog from '../ActionDialog';
import { useCallback, useEffect, useRef, useState, type SubmitEvent } from 'react';
import { ADDITIONAL_ROLES, type AdditionalRole } from '../../../../../shared/staff-roles';
import { resolveApiBase } from '../../../utils/api-base';

interface StaffAccount {
  id: string;
  email: string;
  fullName: string;
  primaryRole: string;
  grants: AdditionalRole[];
}

const roleLabels: Record<AdditionalRole, string> = {
  super_admin: 'Super Admin', admin: 'Admin', judge: 'Judge', reviewer: 'Reviewer', mentor: 'Mentor',
  captain: 'Captain', participant: 'Participant', volunteer: 'Volunteer',
  onboarder: 'Onboarder', helpdesk: 'Helpdesk', coordinator: 'Coordinator', ambassador: 'Ambassador',
};

export default function StaffRoleGrants({ token, target, onClose }: {
  token: string;
  target?: { id: string; email: string };
  onClose?: () => void;
}) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsTrigger = useRef<HTMLButtonElement>(null);
  const [grantTarget, setGrantTarget] = useState<StaffAccount | null>(null);
  const [email, setEmail] = useState('');
  const [account, setAccount] = useState<StaffAccount | null>(null);
  const [busy, setBusy] = useState(Boolean(target));
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const endpoint = `${resolveApiBase()}/api/admin/role-grants`;
  const headers = { Authorization: `Bearer ${token}` };

  const loadAccount = useCallback(async (address: string, signal?: AbortSignal) => {
    const response = await fetch(`${endpoint}?${new URLSearchParams({ email: address })}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load the account.');
    if (!result.account?.id || !Array.isArray(result.account.grants)) throw new Error('Could not load the account.');
    if (target && result.account.id !== target.id) throw new Error('The selected account has changed.');
    if (!signal?.aborted) setAccount(result.account);
  }, [endpoint, token, target]);

  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    setAccount(null);
    void loadAccount(target.email, controller.signal)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load the account.');
      })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [target, loadAccount, lookupAttempt]);

  const findAccount = async (event: SubmitEvent<HTMLFormElement>) => {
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

  const changeGrant = async (role: AdditionalRole, granted: boolean) => {
    if (!account || busy) return;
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
      try {
        await loadAccount(account.email);
      } catch {
        setError('The access change was saved, but the current roles could not reload. Retry loading roles.');
      }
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
      {busy && !account && <DashboardLoader compact>Loading roles…</DashboardLoader>}
      {account && (
        <div className="helpdesk-message">
          <strong>{account.fullName} ({account.email})</strong>
          <p>Primary role · {account.primaryRole}</p>
          <div className="helpdesk-actions">
            {ADDITIONAL_ROLES.map((role) => {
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
      {target && error && !account && !busy && <button type="button" className="btn-builder-white" onClick={() => setLookupAttempt((attempt) => attempt + 1)}>Retry loading roles</button>}
    </>
  );

  if (target) {
    return (
      <ActionDialog title="Additional role access" maxWidth="440px" onClose={() => onClose?.()}>
        {controls}
      </ActionDialog>
    );
  }

  return (
    <section className="dash-card" aria-labelledby="role-account-lookup-title">
      <h2 id="role-account-lookup-title">Manage additional roles</h2>
      {lookup}
      {busy && <p role="status">Finding account…</p>}
      {error && <p role="alert">{error}</p>}
      {account && (
        <div className="helpdesk-message helpdesk-account-head">
          <div>
            <strong>{account.fullName}</strong>
            <div>{account.email}</div>
            <div>Primary role · {account.primaryRole}</div>
          </div>
          <div style={{ position: 'relative' }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setActionsOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && actionsOpen) {
                setActionsOpen(false);
                actionsTrigger.current?.focus();
              }
            }}>
            <button ref={actionsTrigger} type="button" className="admin-user-more" aria-haspopup="menu"
              aria-expanded={actionsOpen} aria-label={`More actions for ${account.fullName}`}
              onClick={() => setActionsOpen((open) => !open)}>⋮</button>
            {actionsOpen && (
              <div className="admin-user-role-menu" role="menu" aria-label="User actions"
                style={{ position: 'absolute', right: 0 }}>
                <button type="button" role="menuitem" onClick={() => {
                  actionsTrigger.current?.focus();
                  setActionsOpen(false);
                  setGrantTarget(account);
                }}>Manage additional roles</button>
              </div>
            )}
          </div>
        </div>
      )}
      {grantTarget && <StaffRoleGrants token={token} target={grantTarget} onClose={() => {
        setGrantTarget(null);
        actionsTrigger.current?.focus();
      }} />}
    </section>
  );
}
