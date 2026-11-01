import React, { useState, useEffect } from "react";
import ConsentFields from "./ConsentFields";
import { allChoices, type ConsentChoices } from "../../../../shared/consent";

interface DeskConsentProps {
  apiBase: string;
  token: string | null;
}

interface CallFormState {
  parentName: string;
  relationship: string;
  parentPhone: string;
  verifiedQuestions: boolean;
  witnessed: boolean;
  notes: string;
}

const defaultCallForm: CallFormState = {
  parentName: "",
  relationship: "",
  parentPhone: "",
  verifiedQuestions: false,
  witnessed: false,
  notes: "",
};

export default function DeskConsent({ apiBase, token }: DeskConsentProps) {
  const [members, setMembers] = useState<any[]>([]);
  const [active, setActive] = useState<any>(null);
  const [choices, setChoices] = useState<ConsentChoices>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [idType, setIdType] = useState("signed-form");
  const [activeMethods, setActiveMethods] = useState<Record<string, "call" | "paper">>({});
  const [callForms, setCallForms] = useState<Record<string, CallFormState>>({});

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  async function load() {
    const res = await fetch(`${apiBase}/api/consent/desk/members`, { headers });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Unable to load members");
    setMembers(d.members || []);
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [apiBase, token]);

  const updateCallForm = (id: string, updates: Partial<CallFormState>) => {
    setCallForms((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || defaultCallForm), ...updates },
    }));
  };

  async function recordAdultConsent() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${active.id}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ consents: allChoices(choices) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record consent");
      setActive(null);
      setChoices({});
      setMessage("In-person consent recorded.");
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitCallApproval(minor: any) {
    setBusy(true);
    setError("");
    setMessage("");
    const form = callForms[minor.id] || defaultCallForm;
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${minor.id}/parent-approval`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          method: "call",
          outcome: "agreed",
          parentName: form.parentName,
          relationship: form.relationship,
          parentPhone: form.parentPhone,
          verifiedQuestions: form.verifiedQuestions,
          witnessed: form.witnessed,
          notes: form.notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record call approval");
      setMessage(`Parent call approval recorded for ${minor.name}.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitNoAnswer(minor: any) {
    setBusy(true);
    setError("");
    setMessage("");
    const form = callForms[minor.id] || defaultCallForm;
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${minor.id}/parent-approval`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          method: "call",
          outcome: "no_answer",
          parentPhone: form.parentPhone,
          notes: form.notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record call attempt");
      const count = d.result?.attempt_count || 1;
      setMessage(`Call attempt recorded (${count}).`);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitRefusal(minor: any) {
    setBusy(true);
    setError("");
    setMessage("");
    const form = callForms[minor.id] || defaultCallForm;
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${minor.id}/parent-approval`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          method: "call",
          outcome: "refused",
          parentName: form.parentName,
          relationship: form.relationship,
          parentPhone: form.parentPhone,
          notes: form.notes,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record refusal");
      setMessage(`Parent refusal recorded for ${minor.name}. Entry blocked.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitPaperApproval(minor: any, noPhotoSticker = false) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${minor.id}/guardian-verify`, {
        method: "POST",
        headers,
        body: JSON.stringify({ idType, noPhotoSticker }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record paper approval");
      setMessage(noPhotoSticker ? "No-photo sticker recorded." : "Parent form received and ID seen.");
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitNoPhotoSticker(minor: any) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${minor.id}/no-photo`, {
        method: "POST",
        headers,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record no-photo sticker");
      setMessage(`No-photo sticker recorded for ${minor.name}.`);
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const adultPending = members.filter(
    (m) =>
      m.ageCategory !== "minor" &&
      m.confirmationStatus === "pending" &&
      `${m.name} ${m.email} ${m.teamId}`.toLowerCase().includes(search.toLowerCase())
  );

  const minors = members.filter((m) => m.ageCategory === "minor");

  return (
    <div style={{ display: "grid", gap: "20px" }}>
      {/* SECTION 1: IN-PERSON MEMBER CONSENT (ADULTS) */}
      <section className="dashboard-panel" style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "16px", padding: "24px", boxShadow: "4px 4px 0 #0B0F19" }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "10px", fontWeight: 800, color: "#FF5500", textTransform: "uppercase" }}>
          // IN-PERSON MEMBER CONSENT
        </div>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "20px", fontWeight: 700, margin: "6px 0 8px", color: "#0B0F19" }}>
          In-person member consent
        </h2>
        <p style={{ margin: "0 0 16px", color: "#64748B", fontSize: "13px", lineHeight: 1.55 }}>
          Verify the member in person. Show this screen to the member and let them choose their own options.
        </p>

        {error && (
          <div role="alert" style={{ marginBottom: "14px", padding: "10px 14px", background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: "8px", color: "#991B1B", fontSize: "13px", fontWeight: 600 }}>
            ✕ {error}
          </div>
        )}
        {message && (
          <div role="status" style={{ marginBottom: "14px", padding: "10px 14px", background: "#DCFCE7", border: "1px solid #86EFAC", borderRadius: "8px", color: "#166534", fontSize: "13px", fontWeight: 600 }}>
            ✓ {message}
          </div>
        )}

        <div style={{ marginBottom: "16px" }}>
          <label className="form-label" style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
            Find member
            <input
              type="text"
              className="form-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or squad ID"
              style={{ width: "100%", maxWidth: "360px", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px", marginTop: "4px" }}
            />
          </label>
        </div>

        {adultPending.slice(0, 50).map((m) => (
          <div key={m.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderTop: "1px solid #F1F5F9" }}>
            <div>
              <strong style={{ color: "#0B0F19", fontSize: "14px" }}>{m.name}</strong>
              <span style={{ color: "#64748B", fontSize: "13px", marginLeft: "8px" }}>· {m.college}</span>
            </div>
            <button
              type="button"
              className="btn-builder-white"
              style={{ padding: "6px 14px", fontSize: "12px", minHeight: "36px", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer" }}
              onClick={() => {
                setActive(m);
                setChoices({});
                setMessage("");
              }}
            >
              Record in-person consent
            </button>
          </div>
        ))}

        {active && (
          <div role="region" aria-label="Member chooses consent" style={{ marginTop: "18px", padding: "16px", background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "10px" }}>
            <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "16px", margin: "0 0 12px" }}>
              {active.name}: your choices
            </h3>
            <ConsentFields value={choices} onChange={setChoices} />
            <div style={{ marginTop: "14px", display: "flex", gap: "10px" }}>
              <button
                type="button"
                className="btn-builder-orange"
                disabled={busy || !choices.event_processing || !choices.age_18_declaration}
                onClick={recordAdultConsent}
                style={{ padding: "8px 16px", minHeight: "40px", cursor: busy ? "not-allowed" : "pointer" }}
              >
                Record these choices
              </button>
              <button
                type="button"
                className="btn-builder-white"
                onClick={() => setActive(null)}
                style={{ padding: "8px 16px", minHeight: "40px", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer" }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: PARENT APPROVAL FOR MINORS */}
      <section className="dashboard-panel" style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "16px", padding: "24px", boxShadow: "4px 4px 0 #0B0F19" }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "10px", fontWeight: 800, color: "#9333EA", textTransform: "uppercase" }}>
          // MINOR PARTICIPANT VERIFICATION
        </div>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "20px", fontWeight: 700, margin: "6px 0 8px", color: "#0B0F19" }}>
          Parent approval
        </h2>
        <p style={{ margin: "0 0 20px", color: "#64748B", fontSize: "13px", lineHeight: 1.55 }}>
          Participants aged 13–17 require verified parent permission before event entry. Choose phone call verification or paper backup below.
        </p>

        {minors.length === 0 ? (
          <p style={{ color: "#64748B", fontSize: "13px" }}>No minor participants currently registered or scanned.</p>
        ) : (
          <div style={{ display: "grid", gap: "24px" }}>
            {minors.map((minor) => {
              const currentMethod = activeMethods[minor.id] || "call";
              const form = callForms[minor.id] || defaultCallForm;
              const approval = minor.guardianApproval || {};
              const attempts = approval.attemptCount || 0;
              const isApproved = approval.outcome === "agreed" || Boolean(minor.guardianVerifiedInPersonAt);
              const isRefused = approval.outcome === "refused";
              const isBlockedAttempts = attempts >= 2 && !isApproved;

              const isPhoneValid = /^\+?[0-9]{10,15}$/.test(form.parentPhone.trim());
              const canAgreeCall =
                Boolean(form.parentName.trim()) &&
                Boolean(form.relationship.trim()) &&
                isPhoneValid &&
                form.verifiedQuestions &&
                !busy;

              return (
                <div
                  key={`minor-card-${minor.id}`}
                  style={{
                    border: "1px solid #CBD5E1",
                    borderRadius: "12px",
                    padding: "20px",
                    background: "#FAFAFA",
                    boxShadow: "2px 2px 0 #0B0F19",
                  }}
                >
                  {/* PLAYER HEADER INFO */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", marginBottom: "14px", paddingBottom: "12px", borderBottom: "1px solid #E2E8F0" }}>
                    <div>
                      <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "18px", fontWeight: 700, color: "#0B0F19" }}>
                        {minor.name}
                      </div>
                      <div style={{ fontSize: "13px", color: "#475569", marginTop: "2px" }}>
                        <strong>Team:</strong> {minor.teamName || minor.teamId || "Unassigned"} · <strong>School/College:</strong> {minor.college}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <span className="dashboard-status-pill" style={{ background: "#EDE9FE", color: "#6B21A8", border: "1px solid #C4B5FD", fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "6px" }}>
                        AGE 13–17
                      </span>
                      {isApproved && (
                        <span className="dashboard-status-pill" style={{ background: "#DCFCE7", color: "#166534", border: "1px solid #86EFAC", fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "6px" }}>
                          ✓ APPROVED
                        </span>
                      )}
                      {isRefused && (
                        <span className="dashboard-status-pill" style={{ background: "#FEE2E2", color: "#991B1B", border: "1px solid #FCA5A5", fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "6px" }}>
                          ✕ REFUSED
                        </span>
                      )}
                      {isBlockedAttempts && (
                        <span className="dashboard-status-pill" style={{ background: "#FEE2E2", color: "#991B1B", border: "1px solid #FCA5A5", fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "6px" }}>
                          DO NOT ADMIT
                        </span>
                      )}
                    </div>
                  </div>

                  {/* STATUS NOTICES */}
                  {isBlockedAttempts && (
                    <div role="alert" style={{ marginBottom: "14px", padding: "10px 14px", background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: "8px", color: "#991B1B", fontSize: "13px", fontWeight: 700 }}>
                      ⚠️ Do not admit — 2 unanswered call attempts. Please direct participant to Onboarder desk coordinator.
                    </div>
                  )}
                  {isRefused && (
                    <div role="alert" style={{ marginBottom: "14px", padding: "10px 14px", background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: "8px", color: "#991B1B", fontSize: "13px", fontWeight: 700 }}>
                      ✕ Do not admit — Parent refused permission. Entry is blocked.
                    </div>
                  )}
                  {isApproved && (
                    <div role="status" style={{ marginBottom: "14px", padding: "10px 14px", background: "#DCFCE7", border: "1px solid #86EFAC", borderRadius: "8px", color: "#166534", fontSize: "13px", fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>✓ Parent approval confirmed. Participant is eligible for entry.</span>
                      <button
                        type="button"
                        className="btn-builder-white"
                        disabled={busy}
                        onClick={() => submitNoPhotoSticker(minor)}
                        style={{ padding: "5px 12px", fontSize: "12px", border: "1px solid #86EFAC", borderRadius: "6px", cursor: "pointer", background: "#FFFFFF" }}
                      >
                        No-photo sticker
                      </button>
                    </div>
                  )}

                  {/* METHOD TOGGLE BUTTONS */}
                  <div style={{ display: "flex", gap: "8px", marginBottom: "16px" }}>
                    <button
                      type="button"
                      onClick={() => setActiveMethods((prev) => ({ ...prev, [minor.id]: "call" }))}
                      style={{
                        padding: "8px 14px",
                        fontSize: "12px",
                        fontWeight: 600,
                        borderRadius: "8px",
                        cursor: "pointer",
                        border: currentMethod === "call" ? "2px solid #0B0F19" : "1px solid #CBD5E1",
                        background: currentMethod === "call" ? "#0B0F19" : "#FFFFFF",
                        color: currentMethod === "call" ? "#FFFFFF" : "#334155",
                      }}
                    >
                      Phone call verification
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveMethods((prev) => ({ ...prev, [minor.id]: "paper" }))}
                      style={{
                        padding: "8px 14px",
                        fontSize: "12px",
                        fontWeight: 600,
                        borderRadius: "8px",
                        cursor: "pointer",
                        border: currentMethod === "paper" ? "2px solid #0B0F19" : "1px solid #CBD5E1",
                        background: currentMethod === "paper" ? "#0B0F19" : "#FFFFFF",
                        color: currentMethod === "paper" ? "#FFFFFF" : "#334155",
                      }}
                    >
                      Paper backup
                    </button>
                  </div>

                  {/* METHOD A: PHONE CALL */}
                  {currentMethod === "call" && (
                    <div style={{ display: "grid", gap: "14px" }}>
                      {/* SCRIPT BOX */}
                      <div
                        style={{
                          background: "#FFF7ED",
                          border: "1px solid #FDBA74",
                          borderLeft: "4px solid #FF5500",
                          borderRadius: "8px",
                          padding: "12px 16px",
                        }}
                      >
                        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "10px", fontWeight: 800, color: "#C2410C", marginBottom: "4px" }}>
                          TODO: legal review // CALL SCRIPT
                        </div>
                        <p style={{ margin: 0, fontSize: "13px", lineHeight: 1.5, color: "#0B0F19" }}>
                          "This is the Vayuthon hackathon desk. Your child <strong>{minor.name}</strong> from <strong>{minor.college}</strong> wants to take part in our 24-hour event at Chalapathi University, including staying overnight. We take photos and videos at the event, and we handle their details as in our Privacy Notice. Do you agree to their taking part?"
                        </p>
                      </div>

                      {/* CALL INPUTS */}
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                        <div>
                          <label className="form-label" style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                            Parent / Guardian phone number *
                          </label>
                          <div style={{ display: "flex", gap: "8px" }}>
                            <input
                              type="tel"
                              className="form-input"
                              value={form.parentPhone}
                              onChange={(e) => updateCallForm(minor.id, { parentPhone: e.target.value })}
                              placeholder="e.g. 9876543210"
                              style={{ flex: 1, padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px" }}
                            />
                            {form.parentPhone ? (
                              <a
                                href={`tel:${form.parentPhone}`}
                                role="button"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  padding: "8px 14px",
                                  background: "#FFFFFF",
                                  border: "1px solid #CBD5E1",
                                  borderRadius: "8px",
                                  color: "#0B0F19",
                                  fontSize: "12px",
                                  fontWeight: 600,
                                  textDecoration: "none",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                📞 Dial
                              </a>
                            ) : null}
                          </div>
                        </div>

                        <div>
                          <label className="form-label" style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                            Parent / Guardian full name *
                          </label>
                          <input
                            type="text"
                            className="form-input"
                            value={form.parentName}
                            onChange={(e) => updateCallForm(minor.id, { parentName: e.target.value })}
                            placeholder="Full name as stated on call"
                            style={{ width: "100%", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px" }}
                          />
                        </div>

                        <div>
                          <label className="form-label" style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                            Relationship to participant *
                          </label>
                          <input
                            type="text"
                            className="form-input"
                            value={form.relationship}
                            onChange={(e) => updateCallForm(minor.id, { relationship: e.target.value })}
                            placeholder="Mother, Father, Legal Guardian"
                            style={{ width: "100%", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px" }}
                          />
                        </div>
                      </div>

                      {/* CHECKBOXES */}
                      <div style={{ display: "grid", gap: "8px", marginTop: "4px" }}>
                        <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "13px", color: "#0B0F19", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={form.verifiedQuestions}
                            onChange={(e) => updateCallForm(minor.id, { verifiedQuestions: e.target.checked })}
                            style={{ marginTop: "3px" }}
                          />
                          <span>
                            <strong>Required:</strong> Parent confirmed the player's full name and school/college or date of birth
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: "13px", color: "#475569", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={form.witnessed}
                            onChange={(e) => updateCallForm(minor.id, { witnessed: e.target.checked })}
                            style={{ marginTop: "3px" }}
                          />
                          <span>Call witnessed by a second staff member (optional)</span>
                        </label>
                      </div>

                      {/* NOTES */}
                      <div>
                        <label className="form-label" style={{ display: "block", fontSize: "12px", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
                          Desk notes (optional — never enter ID numbers or photo links)
                        </label>
                        <input
                          type="text"
                          className="form-input"
                          maxLength={500}
                          value={form.notes}
                          onChange={(e) => updateCallForm(minor.id, { notes: e.target.value })}
                          placeholder="e.g. Call verified from reception desk"
                          style={{ width: "100%", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px" }}
                        />
                      </div>

                      {/* CALL ACTION BUTTONS */}
                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginTop: "6px" }}>
                        <button
                          type="button"
                          className="btn-builder-orange"
                          disabled={!canAgreeCall}
                          onClick={() => submitCallApproval(minor)}
                          style={{
                            padding: "10px 18px",
                            minHeight: "40px",
                            fontSize: "13px",
                            fontWeight: 700,
                            borderRadius: "8px",
                            cursor: canAgreeCall ? "pointer" : "not-allowed",
                            opacity: canAgreeCall ? 1 : 0.6,
                          }}
                        >
                          Parent agreed by call
                        </button>

                        <button
                          type="button"
                          className="btn-builder-white"
                          disabled={busy}
                          onClick={() => submitNoAnswer(minor)}
                          style={{
                            padding: "10px 16px",
                            minHeight: "40px",
                            fontSize: "13px",
                            fontWeight: 600,
                            border: "1px solid #CBD5E1",
                            borderRadius: "8px",
                            cursor: busy ? "not-allowed" : "pointer",
                            background: "#FFFFFF",
                          }}
                        >
                          Parent did not answer {attempts > 0 ? `(${attempts})` : ""}
                        </button>

                        <button
                          type="button"
                          className="btn-builder-white"
                          disabled={busy}
                          onClick={() => submitRefusal(minor)}
                          style={{
                            padding: "10px 16px",
                            minHeight: "40px",
                            fontSize: "13px",
                            fontWeight: 600,
                            border: "1px solid #FCA5A5",
                            borderRadius: "8px",
                            color: "#991B1B",
                            cursor: busy ? "not-allowed" : "pointer",
                            background: "#FEF2F2",
                          }}
                        >
                          Parent refused
                        </button>
                      </div>
                    </div>
                  )}

                  {/* METHOD B: PAPER BACKUP */}
                  {currentMethod === "paper" && (
                    <div style={{ display: "grid", gap: "14px" }}>
                      <p style={{ margin: 0, fontSize: "13px", color: "#475569" }}>
                        Verify the physical signed parent consent form presented by the participant at the desk. Inspect their ID type only — do not record ID numbers.
                      </p>

                      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                        <label className="form-label" style={{ fontSize: "12px", fontWeight: 600, color: "#334155" }}>
                          ID type seen:
                          <select
                            value={idType}
                            onChange={(e) => setIdType(e.target.value)}
                            style={{ marginLeft: "8px", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px", background: "#FFFFFF", minHeight: "40px" }}
                          >
                            <option value="signed-form">Signed form only</option>
                            <option value="aadhaar-card">Aadhaar card</option>
                            <option value="passport">Passport</option>
                            <option value="driving-licence">Driving licence</option>
                            <option value="voter-id">Voter ID</option>
                          </select>
                        </label>
                      </div>

                      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn-builder-orange"
                          disabled={busy}
                          onClick={() => submitPaperApproval(minor, false)}
                          style={{ padding: "10px 18px", minHeight: "40px", fontSize: "13px", fontWeight: 700, borderRadius: "8px", cursor: busy ? "not-allowed" : "pointer" }}
                        >
                          Parent form received and ID seen
                        </button>

                        <button
                          type="button"
                          className="btn-builder-white"
                          disabled={busy}
                          onClick={() => submitPaperApproval(minor, true)}
                          style={{ padding: "10px 16px", minHeight: "40px", fontSize: "13px", fontWeight: 600, border: "1px solid #CBD5E1", borderRadius: "8px", cursor: busy ? "not-allowed" : "pointer", background: "#FFFFFF" }}
                        >
                          No-photo sticker
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
