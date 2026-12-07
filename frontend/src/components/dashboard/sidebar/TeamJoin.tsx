import { normalizeTeamInviteCode, teamInviteCodeError } from '../../../utils/team-invite-code';
import AffiliationFields from '../../registration/AffiliationFields';
import type { ParticipantStatus } from '../../../../../shared/participant-affiliation';
import { useEffect, useRef, useState } from "react";
import type { AuthUser } from "../types";

type Request = { id: string; name: string; college: string };
type Mine = { id: string; teamName: string; status: string };
export default function TeamJoin({
  apiBase,
  token,
  user,
  teamId,
  canManage = true,
  defaultOpen = false,
  onUpdated,
}: {
  apiBase: string;
  token?: string | null;
  user?: AuthUser | null;
  teamId?: string;
  canManage?: boolean;
  defaultOpen?: boolean;
  onUpdated?: () => void;
}) {
  const [code, setCode] = useState("");
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [previewResult, setPreview] = useState<{
    code: string;
    teamName: string;
    captainName: string;
  } | null>(null);
  // Ignore a preview that arrives after the participant edits the code.
  const preview = previewResult?.code === code ? previewResult : null;
  const [requests, setRequests] = useState<Request[]>([]);
  const [mine, setMine] = useState<Mine | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [readStatus, setReadStatus] = useState<"loading" | "ready" | "error">("loading");
  const [syncPending, setSyncPending] = useState(false);
  const read = useRef<AbortController | null>(null);
  const running = useRef(false);
  const scope = useRef(0);
  const [details, setDetails] = useState({
    name: user?.fullName || "",
    phone: user?.phone || "",
    participantStatus: (user?.participantStatus || "student") as ParticipantStatus,
    organization: user?.organization || "",
    jobRole: user?.jobRole || "",
    collegeId: user?.collegeId || undefined,
    college: user?.college || "",
    degree: user?.degree || "",
    graduationYear: user?.graduationYear || 2026,
  });
  async function command(
    action: string,
    payload: Record<string, unknown> = {},
    signal?: AbortSignal,
  ) {
    const authToken = token || localStorage.getItem("vayuthon_token");
    const from = scope.current;
    if (!authToken) throw new Error("Sign in again to view invitations.");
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
    if (from !== scope.current) throw new Error("The invitation workspace changed.");
    if (!res.ok || !data?.success)
      throw new Error(data.error || "Unable to process request");
    return data;
  }
  async function load() {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setReadStatus("loading");
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const data = await command(
        teamId ? (canManage ? "overview" : "code") : "mine",
        teamId ? { teamId } : {}, controller.signal,
      );
      if (read.current !== controller) return;
      if (teamId) {
        if ((data.code !== null && typeof data.code !== "string") || (canManage && !Array.isArray(data.requests))) throw new Error();
        setActiveCode(data.code);
        if (canManage) setRequests(data.requests);
      } else {
        if (data.request !== null && (typeof data.request?.id !== "string" ||
          typeof data.request?.teamName !== "string" || typeof data.request?.status !== "string")) throw new Error();
        setMine(data.request);
        if (data.request?.status === "approved") onUpdated?.();
      }
      setReadStatus("ready");
      setSyncPending(false);
    } catch {
      if (read.current === controller) setReadStatus("error");
    } finally {
      window.clearTimeout(timeout);
      if (read.current === controller) read.current = null;
    }
  }

  useEffect(() => {
    setActiveCode(null);
    setRequests([]);
    setPreview(null);
    setMine(null);
    setMessage("");
    setError("");
    setSyncPending(false);
    void load();
    return () => { scope.current++; read.current?.abort(); read.current = null; };
  }, [apiBase, teamId, token, user?.id, canManage]);

  async function run(work: () => Promise<void>) {
    if (running.current || syncPending) return;
    const from = scope.current;
    running.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
    } catch (e) {
      if (scope.current === from) setError(e instanceof Error ? e.message : "Unable to process request");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const fieldStyle = {
    padding: "9px 10px",
    border: "1px solid #CBD5E1",
    borderRadius: "6px",
    width: "100%",
    boxSizing: "border-box" as const,
    fontSize: "13px",
    background: "#fff",
    color: "#0B0F19",
  };
  const buttonStyle = {
    padding: "8px 12px",
    fontSize: "12px",
    borderRadius: "6px",
  };
  const codeControls = (
    <>
      {canManage && (
        <button
          type="button"
          className="btn-builder-orange"
          style={buttonStyle}
          disabled={busy || syncPending || readStatus !== "ready"}
          onClick={() =>
            run(async () => {
              await command("rotate", { teamId });
              setActiveCode(null);
              setSyncPending(true);
              setMessage("New code created. Previous code no longer works.");
              await load();
            })
          }
        >
          {activeCode ? "Regenerate code" : "Generate code"}
        </button>
      )}
      {canManage && activeCode && (
        <button
          type="button"
          className="btn-builder-white"
          style={buttonStyle}
          disabled={busy || syncPending || readStatus !== "ready"}
          onClick={() =>
            run(async () => {
              await command("disable", { teamId });
              setActiveCode(null);
              setSyncPending(true);
              setMessage("The team code was disabled.");
              await load();
            })
          }
        >
          Disable code
        </button>
      )}
    </>
  );
  const refreshControl = (
    <button
      type="button"
      className="btn-builder-white"
      style={buttonStyle}
      disabled={busy}
      onClick={() => void load()}
    >
      {canManage ? "Refresh requests" : "Refresh code"}
    </button>
  );
  return (
    <details
      open={defaultOpen || undefined}
      className="team-join-panel"
      aria-label={teamId ? "Team invitations" : "Join a team"}
    >
      <summary className="team-tool-summary">
        <span>
        <strong>
          {teamId ? "Invite teammates" : "I have a team code"}
        </strong>
        <p
          style={{
            margin: "0 0 14px",
            fontSize: "13px",
            lineHeight: 1.6,
            color: "#64748B",
          }}
        >
          {teamId
            ? canManage
              ? "Share the code with a teammate, then approve their request below."
              : "Share this code with a friend. Your captain approves every join request."
            : "Use the invite code shared by the captain, not the Squad ID. Your account email will be used."}
        </p>
        </span><span aria-hidden="true">＋</span>
      </summary>
      <div className="team-tool-content">
      {error && (
        <p role="alert" className="payment-workspace-message is-error">
          {error}
        </p>
      )}
      {readStatus === "error" && (
        <div>
          <p role="alert" className="payment-workspace-message is-error">Could not load invitation status.</p>
          <button type="button" className="btn-builder-white" disabled={busy} onClick={() => void load()}>Retry invitation status</button>
        </div>
      )}
      {message && (
        <p role="status" className="payment-workspace-message is-success">
          {message}
        </p>
      )}
      {teamId ? (
        <>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "8px",
              alignItems: "center",
            }}
          >
            {readStatus === "ready" && activeCode ? (
              <>
                <code
                  style={{
                    padding: "10px",
                    background: "#F1F5F9",
                    fontSize: "15px",
                    letterSpacing: ".08em",
                    overflowWrap: "anywhere",
                  }}
                >
                  {activeCode}
                </code>
                <button
                  type="button"
                  className="btn-builder-white"
                  style={buttonStyle}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await navigator.clipboard.writeText(activeCode);
                      setMessage("Team code copied.");
                    })
                  }
                >
                  Copy code
                </button>
              </>
            ) : readStatus === "ready" && (
              <span style={{ fontSize: "13px", color: "#64748B" }}>
                No active code
              </span>
            )}
            {canManage &&
              (activeCode ? (
                <details className="team-code-options team-disclosure">
                  <summary>Code options</summary>
                  <div className="team-management-actions">{codeControls}</div>
                </details>
              ) : (
                codeControls
              ))}
            {!canManage && refreshControl}
          </div>
          {canManage && (
            <details
              className="team-disclosure team-pending-changes"
              open={requests.length > 0}
            >
              <summary>
                Join requests{" "}
                {readStatus === "ready" && <span className="team-count">{requests.length}</span>}
              </summary>
              {refreshControl}
              {readStatus === "ready" && !requests.length && (
                <p style={{ fontSize: "13px", color: "#64748B" }}>
                  No pending requests.
                </p>
              )}
              {readStatus === "ready" && requests.map((req) => (
                <div
                  key={req.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: "12px",
                    flexWrap: "wrap",
                    alignItems: "center",
                    padding: "12px 0",
                    borderTop: "1px solid #E2E8F0",
                  }}
                >
                  <div>
                    <strong>{req.name}</strong>
                    <p
                      style={{
                        margin: "4px 0",
                        fontSize: "12px",
                        color: "#64748B",
                      }}
                    >
                      {req.college}
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    {(["approve", "reject"] as const).map((action) => (
                      <button
                        key={action}
                        type="button"
                        className={
                          action === "approve"
                            ? "btn-builder-orange"
                            : "btn-builder-white"
                        }
                        style={buttonStyle}
                        disabled={busy}
                        aria-label={`${action === "approve" ? "Approve" : "Reject"} ${req.name}`}
                        onClick={() =>
                          run(async () => {
                            await command(action, { requestId: req.id });
                            setRequests(current => current.filter(item => item.id !== req.id));
                            setSyncPending(true);
                            setMessage(
                              action === "approve"
                                ? "Member added. Their consent is still pending."
                                : "Request rejected.",
                            );
                            onUpdated?.();
                            await load();
                          })
                        }
                      >
                        {action === "approve" ? "Approve" : "Reject"}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </details>
          )}
        </>
      ) : mine?.status === "pending" || mine?.status === "approved" ? (
        <div>
          <p style={{ fontSize: "14px" }}>
            Team: <strong>{mine.teamName}</strong> ·{" "}
            {mine.status === "pending"
              ? "Awaiting captain approval"
              : "Approved"}
          </p>
          <button
            type="button"
            className="btn-builder-white"
            style={buttonStyle}
            disabled={busy}
            onClick={() => void load()}
          >
            Refresh status
          </button>
          {mine.status === "pending" && (
            <button
              type="button"
              className="btn-builder-white"
              style={{ ...buttonStyle, marginLeft: "8px" }}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await command("cancel", { requestId: mine.id });
                  setMine(null);
                  setSyncPending(true);
                  setMessage("Request cancelled.");
                  await load();
                })
              }
            >
              Cancel request
            </button>
          )}
        </div>
      ) : (
        <>
          {mine && (
            <p role="status" style={{ fontSize: "13px" }}>
              Your previous request to {mine.teamName} was {mine.status}. You
              can request again.
            </p>
          )}
          <form
            noValidate
            data-form-validation="custom"
            onSubmit={(e) => {
              e.preventDefault();
              const invalidCode = teamInviteCodeError(code);
              if (invalidCode) {
                setError(invalidCode);
                return;
              }
              run(async () => {
                setPreview(null);
                const result = await command("preview", { code });
                setPreview({ code, teamName: result.teamName, captainName: result.captainName });
              });
            }}
            style={{
              display: "flex",
              gap: "8px",
              flexWrap: "wrap",
              alignItems: "end",
            }}
          >
            <label style={{ flex: "1 1 220px", fontSize: "12px" }}>
              Team code
              <input
                value={code}
                onChange={(e) => {
                  setCode(normalizeTeamInviteCode(e.target.value));
                  setPreview(null);
                  setError("");
                }}
                required
                autoComplete="off"
                style={{
                  ...fieldStyle,
                  marginTop: "6px",
                  fontFamily: "monospace",
                }}
              />
            </label>
            <button
              type="submit"
              className="btn-builder-white"
              style={buttonStyle}
              disabled={busy || syncPending}
            >
              Preview team
            </button>
          </form>
          {preview && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await command("request", { code: preview.code, details });
                  setPreview(null);
                  setSyncPending(true);
                  setMessage(
                    "Request sent to the captain. You have not joined yet.",
                  );
                  await load();
                });
              }}
              style={{ marginTop: "16px" }}
            >
              <p style={{ fontSize: "14px" }}>
                <strong>{preview.teamName}</strong> · Captain:{" "}
                {preview.captainName}
              </p>
              <div className="team-join-fields">
                {(
                  [
                    "name",
                    "phone",
                  ] as const
                ).map((key) => (
                  <label
                    key={key}
                    style={{ fontSize: "12px", display: "grid", gap: "6px" }}
                  >
                    {
                      {
                        name: "Full name",
                        phone: "Phone",
                        college: "College",
                        degree: "Degree",
                        graduationYear: "Graduation year",
                      }[key]
                    }
                    <input
                      required
                      value={details[key]}
                      type={key === "phone" ? "tel" : "text"}
                      minLength={key === "phone" ? 10 : 2}
                      maxLength={
                        key === "phone" ? 15 : 100
                      }
                      style={fieldStyle}
                      onChange={(e) =>
                        setDetails((d) => ({
                          ...d,
                          [key]:
                            e.target.value,
                        }))
                      }
                    />
                  </label>
                ))}
                <AffiliationFields value={details} apiBase={apiBase} onChange={changes => setDetails(previous => ({ ...previous, ...changes, college: changes.college ?? previous.college, collegeId: changes.collegeId === null ? undefined : ('collegeId' in changes ? changes.collegeId : previous.collegeId), degree: changes.degree ?? previous.degree, organization: changes.organization ?? previous.organization, jobRole: changes.jobRole ?? previous.jobRole, graduationYear: changes.graduationYear === undefined ? previous.graduationYear : Number(changes.graduationYear) }))} />
              </div>
              <button
                type="submit"
                className="btn-builder-orange"
                style={{ ...buttonStyle, marginTop: "14px" }}
                disabled={busy || syncPending}
              >
                Request to join
              </button>
            </form>
          )}
        </>
      )}
      </div>
    </details>
  );
}
