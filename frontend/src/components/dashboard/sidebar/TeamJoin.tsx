import AffiliationFields from '../../registration/AffiliationFields';
import type { ParticipantStatus } from '../../../../../shared/participant-affiliation';
import { useEffect, useState } from "react";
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
      throw new Error(data.error || "Unable to process request");
    return data;
  }
  async function load() {
    const data = await command(
      teamId ? (canManage ? "overview" : "code") : "mine",
      teamId ? { teamId } : {},
    );
    if (teamId) {
      setActiveCode(data.code);
      setRequests(data.requests || []);
    } else {
      setMine(data.request);
      if (data.request?.status === "approved") onUpdated?.();
    }
  }
  useEffect(() => {
    setActiveCode(null);
    setRequests([]);
    setPreview(null);
    setMine(null);
    load().catch((e) => setError(e.message));
  }, [teamId, token, user?.id, canManage]);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
    } catch (e: any) {
      setError(e.message);
    } finally {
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
          disabled={busy}
          onClick={() =>
            run(async () => {
              await command("rotate", { teamId });
              await load();
              setMessage("New code created. Previous code no longer works.");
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
          disabled={busy}
          onClick={() =>
            run(async () => {
              await command("disable", { teamId });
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
      onClick={() => run(load)}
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
            : "Preview the team and ask its captain to approve your membership. Your account email will be used."}
        </p>
        </span><span aria-hidden="true">＋</span>
      </summary>
      <div className="team-tool-content">
      {error && (
        <p role="alert" className="payment-workspace-message is-error">
          {error}
        </p>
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
            {activeCode ? (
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
            ) : (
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
                <span className="team-count">{requests.length}</span>
              </summary>
              {refreshControl}
              {!requests.length && (
                <p style={{ fontSize: "13px", color: "#64748B" }}>
                  No pending requests.
                </p>
              )}
              {requests.map((req) => (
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
                            await load();
                            onUpdated?.();
                            setMessage(
                              action === "approve"
                                ? "Member added. Their consent is still pending."
                                : "Request rejected.",
                            );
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
            onClick={() => run(load)}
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
                  await load();
                  setMessage("Request cancelled.");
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
            onSubmit={(e) => {
              e.preventDefault();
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
                  setCode(e.target.value.toUpperCase().replace(/\s/g, ""));
                  setPreview(null);
                }}
                required
                minLength={16}
                maxLength={16}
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
              disabled={busy}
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
                  await load();
                  setMessage(
                    "Request sent to the captain. You have not joined yet.",
                  );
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
                disabled={busy}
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
