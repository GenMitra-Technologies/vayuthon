import DashboardLoader from '../../DashboardLoader';
import { resolveApiBase } from '../../../../utils/api-base';
import { useEffect, useRef, useState } from "react";

type ReviewStatus = "approved" | "rejected";
type ContactRequest = {
  id: string;
  status: "pending" | ReviewStatus;
  created_at?: string | null;
  proposed_fields?: (Partial<Record<
    "collegeName" | "coordinatorName" | "coordinatorEmail" | "coordinatorPhone" |
    "principalName" | "principalDesignation" | "city" | "state" | "collegeId", string | null
  >> & { logoConsent?: boolean | null }) | null;
};

const textFields = [
  "collegeName", "coordinatorName", "coordinatorEmail", "coordinatorPhone",
  "principalName", "principalDesignation", "city", "state", "collegeId",
];

function isRequest(value: unknown): value is ContactRequest {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (typeof row.id !== "string" || !row.id ||
    (row.status !== "pending" && row.status !== "approved" && row.status !== "rejected") ||
    (row.created_at != null && typeof row.created_at !== "string")) return false;
  const fields = row.proposed_fields;
  if (fields == null) return true;
  if (typeof fields !== "object" || Array.isArray(fields)) return false;
  const props = fields as Record<string, unknown>;
  return textFields.every(key => props[key] == null || typeof props[key] === "string") &&
    (props.logoConsent == null || typeof props.logoConsent === "boolean");
}

export default function AdminCollegeRequests({
  token,
  apiBase,
  onPendingCountChange,
  onReviewPendingChange,
}: {
  token?: string | null;
  apiBase?: string;
  onPendingCountChange?: (count: number) => void;
  onReviewPendingChange?: (pending: boolean) => void;
}) {
  const [rows, setRows] = useState<ContactRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [readError, setReadError] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [notice, setNotice] = useState("");
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const api = apiBase || resolveApiBase();
  const onPending = useRef(onPendingCountChange);
  onPending.current = onPendingCountChange;
  const publishCount = (list: ContactRequest[]) =>
    onPending.current?.(list.filter(r => r.status === "pending").length);

  async function load(afterReview = false) {
    if (!token || operation.current) return;
    const current = new AbortController();
    operation.current = current;
    const timeout = setTimeout(() => current.abort(), 12000);
    setLoading(true);
    setReadError("");
    if (!afterReview) setReviewError("");
    try {
      const response = await fetch(
        `${api}/api/admin/college-contact-requests`,
        { headers: { Authorization: `Bearer ${token}` }, signal: current.signal },
      );
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.requests) ||
        !data.requests.every(isRequest) || new Set(data.requests.map((r: ContactRequest) => r.id)).size !== data.requests.length) {
        throw new Error("Invalid request list");
      }
      if (operation.current !== current) return;
      setRows(data.requests);
      setHasSnapshot(true);
      publishCount(data.requests);
    } catch {
      if (operation.current === current) {
        setReadError("Couldn’t refresh contact change requests. Retry before reviewing another request.");
      }
    } finally {
      clearTimeout(timeout);
      if (operation.current === current) {
        operation.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    setRows([]);
    setHasSnapshot(false);
    setNotice("");
    setReadError("");
    setReviewError("");
    setReviewingId(null);
    setLoading(Boolean(token));
    if (token) void load();
    return () => {
      operation.current?.abort();
      operation.current = null;
    };
  }, [token, api]);

  async function review(id: string, status: ReviewStatus) {
    if (!token || operation.current || loading || readError || !hasSnapshot ||
      !rows.some(row => row.id === id && row.status === "pending")) return;
    const current = new AbortController();
    operation.current = current;
    const timeout = setTimeout(() => current.abort(), 12000);
    setReviewingId(id);
    onReviewPendingChange?.(true);
    setReviewError("");
    setNotice("");
    try {
      const response = await fetch(
        `${api}/api/admin/college-contact-requests/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
          signal: current.signal,
        },
      );
      const data = await response.json();
      if (!response.ok || data?.success !== true ||
        !isRequest(data.request) || data.request.id !== id || data.request.status !== status) {
        throw new Error("Unconfirmed review");
      }
      if (operation.current !== current) return;
      const updated = rows.map(row => row.id === id ? data.request : row);
      setRows(updated);
      publishCount(updated);
      setNotice(status === "approved" ? "Contact update approved." : "Contact update rejected.");
    } catch {
      if (operation.current === current) {
        setReviewError("Couldn’t confirm the review. Check the updated status before trying again.");
      }
    } finally {
      clearTimeout(timeout);
      if (operation.current === current) {
        operation.current = null;
        setReviewingId(null);
        onReviewPendingChange?.(false);
        void load(true);
      }
    }
  }

  const reviewDisabled = loading || Boolean(reviewingId || readError) || !hasSnapshot;

  const pendingCount = rows.filter((r) => r.status === "pending").length;

  const filteredRows = rows.filter((r) => {
    const matchesFilter = filter === "all" || r.status === filter;
    const q = search.toLowerCase().trim();
    if (!q) return matchesFilter;
    const fields = r.proposed_fields || {};
    const textToMatch = [
      fields.collegeName,
      fields.coordinatorName,
      fields.coordinatorEmail,
      fields.coordinatorPhone,
      fields.principalName,
      fields.principalDesignation,
      fields.city,
      fields.state,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return matchesFilter && textToMatch.includes(q);
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedRows = filteredRows.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  return (
    <div>
      <section
        style={{
          background: "#FFFFFF",
          border: "2px solid #0B0F19",
          borderRadius: "12px",
          padding: "24px",
          boxShadow: "4px 4px 0 #0B0F19",
        }}
        aria-label="College Contact Change Requests"
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "18px",
            flexWrap: "wrap",
            gap: "12px",
            borderBottom: "1px solid #E2E8F0",
            paddingBottom: "14px",
          }}
        >
          <div>
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "11px",
                fontWeight: 800,
                color: "#FF5500",
                textTransform: "uppercase",
              }}
            >
              // VERIFICATION QUEUE
            </span>
            <h3
              style={{
                fontSize: "18px",
                fontWeight: 800,
                color: "#0B0F19",
                margin: "4px 0 2px",
              }}
            >
              College Contact & SPOC Change Requests
            </h3>
            <p style={{ margin: 0, fontSize: "12.5px", color: "#64748B" }}>
              Review institutional coordinator, principal, and campus contact updates submitted by institutions.
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span
              style={{
                fontSize: "11.5px",
                fontWeight: 800,
                padding: "4px 10px",
                borderRadius: "6px",
                background: pendingCount > 0 ? "#FEF3C7" : "#ECFDF5",
                color: pendingCount > 0 ? "#92400E" : "#065F46",
                border: "1px solid #CBD5E1",
              }}
            >
              {!hasSnapshot ? "Pending count unavailable" : readError ? `Last known: ${pendingCount} pending` : `${pendingCount} ${pendingCount === 1 ? "Pending Request" : "Pending Requests"}`}
            </span>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || Boolean(reviewingId) || !token}
              className="btn-builder-white"
              style={{
                padding: "5px 10px",
                fontSize: "11.5px",
                cursor: loading || reviewingId ? "not-allowed" : "pointer",
              }}
              title="Refresh requests"
            >
              {loading ? "Refreshing..." : readError ? "Retry requests" : "🔄 Refresh"}
            </button>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "16px",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", gap: "8px" }}>
            {(["all", "pending", "approved", "rejected"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setFilter(f);
                  setPage(1);
                }}
                style={{
                  padding: "6px 12px",
                  fontSize: "12px",
                  fontWeight: 700,
                  borderRadius: "6px",
                  border: "1px solid #CBD5E1",
                  background: filter === f ? "#0B0F19" : "#FFFFFF",
                  color: filter === f ? "#FFFFFF" : "#0B0F19",
                  cursor: "pointer",
                  textTransform: "capitalize",
                }}
              >
                {f}
              </button>
            ))}
          </div>

          <div style={{ minWidth: "240px" }}>
            <input
              type="text"
              placeholder="Search by college, coordinator, principal..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="form-input"
              style={{ width: "100%", padding: "6px 10px", fontSize: "13px" }}
            />
          </div>
        </div>

        {notice && <p role="status">{notice}</p>}
        {(readError || reviewError) && (
          <div
            style={{
              background: "#FEE2E2",
              border: "1px solid #FCA5A5",
              color: "#DC2626",
              padding: "10px 14px",
              borderRadius: "8px",
              fontSize: "12.5px",
              marginBottom: "16px",
            }}
            role="alert"
          >
            {reviewError && <div>{reviewError}</div>}
            {readError && <div>{readError}</div>}
          </div>
        )}

        {loading && rows.length === 0 ? <DashboardLoader>Loading contact change requests…</DashboardLoader> : !hasSnapshot || (filteredRows.length === 0 && readError) ? null : filteredRows.length === 0 ? (
          <div
            style={{
              padding: "36px 16px",
              textAlign: "center",
              color: "#64748B",
              background: "#F8FAFC",
              borderRadius: "8px",
              border: "1px dashed #CBD5E1",
            }}
          >
            <span style={{ fontSize: "28px", display: "block", marginBottom: "6px" }}>
              ✓
            </span>
            <strong style={{ color: "#0B0F19", fontSize: "14px" }}>
              {filter === "all"
                ? "No contact change requests found."
                : `No ${filter} contact change requests found.`}
            </strong>
            <p style={{ margin: "4px 0 0", fontSize: "12.5px" }}>
              {search
                ? "Try adjusting your search criteria."
                : "All institutional leadership and coordinator updates have been reviewed."}
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {paginatedRows.map((r) => {
              const fields = r.proposed_fields || {};
              const isPending = r.status === "pending";
              const isReviewing = reviewingId === r.id;

              return (
                <article
                  key={r.id}
                  style={{
                    border: isPending ? "2px solid #0B0F19" : "1.5px solid #CBD5E1",
                    borderRadius: "10px",
                    padding: "20px",
                    background: isPending ? "#FFFFFF" : "#F8FAFC",
                    boxShadow: isPending ? "3px 3px 0 #0B0F19" : "none",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: "12px",
                      marginBottom: "16px",
                    }}
                  >
                    <div>
                      <h4
                        style={{
                          fontSize: "16px",
                          fontWeight: 800,
                          color: "#0B0F19",
                          margin: "0 0 4px",
                        }}
                      >
                        {fields.collegeName || "Unknown College"}
                      </h4>
                      <div
                        style={{
                          fontSize: "12.5px",
                          color: "#64748B",
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span>
                          📍 {[fields.city, fields.state].filter(Boolean).join(", ") || "Location not provided"}
                        </span>
                        {r.created_at && (
                          <span>
                            · Submitted{" "}
                            {new Date(r.created_at).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 800,
                          padding: "3px 9px",
                          borderRadius: "4px",
                          textTransform: "uppercase",
                          background:
                            r.status === "approved"
                              ? "#ECFDF5"
                              : r.status === "rejected"
                              ? "#FEE2E2"
                              : "#FEF3C7",
                          color:
                            r.status === "approved"
                              ? "#047857"
                              : r.status === "rejected"
                              ? "#B91C1C"
                              : "#B45309",
                          border: "1px solid rgba(0,0,0,0.08)",
                        }}
                      >
                        {r.status || "PENDING"}
                      </span>
                    </div>
                  </div>

                  {/* Clean 3-Column Structured Information */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "14px",
                      background: "#F1F5F9",
                      padding: "14px 16px",
                      borderRadius: "8px",
                      fontSize: "12.5px",
                      marginBottom: isPending ? "16px" : "0",
                    }}
                  >
                    <div>
                      <span
                        style={{
                          color: "#64748B",
                          display: "block",
                          fontSize: "10.5px",
                          textTransform: "uppercase",
                          fontWeight: 800,
                          marginBottom: "3px",
                        }}
                      >
                        SPOC / Faculty Coordinator
                      </span>
                      <strong style={{ color: "#0B0F19", display: "block" }}>
                        {fields.coordinatorName || "—"}
                      </strong>
                      <div style={{ color: "#475569", marginTop: "2px" }}>
                        ✉️ {fields.coordinatorEmail || "—"}
                      </div>
                      <div style={{ color: "#475569" }}>
                        📞 {fields.coordinatorPhone || "—"}
                      </div>
                    </div>

                    <div>
                      <span
                        style={{
                          color: "#64748B",
                          display: "block",
                          fontSize: "10.5px",
                          textTransform: "uppercase",
                          fontWeight: 800,
                          marginBottom: "3px",
                        }}
                      >
                        Institutional Leadership
                      </span>
                      <strong style={{ color: "#0B0F19", display: "block" }}>
                        {fields.principalName || "—"}
                      </strong>
                      <div style={{ color: "#475569", marginTop: "2px" }}>
                        🎓 {fields.principalDesignation || "Principal"}
                      </div>
                    </div>

                    <div>
                      <span
                        style={{
                          color: "#64748B",
                          display: "block",
                          fontSize: "10.5px",
                          textTransform: "uppercase",
                          fontWeight: 800,
                          marginBottom: "3px",
                        }}
                      >
                        Permissions & Consent
                      </span>
                      <div style={{ marginTop: "4px" }}>
                        <span
                          style={{
                            fontSize: "11.5px",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "4px",
                            background: fields.logoConsent ? "#DCFCE7" : "#F1F5F9",
                            color: fields.logoConsent ? "#15803D" : "#64748B",
                            border: fields.logoConsent ? "1px solid #BBF7D0" : "1px solid #CBD5E1",
                            display: "inline-block",
                          }}
                        >
                          {fields.logoConsent
                            ? "✓ Official Logo Consent Granted"
                            : "✗ No Logo Consent"}
                        </span>
                      </div>
                      {fields.collegeId && (
                        <div
                          style={{
                            fontSize: "11px",
                            color: "#94A3B8",
                            fontFamily: "monospace",
                            marginTop: "6px",
                          }}
                        >
                          ID: {fields.collegeId.slice(0, 8)}...
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Actions for Pending Requests */}
                  {isPending && (
                    <div
                      style={{
                        display: "flex",
                        gap: "10px",
                        justifyContent: "flex-end",
                        alignItems: "center",
                      }}
                    >
                      <button
                        type="button"
                        disabled={reviewDisabled}
                        onClick={() => void review(r.id, "rejected")}
                        className="btn-builder-white"
                        style={{
                          fontSize: "12px",
                          padding: "7px 16px",
                          color: "#DC2626",
                          borderColor: "#FECACA",
                          cursor: reviewDisabled ? "not-allowed" : "pointer",
                          fontWeight: 700,
                        }}
                      >
                        {isReviewing ? "Processing..." : "✕ Reject"}
                      </button>
                      <button
                        type="button"
                        disabled={reviewDisabled}
                        onClick={() => void review(r.id, "approved")}
                        className="btn-builder-orange"
                        style={{
                          fontSize: "12px",
                          padding: "7px 18px",
                          cursor: reviewDisabled ? "not-allowed" : "pointer",
                          fontWeight: 800,
                        }}
                      >
                        {isReviewing ? "Processing..." : "✓ Approve Contact Update"}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* 10-per-page Pagination */}
        {filteredRows.length > 0 && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: "16px",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <div style={{ fontSize: "12.5px", color: "#64748B", fontWeight: 600 }}>
              Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredRows.length)} of {filteredRows.length} requests
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                className="btn-builder-white"
                style={{
                  padding: "6px 12px",
                  fontSize: "12px",
                  cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                  opacity: currentPage <= 1 ? 0.5 : 1,
                  fontWeight: 700,
                }}
              >
                ← Previous
              </button>
              <span style={{ fontSize: "12px", fontWeight: 700, padding: "0 6px", color: "#0B0F19" }}>
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                className="btn-builder-white"
                style={{
                  padding: "6px 12px",
                  fontSize: "12px",
                  cursor: currentPage >= totalPages ? "not-allowed" : "pointer",
                  opacity: currentPage >= totalPages ? 0.5 : 1,
                  fontWeight: 700,
                }}
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
