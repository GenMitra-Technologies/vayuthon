import DashboardLoader from '../../DashboardLoader';
import { resolveApiBase } from '../../../../utils/api-base';
import React, { useEffect, useState } from "react";

export default function AdminCollegeRequests({
  token,
  apiBase,
  onPendingCountChange,
}: {
  token?: string | null;
  apiBase?: string;
  onPendingCountChange?: (count: number) => void;
}) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const api = resolveApiBase();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `${api}/api/admin/college-contact-requests`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to load requests");
      const list = Array.isArray(data.requests) ? data.requests : [];
      setRows(list);
      const pending = list.filter((r: any) => r.status === "pending").length;
      onPendingCountChange?.(pending);
    } catch (e: any) {
      setError(e.message || "Failed to load college contact change requests");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (token) void load();
  }, [token, api]);

  async function review(id: string, status: string) {
    setReviewingId(id);
    setError("");
    try {
      const response = await fetch(
        `${api}/api/admin/college-contact-requests/${id}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error || "Review failed. Please try again.");
      } else {
        await load();
      }
    } catch (e: any) {
      setError(e.message || "Network error. Please try again.");
    } finally {
      setReviewingId(null);
    }
  }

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
              {pendingCount} {pendingCount === 1 ? "Pending Request" : "Pending Requests"}
            </span>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="btn-builder-white"
              style={{
                padding: "5px 10px",
                fontSize: "11.5px",
                cursor: loading ? "not-allowed" : "pointer",
              }}
              title="Refresh requests"
            >
              {loading ? "Refreshing..." : "🔄 Refresh"}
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

        {error && (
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
            {error}
          </div>
        )}

        {loading && rows.length === 0 ? <DashboardLoader>Loading contact change requests…</DashboardLoader> : filteredRows.length === 0 ? (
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
                        disabled={isReviewing}
                        onClick={() => void review(r.id, "rejected")}
                        className="btn-builder-white"
                        style={{
                          fontSize: "12px",
                          padding: "7px 16px",
                          color: "#DC2626",
                          borderColor: "#FECACA",
                          cursor: isReviewing ? "not-allowed" : "pointer",
                          fontWeight: 700,
                        }}
                      >
                        {isReviewing ? "Processing..." : "✕ Reject"}
                      </button>
                      <button
                        type="button"
                        disabled={isReviewing}
                        onClick={() => void review(r.id, "approved")}
                        className="btn-builder-orange"
                        style={{
                          fontSize: "12px",
                          padding: "7px 18px",
                          cursor: isReviewing ? "not-allowed" : "pointer",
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
