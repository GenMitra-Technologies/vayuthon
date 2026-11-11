import React, { useState, useEffect, useRef } from "react";
import ConsentFields from "./ConsentFields";
import { allChoices, type ConsentChoices } from "../../../../shared/consent";
import "./privacy.css";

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

const ALLOWED_ROLES = ["onboarder", "coordinator", "admin", "super_admin"];

export default function DeskConsentStation() {
  const apiBase =
    (typeof window !== "undefined" && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    "";

  const [token, setToken] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("vayuthon_token");
  });

  const [user, setUser] = useState<any>(() => {
    if (typeof window === "undefined") return null;
    try {
      const stored = localStorage.getItem("vayuthon_user");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [authChecking, setAuthChecking] = useState(true);
  const [members, setMembers] = useState<any[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeAdult, setActiveAdult] = useState<any>(null);
  const [adultChoices, setAdultChoices] = useState<ConsentChoices>({});
  const [idType, setIdType] = useState("signed-form");
  const [activeMethods, setActiveMethods] = useState<Record<string, "call" | "paper">>({});
  const [callForms, setCallForms] = useState<Record<string, CallFormState>>({});
  const [selectedMinorId, setSelectedMinorId] = useState<string | null>(null);

  // M2: Minor counts, status filter, and phone reveal audit state
  const [minorCounts, setMinorCounts] = useState<{
    minorWaiting: number;
    approvedCall: number;
    approvedPaper: number;
    refusedNoAnswer: number;
    under13Flagged: number;
  } | null>(null);
  const [minorFilter, setMinorFilter] = useState<string>("all");
  const [revealedPhones, setRevealedPhones] = useState<Record<string, string>>({});
  const [revealingCallId, setRevealingCallId] = useState<string | null>(null);

  // Camera QR scanner state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const scannerRef = useRef<any>(null);
  const scanningRef = useRef(false);

  // Read URL query parameter for preselection
  const preselectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const preselected = params.get("id") || params.get("participantId");
      if (preselected) {
        preselectedIdRef.current = preselected;
        setSelectedMinorId(preselected);
      }
    }
  }, []);

  // Auth verification
  useEffect(() => {
    if (typeof window === "undefined") return;
    const currentToken = localStorage.getItem("vayuthon_token");
    if (!currentToken) {
      window.location.replace("/login");
      return;
    }
    setToken(currentToken);

    fetch(`${apiBase}/api/auth/me`, {
      headers: { Authorization: `Bearer ${currentToken}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.user) {
          setUser(data.user);
          localStorage.setItem("vayuthon_user", JSON.stringify(data.user));
        }
      })
      .catch(() => {})
      .finally(() => {
        setAuthChecking(false);
      });
  }, [apiBase]);

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  async function loadMembers() {
    if (!token) return;
    setLoadingMembers(true);
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/members`, { headers });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to load members");
      const list = d.members || [];
      setMembers(list);
      if (d.minorCounts) {
        setMinorCounts(d.minorCounts);
      }

      // Check if preselected participant is present in list
      if (preselectedIdRef.current) {
        const found = list.find((m: any) => m.id === preselectedIdRef.current);
        if (found) {
          if (found.ageCategory === "minor") {
            setSelectedMinorId(found.id);
          } else {
            setActiveAdult(found);
          }
        }
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoadingMembers(false);
    }
  }

  // M2: Reveal masked guardian phone number with server-side audit
  const revealPhone = async (participantId: string, callId: string) => {
    if (!token) return;
    setError("");
    setRevealingCallId(callId);
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${participantId}/reveal-phone`, {
        method: "POST",
        headers,
        body: JSON.stringify({ callId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Unable to reveal phone number");
      setRevealedPhones((prev) => ({ ...prev, [callId]: data.phone }));
    } catch (err: any) {
      setError(err.message || "Failed to reveal phone number");
    } finally {
      setRevealingCallId(null);
    }
  };

  useEffect(() => {
    if (!authChecking && token && user && ALLOWED_ROLES.includes(user.role)) {
      loadMembers();
    }
  }, [authChecking, token, user?.role]);

  const updateCallForm = (id: string, updates: Partial<CallFormState>) => {
    setCallForms((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || defaultCallForm), ...updates },
    }));
  };

  async function recordAdultConsent() {
    if (!activeAdult) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(`${apiBase}/api/consent/desk/${activeAdult.id}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ consents: allChoices(adultChoices) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Unable to record consent");
      setActiveAdult(null);
      setAdultChoices({});
      setMessage(`In-person consent recorded for ${activeAdult.name}.`);
      await loadMembers();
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
      setMessage(`Parent call approval recorded for ${minor.name}. Scanner admission is unblocked.`);
      await loadMembers();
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
      await loadMembers();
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
      await loadMembers();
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
      setMessage(noPhotoSticker ? "No-photo sticker recorded." : "Parent form received and ID seen. Scanner admission is unblocked.");
      await loadMembers();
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
      await loadMembers();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Camera QR scanner logic
  const stopCamera = async () => {
    scanningRef.current = false;
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {}
      scannerRef.current = null;
    }
    setCameraOpen(false);
    setCameraLoading(false);
  };

  const handleQrScanned = async (decodedText: string) => {
    await stopCamera();
    const clean = decodedText.trim();
    setSearch(clean);
    // Try to find matching member
    const match = members.find(
      (m) =>
        m.id === clean ||
        m.checkin_token === clean ||
        m.email?.toLowerCase() === clean.toLowerCase() ||
        m.name?.toLowerCase().includes(clean.toLowerCase())
    );
    if (match) {
      if (match.ageCategory === "minor") {
        setSelectedMinorId(match.id);
        setMessage(`Scanned participant: ${match.name}`);
      } else {
        setActiveAdult(match);
        setMessage(`Scanned adult member: ${match.name}`);
      }
    }
  };

  const startCamera = async () => {
    setError("");
    setMessage("");
    setCameraOpen(true);
    setCameraLoading(true);
    window.setTimeout(async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const scanner = new Html5Qrcode("desk-qr-camera");
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (text) => {
            if (scanningRef.current) return;
            scanningRef.current = true;
            await handleQrScanned(text);
          },
          () => undefined
        );
        setCameraLoading(false);
      } catch (err: any) {
        setError(err?.message || "Camera access was unavailable. Allow camera permission and try again.");
        await stopCamera();
      }
    }, 0);
  };

  useEffect(() => () => { void stopCamera(); }, []);

  // M2: Compute staff counts and filters
  const counts = minorCounts || {
    minorWaiting: members.filter((m) => m.ageCategory === "minor" && !m.under13FlaggedAt && m.guardianApproval?.outcome !== "agreed").length,
    approvedCall: members.filter((m) => m.ageCategory === "minor" && m.guardianApproval?.outcome === "agreed" && m.guardianApproval?.method === "call").length,
    approvedPaper: members.filter((m) => m.ageCategory === "minor" && m.guardianApproval?.outcome === "agreed" && m.guardianApproval?.method === "paper").length,
    refusedNoAnswer: members.filter((m) => m.ageCategory === "minor" && (m.guardianApproval?.outcome === "refused" || m.guardianApproval?.outcome === "no_answer")).length,
    under13Flagged: members.filter((m) => Boolean(m.under13FlaggedAt) || m.ageCategory === "under_13").length,
  };

  // Filter minors and adults
  const s = search.toLowerCase();
  const allMinors = members.filter((m) => m.ageCategory === "minor" || (minorFilter === "under13" && Boolean(m.under13FlaggedAt)));
  const filteredMinors = allMinors.filter((m) => {
    if (selectedMinorId && m.id === selectedMinorId) return true;
    if (minorFilter === "waiting" && (m.under13FlaggedAt || m.guardianApproval?.outcome === "agreed")) return false;
    if (minorFilter === "call" && (m.guardianApproval?.outcome !== "agreed" || m.guardianApproval?.method !== "call")) return false;
    if (minorFilter === "paper" && (m.guardianApproval?.outcome !== "agreed" || m.guardianApproval?.method !== "paper")) return false;
    if (minorFilter === "refused" && (m.guardianApproval?.outcome !== "refused" && m.guardianApproval?.outcome !== "no_answer")) return false;
    if (minorFilter === "under13" && (!m.under13FlaggedAt && m.ageCategory !== "under_13")) return false;
    if (!s) return true;
    return (
      m.name?.toLowerCase().includes(s) ||
      m.email?.toLowerCase().includes(s) ||
      m.college?.toLowerCase().includes(s) ||
      m.teamName?.toLowerCase().includes(s) ||
      m.teamId?.toLowerCase().includes(s) ||
      m.id?.toLowerCase().includes(s)
    );
  });

  const adultPending = members.filter(
    (m) =>
      m.ageCategory !== "minor" &&
      m.confirmationStatus === "pending" &&
      (!s || `${m.name} ${m.email} ${m.college} ${m.teamId}`.toLowerCase().includes(s))
  );

  // Auth checking indicator
  if (authChecking) {
    return (
      <div style={{ textAlign: "center", padding: "80px 20px", fontFamily: "'JetBrains Mono', monospace" }}>
        <div style={{ fontSize: "16px", fontWeight: 700, color: "#0B0F19" }}>VERIFYING AUTHORIZATION...</div>
        <p style={{ color: "#64748B", fontSize: "13px", marginTop: "8px" }}>Checking staff access permissions</p>
      </div>
    );
  }

  // Access denied guard
  if (!user || !ALLOWED_ROLES.includes(user.role)) {
    return (
      <div style={{ maxWidth: "600px", margin: "40px auto", textAlign: "center" }}>
        <section className="dashboard-panel" style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: "16px", padding: "40px 24px", boxShadow: "4px 4px 0 #0B0F19" }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", fontWeight: 800, color: "#DC2626" }}>
            // ACCESS RESTRICTED
          </div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "24px", fontWeight: 700, margin: "12px 0", color: "#0B0F19" }}>
            No Access to Desk Consent
          </h1>
          <p style={{ color: "#64748B", fontSize: "14px", lineHeight: 1.55, marginBottom: "24px" }}>
            This station is restricted to onboarders, coordinators, and administrators. You do not have permission to access in-person consent or minor parent approval tools.
          </p>
          <a
            href="/dashboard"
            className="btn-builder-white"
            style={{ textDecoration: "none", padding: "10px 20px", borderRadius: "8px", display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            ← Return to Dashboard
          </a>
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "24px" }}>
      {/* STATION HEADER */}
      <section
        className="dashboard-panel"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "4px 4px 0 #0B0F19",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", fontWeight: 800, color: "#FF5500", textTransform: "uppercase" }}>
            // DESK OPERATIONS
          </div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "26px", fontWeight: 800, margin: "6px 0 8px", color: "#0B0F19" }}>
            Desk Consent & Parent Approval
          </h1>
          <p style={{ margin: 0, color: "#64748B", fontSize: "14px", lineHeight: 1.55, maxWidth: "700px" }}>
            Process minor parent approvals and record in-person adult consent choices. Participants aged 13–17 remain blocked from scanner admission until approved.
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={loadMembers}
            disabled={loadingMembers}
            className="btn-builder-white"
            style={{ padding: "8px 16px", minHeight: "40px", fontSize: "13px", fontWeight: 600, border: "1px solid #CBD5E1", borderRadius: "8px", cursor: loadingMembers ? "wait" : "pointer", background: "#FFFFFF" }}
          >
            {loadingMembers ? "Refreshing…" : "Refresh list"}
          </button>
          <a
            href="/dashboard"
            className="btn-builder-white"
            style={{ textDecoration: "none", padding: "8px 16px", minHeight: "40px", fontSize: "13px", fontWeight: 600, border: "1px solid #CBD5E1", borderRadius: "8px", display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            ← Return to Dashboard
          </a>
        </div>
      </section>

      {/* FEEDBACK ALERTS */}
      {error && (
        <div role="alert" style={{ padding: "12px 16px", background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: "8px", color: "#991B1B", fontSize: "13px", fontWeight: 600 }}>
          ✕ {error}
        </div>
      )}
      {message && (
        <div role="status" style={{ padding: "12px 16px", background: "#DCFCE7", border: "1px solid #86EFAC", borderRadius: "8px", color: "#166534", fontSize: "13px", fontWeight: 600 }}>
          ✓ {message}
        </div>
      )}

      {/* M2: MINOR ADMIN STATS STRIP & FILTERS */}
      <section
        className="dashboard-panel"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "16px",
          padding: "16px 20px",
          boxShadow: "2px 2px 0 #0B0F19",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", fontWeight: 800, color: "#64748B", textTransform: "uppercase" }}>
            Staff Minor Status Counts & Filters
          </div>
          {minorFilter !== "all" && (
            <button
              type="button"
              onClick={() => setMinorFilter("all")}
              className="btn-builder-white"
              style={{ padding: "4px 10px", fontSize: "11px", borderRadius: "6px", border: "1px solid #CBD5E1", cursor: "pointer" }}
            >
              Reset filter (show all)
            </button>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "10px" }}>
          <button
            type="button"
            onClick={() => setMinorFilter(minorFilter === "waiting" ? "all" : "waiting")}
            style={{
              padding: "12px",
              borderRadius: "10px",
              border: minorFilter === "waiting" ? "2px solid #FF5500" : "1px solid #E2E8F0",
              background: minorFilter === "waiting" ? "#FFF7ED" : "#F8FAFC",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#EA580C", textTransform: "uppercase" }}>Minor Waiting</div>
            <div style={{ fontSize: "22px", fontWeight: 800, color: "#0B0F19", marginTop: "2px" }}>{counts.minorWaiting}</div>
            <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px" }}>Pending approval</div>
          </button>

          <button
            type="button"
            onClick={() => setMinorFilter(minorFilter === "call" ? "all" : "call")}
            style={{
              padding: "12px",
              borderRadius: "10px",
              border: minorFilter === "call" ? "2px solid #16A34A" : "1px solid #E2E8F0",
              background: minorFilter === "call" ? "#F0FDF4" : "#F8FAFC",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#16A34A", textTransform: "uppercase" }}>Approved by Call</div>
            <div style={{ fontSize: "22px", fontWeight: 800, color: "#0B0F19", marginTop: "2px" }}>{counts.approvedCall}</div>
            <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px" }}>Parent call agreed</div>
          </button>

          <button
            type="button"
            onClick={() => setMinorFilter(minorFilter === "paper" ? "all" : "paper")}
            style={{
              padding: "12px",
              borderRadius: "10px",
              border: minorFilter === "paper" ? "2px solid #2563EB" : "1px solid #E2E8F0",
              background: minorFilter === "paper" ? "#EFF6FF" : "#F8FAFC",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#2563EB", textTransform: "uppercase" }}>Approved by Paper</div>
            <div style={{ fontSize: "22px", fontWeight: 800, color: "#0B0F19", marginTop: "2px" }}>{counts.approvedPaper}</div>
            <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px" }}>Signed form seen</div>
          </button>

          <button
            type="button"
            onClick={() => setMinorFilter(minorFilter === "refused" ? "all" : "refused")}
            style={{
              padding: "12px",
              borderRadius: "10px",
              border: minorFilter === "refused" ? "2px solid #DC2626" : "1px solid #E2E8F0",
              background: minorFilter === "refused" ? "#FEF2F2" : "#F8FAFC",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#DC2626", textTransform: "uppercase" }}>Refused / No Answer</div>
            <div style={{ fontSize: "22px", fontWeight: 800, color: "#0B0F19", marginTop: "2px" }}>{counts.refusedNoAnswer}</div>
            <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px" }}>Entry blocked</div>
          </button>

          <button
            type="button"
            onClick={() => setMinorFilter(minorFilter === "under13" ? "all" : "under13")}
            style={{
              padding: "12px",
              borderRadius: "10px",
              border: minorFilter === "under13" ? "2px solid #7C3AED" : "1px solid #E2E8F0",
              background: minorFilter === "under13" ? "#FAF5FF" : "#F8FAFC",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#7C3AED", textTransform: "uppercase" }}>Under-13 Flagged</div>
            <div style={{ fontSize: "22px", fontWeight: 800, color: "#0B0F19", marginTop: "2px" }}>{counts.under13Flagged}</div>
            <div style={{ fontSize: "11px", color: "#64748B", marginTop: "2px" }}>Retention purge flag</div>
          </button>
        </div>
      </section>

      {/* SEARCH AND QR SCAN CONTROL */}
      <section
        className="dashboard-panel"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "16px",
          padding: "20px",
          boxShadow: "2px 2px 0 #0B0F19",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div style={{ flex: "1 1 300px" }}>
            <label className="form-label" style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#334155", marginBottom: "6px" }}>
              Search participant by name, email, or squad
              <input
                type="text"
                className="form-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Type name, email, or squad ID..."
                style={{ width: "100%", padding: "10px 14px", border: "1px solid #CBD5E1", borderRadius: "8px", marginTop: "4px", minHeight: "42px" }}
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: "10px", alignItems: "flex-end" }}>
            <button
              type="button"
              onClick={cameraOpen ? stopCamera : startCamera}
              disabled={cameraLoading}
              className="btn-builder"
              style={{
                padding: "10px 18px",
                minHeight: "42px",
                fontSize: "13px",
                fontWeight: 700,
                cursor: cameraLoading ? "wait" : "pointer",
                borderRadius: "8px",
              }}
            >
              {cameraLoading ? "Opening camera…" : cameraOpen ? "Close QR scanner" : "Scan builder QR pass"}
            </button>
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setSelectedMinorId(null);
                  setActiveAdult(null);
                }}
                className="btn-builder-white"
                style={{ padding: "10px 14px", minHeight: "42px", fontSize: "13px", borderRadius: "8px", border: "1px solid #CBD5E1" }}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {cameraOpen && (
          <div style={{ width: "100%", maxWidth: "420px", marginTop: "16px", border: "1px solid #CBD5E1", borderRadius: "10px", padding: "10px", overflow: "hidden" }}>
            <div id="desk-qr-camera" />
          </div>
        )}
      </section>

      {/* SECTION 1: MINORS WAITING FOR PARENT APPROVAL */}
      <section
        className="dashboard-panel"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "4px 4px 0 #0B0F19",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "8px" }}>
          <div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", fontWeight: 800, color: "#9333EA", textTransform: "uppercase" }}>
              // MINOR PARTICIPANT VERIFICATION (13–17)
            </div>
            <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "22px", fontWeight: 700, margin: "4px 0 6px", color: "#0B0F19" }}>
              Minors waiting for approval
            </h2>
          </div>
          <span
            className="dashboard-status-pill"
            style={{ background: "#EDE9FE", color: "#6B21A8", border: "1px solid #C4B5FD", fontSize: "12px", fontWeight: 700, padding: "4px 10px", borderRadius: "6px" }}
          >
            {filteredMinors.length} {filteredMinors.length === 1 ? "participant" : "participants"}
          </span>
        </div>
        <p style={{ margin: "0 0 20px", color: "#64748B", fontSize: "13px", lineHeight: 1.55 }}>
          Participants aged 13–17 require verified parent permission before entrance. Onboarders can verify via phone call or paper backup.
        </p>

        {filteredMinors.length === 0 ? (
          <p style={{ color: "#64748B", fontSize: "13px" }}>
            {search ? `No minors matched "${search}".` : "No minor participants currently waiting for approval."}
          </p>
        ) : (
          <div style={{ display: "grid", gap: "20px" }}>
            {filteredMinors.map((minor) => {
              const currentMethod = activeMethods[minor.id] || "call";
              const form = callForms[minor.id] || defaultCallForm;
              const approval = minor.guardianApproval || {};
              const attempts = approval.attemptCount || 0;
              const isApproved = approval.outcome === "agreed" || Boolean(minor.guardianVerifiedInPersonAt);
              const isRefused = approval.outcome === "refused";
              const isBlockedAttempts = attempts >= 2 && !isApproved;
              const isSelected = selectedMinorId === minor.id || (!selectedMinorId && filteredMinors.length === 1);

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
                    border: isSelected ? "2px solid #FF5500" : "1px solid #CBD5E1",
                    borderRadius: "12px",
                    padding: "20px",
                    background: isSelected ? "#FFFFFF" : "#FAFAFA",
                    boxShadow: isSelected ? "4px 4px 0 #0B0F19" : "2px 2px 0 #CBD5E1",
                    transition: "all 0.15s ease",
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
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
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
                      <button
                        type="button"
                        onClick={() => setSelectedMinorId(isSelected ? null : minor.id)}
                        className="btn-builder-white"
                        style={{
                          padding: "4px 10px",
                          fontSize: "12px",
                          minHeight: "32px",
                          borderRadius: "6px",
                          border: "1px solid #CBD5E1",
                          cursor: "pointer",
                          background: isSelected ? "#0B0F19" : "#FFFFFF",
                          color: isSelected ? "#FFFFFF" : "#0B0F19",
                        }}
                      >
                        {isSelected ? "Collapse panel" : "Select for approval"}
                      </button>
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
                    <div role="status" style={{ marginBottom: "14px", padding: "10px 14px", background: "#DCFCE7", border: "1px solid #86EFAC", borderRadius: "8px", color: "#166534", fontSize: "13px", fontWeight: 600, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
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

                  {/* APPROVAL WORKFLOW PANEL (VISIBLE WHEN SELECTED) */}
                  {isSelected && (
                    <div style={{ marginTop: "12px" }}>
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
                            minHeight: "40px",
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
                            minHeight: "40px",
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
                                  style={{ flex: 1, padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px", minHeight: "40px" }}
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
                                      minHeight: "40px",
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
                                style={{ width: "100%", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px", minHeight: "40px" }}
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
                                style={{ width: "100%", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px", minHeight: "40px" }}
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
                              style={{ width: "100%", padding: "8px 12px", border: "1px solid #CBD5E1", borderRadius: "8px", minHeight: "40px" }}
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

                      {/* M2: PER-PARTICIPANT CALL HISTORY */}
                      <div style={{ marginTop: "20px", borderTop: "1px solid #E2E8F0", paddingTop: "16px" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                          <h4 style={{ margin: 0, fontSize: "13px", fontWeight: 700, color: "#0B0F19", fontFamily: "'Space Grotesk', sans-serif" }}>
                            Per-Participant Call & Verification History
                          </h4>
                          <span style={{ fontSize: "11px", color: "#64748B", fontFamily: "'JetBrains Mono', monospace" }}>
                            {minor.callHistory?.length || 0} event(s)
                          </span>
                        </div>

                        {(!minor.callHistory || minor.callHistory.length === 0) ? (
                          <p style={{ margin: 0, fontSize: "12px", color: "#64748B", fontStyle: "italic" }}>
                            No parent call or verification attempts recorded yet.
                          </p>
                        ) : (
                          <div style={{ display: "grid", gap: "8px" }}>
                            {minor.callHistory.map((call: any) => {
                              const isCallOutcomeAgreed = call.outcome === "agreed";
                              const isCallOutcomeRefused = call.outcome === "refused";
                              const isRevealed = Boolean(revealedPhones[call.id]);
                              const isRevealing = revealingCallId === call.id;

                              return (
                                <div
                                  key={call.id}
                                  style={{
                                    padding: "10px 14px",
                                    borderRadius: "8px",
                                    border: "1px solid #E2E8F0",
                                    background: "#F8FAFC",
                                    fontSize: "12px",
                                    display: "grid",
                                    gap: "4px",
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                      <span
                                        style={{
                                          padding: "2px 6px",
                                          borderRadius: "4px",
                                          fontWeight: 700,
                                          fontSize: "10px",
                                          fontFamily: "'JetBrains Mono', monospace",
                                          background: isCallOutcomeAgreed ? "#DCFCE7" : isCallOutcomeRefused ? "#FEE2E2" : "#FEF3C7",
                                          color: isCallOutcomeAgreed ? "#166534" : isCallOutcomeRefused ? "#991B1B" : "#92400E",
                                        }}
                                      >
                                        {isCallOutcomeAgreed ? "AGREED" : isCallOutcomeRefused ? "REFUSED" : "NO ANSWER"}
                                      </span>
                                      <span style={{ fontWeight: 600, color: "#334155" }}>
                                        {call.method === "call" ? "Phone call" : "Paper backup"} (Attempt #{call.attemptCount})
                                      </span>
                                    </div>
                                    <span style={{ color: "#64748B", fontSize: "11px", fontFamily: "'JetBrains Mono', monospace" }}>
                                      {new Date(call.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                                    </span>
                                  </div>

                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px", color: "#475569" }}>
                                    <div>
                                      <span>Onboarder: <strong>{call.onboarderName || "Staff"}</strong></span>
                                      {call.parentName && <span> · Parent: <strong>{call.parentName}</strong> ({call.relationship || "Guardian"})</span>}
                                    </div>

                                    {call.hasPhone && (
                                      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                                        <span style={{ fontSize: "11px", color: "#64748B" }}>Parent phone:</span>
                                        {isRevealed ? (
                                          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: "#0B0F19" }}>
                                            {revealedPhones[call.id]}
                                            <span style={{ marginLeft: "4px", fontSize: "10px", color: "#166534", background: "#DCFCE7", padding: "1px 4px", borderRadius: "3px" }}>
                                              (Revealed - audited)
                                            </span>
                                          </span>
                                        ) : (
                                          <>
                                            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, color: "#334155" }}>
                                              {call.maskedPhone || "98••••••21"}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => revealPhone(minor.id, call.id)}
                                              disabled={isRevealing}
                                              className="btn-builder-white"
                                              style={{
                                                padding: "2px 8px",
                                                fontSize: "11px",
                                                fontWeight: 600,
                                                minHeight: "24px",
                                                borderRadius: "4px",
                                                border: "1px solid #CBD5E1",
                                                cursor: isRevealing ? "wait" : "pointer",
                                                background: "#FFFFFF",
                                              }}
                                            >
                                              {isRevealing ? "Revealing…" : "Reveal"}
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {call.notes && (
                                    <div style={{ fontSize: "11px", color: "#64748B", fontStyle: "italic", marginTop: "2px" }}>
                                      Note: {call.notes}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: ADULT IN-PERSON MEMBER CONSENT */}
      <section
        className="dashboard-panel"
        style={{
          background: "#FFFFFF",
          border: "1px solid #CBD5E1",
          borderRadius: "16px",
          padding: "24px",
          boxShadow: "4px 4px 0 #0B0F19",
        }}
      >
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: "11px", fontWeight: 800, color: "#FF5500", textTransform: "uppercase" }}>
          // ADULT MEMBER VERIFICATION
        </div>
        <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "20px", fontWeight: 700, margin: "6px 0 8px", color: "#0B0F19" }}>
          In-person adult member consent
        </h2>
        <p style={{ margin: "0 0 16px", color: "#64748B", fontSize: "13px", lineHeight: 1.55 }}>
          Verify adult participants in person. Hand the screen to the builder so they can review the notice and record their choices personally.
        </p>

        {adultPending.length === 0 ? (
          <p style={{ color: "#64748B", fontSize: "13px" }}>No pending adult members to confirm.</p>
        ) : (
          <div style={{ display: "grid", gap: "10px" }}>
            {adultPending.slice(0, 20).map((m) => (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 14px",
                  background: activeAdult?.id === m.id ? "#F8FAFC" : "#FFFFFF",
                  border: activeAdult?.id === m.id ? "1.5px solid #0B0F19" : "1px solid #E2E8F0",
                  borderRadius: "8px",
                  flexWrap: "wrap",
                  gap: "8px",
                }}
              >
                <div>
                  <strong style={{ color: "#0B0F19", fontSize: "14px" }}>{m.name}</strong>
                  <span style={{ color: "#64748B", fontSize: "13px", marginLeft: "8px" }}>
                    · {m.college || "Independent"} · {m.teamName || "Squad"}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-builder-white"
                  style={{ padding: "6px 14px", fontSize: "12px", minHeight: "36px", border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer" }}
                  onClick={() => {
                    setActiveAdult(activeAdult?.id === m.id ? null : m);
                    setAdultChoices({});
                    setMessage("");
                  }}
                >
                  {activeAdult?.id === m.id ? "Close" : "Record in-person consent"}
                </button>
              </div>
            ))}
          </div>
        )}

        {activeAdult && (
          <div role="region" aria-label="Member chooses consent" style={{ marginTop: "18px", padding: "18px", background: "#F8FAFC", border: "1.5px solid #0B0F19", borderRadius: "10px", boxShadow: "2px 2px 0 #0B0F19" }}>
            <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "17px", fontWeight: 700, margin: "0 0 12px" }}>
              {activeAdult.name}: your privacy choices
            </h3>
            <ConsentFields value={adultChoices} onChange={setAdultChoices} />
            <div style={{ marginTop: "16px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn-builder-orange"
                disabled={busy || !adultChoices.event_processing || !adultChoices.age_18_declaration}
                onClick={recordAdultConsent}
                style={{ padding: "10px 20px", minHeight: "40px", fontSize: "13px", fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", borderRadius: "8px" }}
              >
                Record these choices
              </button>
              <button
                type="button"
                className="btn-builder-white"
                onClick={() => setActiveAdult(null)}
                style={{ padding: "10px 16px", minHeight: "40px", fontSize: "13px", fontWeight: 600, border: "1px solid #CBD5E1", borderRadius: "8px", cursor: "pointer", background: "#FFFFFF" }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
