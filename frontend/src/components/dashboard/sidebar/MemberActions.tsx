import React, { useEffect, useRef, useState } from "react";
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
  const menu = useRef<HTMLDetailsElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!transferOpen) return;
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      menu.current?.querySelector("summary")?.focus();
    };
  }, [transferOpen]);
  useEffect(() => {
    const dismiss = (event: MouseEvent) => { if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    document.addEventListener('click', dismiss);
    return () => document.removeEventListener('click', dismiss);
  }, []);
  function closeMenu() {
    if (menu.current) menu.current.open = false;
  }
  async function perform(
    action: string,
    payload: Record<string, unknown>,
    message: string,
  ) {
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
      <details className="team-member-menu" ref={menu} onKeyDown={e=>{if(e.key==='Escape'){closeMenu();menu.current?.querySelector('summary')?.focus();}}}>
        <summary aria-label={`Manage ${member.name}`}>Manage</summary>
        <div
          className="team-member-menu-options"
          role="group"
          aria-label={`Actions for ${member.name}`}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              closeMenu();
              setError("");
              setCode("");
              setTransferOpen(true);
            }}
          >
            Move to another team
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              closeMenu();
              if (
                window.confirm(
                  `Ask ${member.name} to become captain? You remain captain until they accept.`,
                )
              )
                perform(
                  "handover",
                  {},
                  `Captaincy request sent to ${member.name}. They must accept.`,
                );
            }}
          >
            Make team captain
          </button>
          <button
            type="button"
            className="team-member-remove"
            disabled={busy}
            onClick={() => {
              closeMenu();
              if (
                window.confirm(
                  `Remove ${member.name} from ${team.teamName}? Their login and consent history will be kept. This does not issue a refund.`,
                )
              )
                perform(
                  "remove_member",
                  {},
                  `${member.name} was removed from the roster.`,
                );
            }}
          >
            Remove from team
          </button>
        </div>
      </details>
      {error && !transferOpen && (
        <span className="team-member-error" role="alert">
          {error}
        </span>
      )}
      {transferOpen && (
        <dialog
          className="team-member-dialog"
          ref={dialog}
          aria-label={`Move ${member.name} to another team`}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) setTransferOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              perform(
                "transfer_member",
                { code },
                `Transfer requested for ${member.name}. Waiting for their agreement and the destination captain’s approval.`,
              );
            }}
          >
            <h3>Move {member.name}</h3>
            <p>
              Enter the other team’s code. {member.name} stays in your team
              until they agree and the destination captain approves.
            </p>
            <label>
              Destination team code
              <input
                required
                minLength={16}
                maxLength={16}
                autoComplete="off"
                autoFocus
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().replace(/\s/g, ""))
                }
              />
            </label>
            {error && (
              <p role="alert" className="payment-workspace-message is-error">
                {error}
              </p>
            )}
            <div className="team-management-actions">
              <button
                type="button"
                className="btn-builder-white"
                disabled={busy}
                onClick={() => setTransferOpen(false)}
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
        </dialog>
      )}
    </>
  );
}
