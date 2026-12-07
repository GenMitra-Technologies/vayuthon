import { normalizeTeamInviteCode, teamInviteCodeError } from '../../../utils/team-invite-code';
import ActionDialog from '../ActionDialog';
import ConfirmActionDialog from '../ConfirmActionDialog';
import { useEffect, useRef, useState } from "react";
import type { TeamData, TeamParticipant } from "../types";

export default function MemberActions({
  team,
  member,
  apiBase,
  token,
  onUpdated,
  onMessage,
}: {
  team: TeamData;
  member: TeamParticipant;
  apiBase: string;
  token?: string | null;
  onUpdated?: () => void;
  onMessage: (message: string) => void;
}) {
  const [transferOpen, setTransferOpen] = useState(false),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<'handover' | 'remove_member' | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: MouseEvent) => { if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    document.addEventListener('click', dismiss);
    return () => document.removeEventListener('click', dismiss);
  }, []);
  function closeMenu() {
    if (menu.current) menu.current.open = false;
  }
  function prepareAction() {
    closeMenu();
    menu.current?.querySelector('summary')?.focus();
    setError('');
  }
  async function perform(
    action: string,
    payload: Record<string, unknown>,
    message: string,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    closeMenu();
    try {
      const authToken = token || localStorage.getItem("vayuthon_token");
      const res = await fetch(`${apiBase}/api/team-join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          action,
          teamId: team.id,
          participantId: member.id,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success)
        throw Error(data.error || "Unable to update member");
      setTransferOpen(false);
      setConfirmation(null);
      setCode("");
      onMessage(message);
      onUpdated?.();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <details className="team-member-menu" ref={menu} onKeyDown={e => { if (e.key === 'Escape') { closeMenu(); menu.current?.querySelector('summary')?.focus(); } }}>
        <summary aria-label={`Manage ${member.name}`} title={`Manage ${member.name}`}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="12" cy="19" r="2" />
            </svg>
        </summary>
        <div
          className="team-member-menu-options"
          role="menu"
          aria-label={`Actions for ${member.name}`}
        >
          <div className="team-member-menu-heading">
            Manage {member.name}
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => {
              prepareAction();
              setCode("");
              setTransferOpen(true);
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3h4v4" /><path d="M21 3l-6 6" /><path d="M7 21H3v-4" /><path d="M3 21l6-6" /><path d="M14 5H9a4 4 0 0 0-4 4v1" /><path d="M10 19h5a4 4 0 0 0 4-4v-1" /></svg>
            <span>Move team</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={() => {
              prepareAction();
              setConfirmation('handover');
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 2.1 4.3 4.7.7-3.4 3.4.8 4.8-4.2-2.2-4.2 2.2.8-4.8L5.2 8l4.7-.7L12 3Z" /><path d="M5 21h14" /></svg>
            <span>Make captain</span>
          </button>
          <button
            type="button"
            className="team-member-remove"
            role="menuitem"
            disabled={busy}
            onClick={() => {
              prepareAction();
              setConfirmation('remove_member');
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 15H6L5 6" /><path d="M10 11v5M14 11v5" /></svg>
            <span>Remove from team</span>
          </button>
        </div>
      </details>
      {error && !transferOpen && !confirmation && (
        <span className="team-member-error" role="alert">
          {error}
        </span>
      )}
      {confirmation && (
        <ConfirmActionDialog
          title={confirmation === 'handover' ? `Ask ${member.name} to become captain?` : `Remove ${member.name} from ${team.teamName}?`}
          description={confirmation === 'handover'
            ? 'You remain captain until they accept.'
            : 'Their login and consent history are kept. Any refund is handled separately.'}
          confirmLabel={confirmation === 'handover' ? 'Send captaincy request' : 'Remove from team'}
          destructive={confirmation === 'remove_member'}
          busy={busy}
          error={error}
          onClose={() => { setConfirmation(null); setError(''); }}
          onConfirm={() => void perform(confirmation, {}, confirmation === 'handover'
            ? `Captaincy request sent to ${member.name}. They must accept.`
            : `${member.name} was removed from the roster.`)}
        />
      )}
      {transferOpen && (
        <ActionDialog
          title={`Move ${member.name} to another team`}
          description={`Use the destination captain’s invite code, not the Squad ID. ${member.name} stays in your team until they agree and the destination captain approves.`}
          maxWidth="460px"
          busy={busy}
          onClose={() => { setTransferOpen(false); setError(''); }}
        >
          <form className="dashboard-form"
            noValidate
            data-form-validation="custom"
            onSubmit={(e) => {
              e.preventDefault();
              const invalidCode = teamInviteCodeError(code);
              if (invalidCode) {
                setError(invalidCode);
                return;
              }
              perform(
                "transfer_member",
                { code },
                `Transfer requested for ${member.name}. Waiting for their agreement and the destination captain’s approval.`,
              );
            }}
          >
            <label className="dashboard-field">
              Destination team code
              <input
                required
                autoComplete="off"
                data-dialog-initial-focus
                className="dashboard-control"
                disabled={busy}
                value={code}
                onChange={(e) => {
                  setCode(normalizeTeamInviteCode(e.target.value));
                  setError("");
                }}
              />
            </label>
            {error && (
              <p role="alert" className="dashboard-alert">
                {error}
              </p>
            )}
            <div className="dashboard-form-actions">
              <button
                type="button"
                className="btn-builder-white"
                disabled={busy}
                onClick={() => { setTransferOpen(false); setError(''); }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-builder-orange"
                disabled={busy}
              >
                {busy ? "Sending…" : "Request transfer"}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}
    </>
  );
}
