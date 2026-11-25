import ConfirmActionDialog from '../ConfirmActionDialog';
import React, { useEffect, useState } from "react";
import type { AuthUser, TeamData } from "../types";
type Change = {
  id: string;
  kind: "captain" | "transfer";
  status: string;
  memberName: string;
  sourceTeam: string;
  destinationTeam?: string;
  canAccept: boolean;
  canApprove: boolean;
  canCancel: boolean;
};
export default function TeamManagement({
  team,
  user,
  token,
  apiBase,
  onUpdated,
}: {
  team: TeamData;
  user?: AuthUser | null;
  token?: string | null;
  apiBase: string;
  onUpdated?: () => void;
}) {
  const captainEmail = team.captain?.email?.trim().toLowerCase() || "";
  const captain = Boolean(
    team.captain?.isMe ||
      (user?.email && captainEmail &&
        user.email.trim().toLowerCase() === captainEmail),
  );
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [name, setName] = useState(team.teamName),
    [challenge, setChallenge] = useState(team.problemStatementTitle),
    [medium, setMedium] = useState(team.solutionMedium);
  const [requests, setRequests] = useState<Change[]>([]);
  const [accepting, setAccepting] = useState<Change | null>(null);
  async function command(
    action: string,
    payload: Record<string, unknown> = {},
  ) {
    const authToken = token || localStorage.getItem("vayuthon_token");
    const res = await fetch(`${apiBase}/api/team-join`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await res.json();
    if (!res.ok || !data.success)
      throw Error(data.error || "Unable to change team");
    return data;
  }
  async function load() {
    const result = await command("changes");
    setRequests(Array.isArray(result.requests) ? result.requests : []);
  }
  useEffect(() => {
    setName(team.teamName);
    setChallenge(team.problemStatementTitle);
    setMedium(team.solutionMedium);
    load().catch((e) => setError(e.message));
  }, [team.id, user?.id, token]);
  async function run(
    action: string,
    payload: Record<string, unknown>,
    success: string,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await command(action, payload);
      if (action === "accept_change") setAccepting(null);
      await load();
      onUpdated?.();
      setMessage(success);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="team-join-panel team-settings-panel team-settings-disclosure" aria-label="Team management">
      <summary className="team-tool-summary">
        <div>
          <h3>Team settings</h3>
          <p className="team-section-hint">
            Update the team name, challenge, or track.
          </p>
        </div>
        <span aria-hidden="true">＋</span>
      </summary>
      <div className="team-tool-content">
      {captain && <button type="button" className="btn-builder-white" disabled={busy} onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? "Close editor" : "Edit team"}</button>}
      {error && !accepting && (
        <p role="alert" className="payment-workspace-message is-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="payment-workspace-message is-success">
          {message}
        </p>
      )}
      {captain && open && (
        <>
          <p className="team-management-copy">
            Edit these details before registration closes. If your team has
            already checked in or been evaluated, contact event staff.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                "edit_team",
                {
                  teamId: team.id,
                  teamName: name,
                  problemStatementTitle: challenge,
                  solutionMedium: medium,
                },
                "Team details saved.",
              );
            }}
            className="team-management-form"
          >
            <label>
              Team name
              <input
                required
                minLength={3}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Challenge / project idea
              <input
                required
                minLength={5}
                maxLength={250}
                value={challenge}
                onChange={(e) => setChallenge(e.target.value)}
              />
            </label>
            <label>
              Track
              <select
                aria-label="Track"
                value={medium}
                onChange={(e) => setMedium(e.target.value)}
              >
                <option value="software">Software</option>
                <option value="hardware">Hardware</option>
                <option value="hybrid">Hybrid</option>
                <option value="deeptech_other">Deep tech / Other</option>
              </select>
            </label>
            <button
              type="submit"
              className="btn-builder-orange"
              disabled={busy}
            >
              Save team details
            </button>
          </form>
        </>
      )}
      <details
        className="team-disclosure team-pending-changes"
        open={requests.length > 0}
      >
        <summary>
          Member requests <span className="team-count">{requests.length}</span>
        </summary>
        <div className="team-management-heading" style={{ marginTop: "12px" }}>
          <button
            type="button"
            className="btn-builder-white"
            disabled={busy}
            onClick={() => run("changes", {}, "Change requests refreshed.")}
          >
            Refresh changes
          </button>
        </div>
        {!requests.length && (
          <p className="team-management-copy">
            No pending handovers or transfers.
          </p>
        )}
        {requests.map((r) => (
          <article key={r.id} className="team-management-request">
            <strong>
              {r.kind === "captain" ? "Captaincy handover" : "Member transfer"}{" "}
              · {r.memberName}
            </strong>
            <p className="team-management-copy">
              {r.sourceTeam}
              {r.destinationTeam ? ` → ${r.destinationTeam}` : ""} ·{" "}
              {r.status === "awaiting_member"
                ? "Awaiting member acceptance"
                : "Awaiting destination captain"}
            </p>
            {r.canAccept && r.kind === "captain" && (
              <p className="team-management-copy">
                Confirm your adult declaration and event consent in{" "}
                <a href="#privacy">My Privacy</a> before accepting.
              </p>
            )}

            <div className="team-management-actions">
              {r.canAccept && (
                <button
                  type="button"
                  className="btn-builder-orange"
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setAccepting(r);
                  }}
                >
                  Accept {r.kind === "captain" ? "captaincy" : "transfer"}
                </button>
              )}
              {r.canApprove && (
                <button
                  type="button"
                  className="btn-builder-orange"
                  disabled={busy}
                  onClick={() =>
                    run(
                      "approve_transfer",
                      { requestId: r.id },
                      "Transfer approved. The member is now on your roster.",
                    )
                  }
                >
                  Approve transfer
                </button>
              )}
              {(r.canAccept || r.canApprove) && (
                <button
                  type="button"
                  className="btn-builder-white"
                  disabled={busy}
                  onClick={() =>
                    run(
                      "reject_change",
                      { requestId: r.id },
                      "Request declined.",
                    )
                  }
                >
                  Decline
                </button>
              )}
              {r.canCancel && (
                <button
                  type="button"
                  className="btn-builder-white"
                  disabled={busy}
                  onClick={() =>
                    run(
                      "cancel_change",
                      { requestId: r.id },
                      "Request cancelled.",
                    )
                  }
                >
                  Cancel request
                </button>
              )}
            </div>
          </article>
        ))}
        {accepting && (
          <ConfirmActionDialog
            title={accepting.kind === "captain" ? "Accept captaincy?" : "Accept team transfer?"}
            description={accepting.kind === "captain"
              ? `You’ll take captain responsibility for ${accepting.sourceTeam}.`
              : "You’ll move to the destination team after its captain approves."}
            confirmLabel={accepting.kind === "captain" ? "Accept captaincy" : "Accept transfer"}
            busy={busy}
            error={error}
            onClose={() => { setAccepting(null); setError(""); }}
            onConfirm={() => void run(
              "accept_change",
              { requestId: accepting.id },
              accepting.kind === "captain"
                ? "Captaincy accepted."
                : "Transfer accepted. Waiting for the destination captain.",
            )}
          />
        )}
      </details>
      </div>
    </details>
  );
}
