import ConfirmActionDialog from '../ConfirmActionDialog';
import { useEffect, useRef, useState } from "react";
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
  readOnly = false,
}: {
  team: TeamData;
  user?: AuthUser | null;
  token?: string | null;
  apiBase: string;
  onUpdated?: (notice: string, refreshIdentity: boolean) => void;
  readOnly?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [requests, setRequests] = useState<Change[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const [requestsOpen, setRequestsOpen] = useState(false);
  const read = useRef<AbortController | null>(null);
  const write = useRef(false);
  const scope = useRef(0);
  const [accepting, setAccepting] = useState<Change | null>(null);
  async function command(
    action: string,
    payload: Record<string, unknown> = {},
    signal?: AbortSignal,
  ) {
    const authToken = token || localStorage.getItem("vayuthon_token");
    if (!authToken) throw Error("Sign in again to manage your team.");
    const res = await fetch(`${apiBase}/api/team-join`, {
      signal,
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
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setListState("loading");
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const result = await command("changes", {}, controller.signal);
      if (!Array.isArray(result.requests)) throw Error("Missing change requests");
      if (read.current !== controller) return;
      setRequests(result.requests);
      if (result.requests.length) setRequestsOpen(true);
      setListState("ready");
    } catch {
      if (read.current === controller) {
        setListState("error");
        setRequestsOpen(true);
      }
    } finally {
      window.clearTimeout(timeout);
      if (read.current === controller) read.current = null;
    }
  }

  useEffect(() => {
    setRequests([]);
    setRequestsOpen(false);
    setError("");
    setMessage("");
    setAccepting(null);
    void load();
    return () => { scope.current++; read.current?.abort(); read.current = null; };
  }, [apiBase, team.id, user?.id, token]);

  async function run(
    action: string,
    payload: Record<string, unknown>,
    success: string,
  ) {
    if (readOnly || write.current || listState !== "ready") return;
    const from = scope.current;
    write.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await command(action, payload);
      if (scope.current !== from) return;
      const refreshIdentity = action === "accept_change" && accepting?.kind === "captain";
      if (action === "accept_change") setAccepting(null);
      setMessage(success);
      // A failed read must never erase acknowledgement of a completed change.
      void load();
      onUpdated?.(success, refreshIdentity);
    } catch (e) {
      if (scope.current === from) setError(e instanceof Error ? e.message : "Unable to change team");
    } finally {
      write.current = false;
      setBusy(false);
    }
  }
  return (
    <details className="team-join-panel team-settings-panel team-settings-disclosure" aria-label="Team management">
      <summary className="team-tool-summary">
        <div>
          <h3>Team management</h3>
          <p className="team-section-hint">
            Manage captaincy handovers and member transfers.
          </p>
        </div>
        <span aria-hidden="true">＋</span>
      </summary>
      <div className="team-tool-content">
      {error && !accepting && (
        <p role="alert" className="payment-workspace-message is-error">
          {error}
        </p>
      )}
      {listState === "error" && (
        <p role="alert" className="payment-workspace-message is-error">
          Could not load member requests. Refresh changes to try again.
        </p>
      )}
      {message && (
        <p role="status" className="payment-workspace-message is-success">
          {message}
        </p>
      )}
      <details
        className="team-disclosure team-pending-changes"
        open={requestsOpen}
        onToggle={(event) => setRequestsOpen(event.currentTarget.open)}
      >
        <summary>
          Member requests {listState === "ready" && <span className="team-count">{requests.length}</span>}
        </summary>
        <div className="team-management-heading" style={{ marginTop: "12px" }}>
          <button
            type="button"
            className="btn-builder-white"
            disabled={busy || listState === "loading"}
            onClick={() => { setError(""); void load(); }}
          >
            Refresh changes
          </button>
        </div>
        {listState === "loading" && <p role="status">Loading member requests…</p>}
        {listState === "ready" && !requests.length && (
          <p className="team-management-copy">
            No pending handovers or transfers.
          </p>
        )}
        {listState === "ready" && requests.map((r) => (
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
        {!readOnly && accepting && (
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
