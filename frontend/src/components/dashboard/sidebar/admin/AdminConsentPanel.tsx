import { resolveApiBase } from '../../../../utils/api-base';
import React, { useEffect, useState } from "react";
export default function AdminConsentPanel({
  token,
}: {
  token?: string | null;
}) {
  const [members, setMembers] = useState<any[]>([]),
    [pending, setPending] = useState<Record<string, number>>({}),
    [filter, setFilter] = useState(""),
    [error, setError] = useState(""),
    [link, setLink] = useState(""),
    [report, setReport] = useState<any>(null),
    [minorCounts, setMinorCounts] = useState<any>(null),
    [revealedPhones, setRevealedPhones] = useState<Record<string, string>>({}),
    [revealingCallId, setRevealingCallId] = useState<string | null>(null);
  const api = resolveApiBase();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  async function load() {
    const res = await fetch(
      `${api}/api/admin/consent/members?status=${filter}`,
      { headers },
    );
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Unable to load confirmations");
    setMembers(d.members);
    setPending(d.pendingByTeam);
    setReport(d.minorReport);
    if (d.minorCounts) setMinorCounts(d.minorCounts);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [filter, token]);
  async function regenerate(id: string) {
    setError("");
    setLink("");
    try {
      const res = await fetch(`${api}/api/admin/consent/members/${id}/link`, {
        method: "POST",
        headers,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to generate link");
      setLink(`${window.location.origin}/confirm/${d.link.token}`);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function revealPhone(participantId: string, callId: string) {
    setError("");
    setRevealingCallId(callId);
    try {
      const res = await fetch(`${api}/api/consent/desk/${participantId}/reveal-phone`, {
        method: "POST",
        headers,
        body: JSON.stringify({ callId }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || "Unable to reveal phone number");
      setRevealedPhones((prev) => ({ ...prev, [callId]: d.phone }));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setRevealingCallId(null);
    }
  }

  return (
    <section className="neo-card">
      <h3>Participant consent confirmations</h3>
      <label>
        Filter{" "}
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="flagged">Flagged</option>
          <option value="minor_waiting">Minor waiting</option>
          <option value="approved_call">Approved by call</option>
          <option value="approved_paper">Approved by paper</option>
          <option value="refused_no_answer">Refused / no answer</option>
          <option value="under13_flagged">Under 13 flagged</option>
          <option value="minors">All Minors</option>
          <option value="parent_form_pending">Parent form pending</option>
        </select>
      </label>{" "}
      <button
        type="button"
        onClick={() => load().catch((e) => setError(e.message))}
      >
        Refresh
      </button>
      {error && <p role="alert">{error}</p>}
      {report && <p>Minors: {report.minors} · Parent form verified: {report.parentFormVerified} · Under 13 flagged: {report.under13Flagged}</p>}
      {minorCounts && (
        <p style={{ fontSize: "13px", color: "#334155" }}>
          <strong>Minor stats:</strong> Waiting: {minorCounts.minorWaiting} · Approved by Call: {minorCounts.approvedCall} · Approved by Paper: {minorCounts.approvedPaper} · Refused/No Answer: {minorCounts.refusedNoAnswer} · Under 13: {minorCounts.under13Flagged}
        </p>
      )}
      {link && (
        <p role="status">
          Share this replacement only with the verified member:{" "}
          <input
            readOnly
            value={link}
            aria-label="Replacement confirmation link"
          />
          <button
            type="button"
            onClick={() =>
              navigator.clipboard
                .writeText(link)
                .catch(() => setError("Clipboard unavailable; copy the field."))
            }
          >
            Copy link
          </button>
        </p>
      )}
      {members.map((m) => (
        <article key={m.id}>
          <p>
            <strong>{m.name}</strong> · {m.email} · {m.confirmationStatus}{" "}
            {m.sameDeviceAsCaptain && (
              <span>
                Flagged: same network and browser as captain (review signal
                only)
              </span>
            )}
          </p>
          <p>
            Squad {m.teamId}: {pending[m.teamId] || 0} pending
          </p>
          {m.ageCategory === 'minor' && (
            <div>
              <p>
                Minor · parent form verified: {m.guardianVerifiedInPersonAt ? 'yes' : 'no'}
                {m.guardianApproval?.outcome && (
                  <span> · Approval: <strong>{m.guardianApproval.outcome}</strong> ({m.guardianApproval.method || 'call'})</span>
                )}
              </p>
              {m.callHistory && m.callHistory.length > 0 && (
                <div style={{ margin: "8px 0", padding: "8px 12px", background: "#f8fafc", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontWeight: 700, fontSize: "11px", marginBottom: "4px" }}>
                    Call History ({m.callHistory.length}):
                  </div>
                  {m.callHistory.map((c: any) => (
                    <div key={c.id} style={{ fontSize: "11px", marginBottom: "4px" }}>
                      <strong>Attempt #{c.attemptCount}</strong> ({c.method}): <span style={{ textTransform: "uppercase", fontWeight: 700 }}>{c.outcome}</span> by {c.onboarderName || 'Staff'} at {new Date(c.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                      {c.hasPhone && (
                        <span>
                          {" "}· Phone:{" "}
                          {revealedPhones[c.id] ? (
                            <strong>{revealedPhones[c.id]} (Revealed - audited)</strong>
                          ) : (
                            <>
                              <span>{c.maskedPhone || "98••••••21"}</span>{" "}
                              <button
                                type="button"
                                disabled={revealingCallId === c.id}
                                onClick={() => revealPhone(m.id, c.id)}
                                style={{ fontSize: "10px", padding: "1px 6px", cursor: "pointer" }}
                              >
                                {revealingCallId === c.id ? "Revealing…" : "Reveal"}
                              </button>
                            </>
                          )}
                        </span>
                      )}
                      {c.notes && <em> — {c.notes}</em>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {m.confirmationStatus === "pending" && (
            <button type="button" onClick={() => regenerate(m.id)}>
              Regenerate link
            </button>
          )}
        </article>
      ))}
      {!members.length && <p>No members match this filter.</p>}
    </section>
  );
}
