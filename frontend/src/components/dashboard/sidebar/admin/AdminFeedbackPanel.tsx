import DashboardLoader from '../../DashboardLoader';
import { useEffect, useRef, useState } from "react";
import { feedbackCsvCell } from "../../../../utils/feedback-csv";
import "../../../../styles/event-feedback.css";

type Entry = {
  id: string;
  edition_slug: string;
  category: string;
  rating: number;
  category_ratings?: Record<string, number>;
  message: string;
  name: string | null;
  email: string | null;
  status: string;
  internal_notes: string;
  created_at: string;
};
type Inbox = {
  entries: Entry[];
  total: number;
  page: number;
  pageSize: number;
  enabled: boolean;
  stats: {
    total: number;
    average: number | null;
    ratings: Record<string, number>;
    totalRatings?: number;
    categoryAverages?: Record<string, { count: number; average: number | null }>;
  };
};
function verifiedInbox(value: any, expectedPage: number): Inbox {
  if (!value || value.success !== true || value.page !== expectedPage ||
    !Number.isSafeInteger(value.total) || value.total < 0 ||
    !Number.isSafeInteger(value.pageSize) || value.pageSize <= 0 ||
    !Array.isArray(value.entries) || value.entries.length > value.pageSize ||
    !value.entries.every((entry: unknown) => entry && typeof entry === "object" &&
      typeof (entry as Entry).id === "string" && Boolean((entry as Entry).id)) ||
    typeof value.enabled !== "boolean" || !value.stats || typeof value.stats !== "object") {
    throw new Error("Feedback page could not be verified. Retry the request.");
  }
  return value as Inbox;
}

const categories = {
  event_experience: "Overall event experience",
  registration: "Registration & check-in",
  venue_facilities: "Venue & facilities",
  food_refreshments: "Food & refreshments",
  website_issue: "Website issue (legacy)",
  suggestion: "Suggestion rating (legacy)",
  other: "Other rating (legacy)",
  all_categories: "Ratings across all categories",
};
const currentRatingCategories = ["event_experience", "registration", "venue_facilities", "food_refreshments"] as const;

type Draft = { status: string; notes: string };
const statusLabels: Record<string, string> = {
  new: "New",
  reviewing: "Reviewing",
  resolved: "Resolved",
};

function Review({
  entry,
  draft,
  change,
  save,
}: {
  entry: Entry;
  draft?: Draft;
  change: (draft: Draft) => void;
  save: (id: string, status: string, notes: string) => Promise<void>;
}) {
  const status = draft?.status ?? entry.status;
  const notes = draft?.notes ?? entry.internal_notes;
  const dirty = status !== entry.status || notes !== entry.internal_notes;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <article className="feedback-entry">
      <div className="feedback-entry-heading">
        <div className="feedback-tags">
          <span className="feedback-category">
            {categories[entry.category as keyof typeof categories]}
          </span>
          <span className={`feedback-status feedback-status-${entry.status}`}>
            {statusLabels[entry.status]}
          </span>
        </div>
        <span
          className="feedback-score"
          aria-label={`Rating: ${entry.rating} out of 5`}
        >
          ★ {entry.rating}
          <small>/5</small>
        </span>
      </div>
      {entry.category_ratings && (
        <div className="feedback-entry-category-ratings" aria-label="Ratings by category">
          {Object.entries(categories)
            .filter(([key]) => key !== "all_categories" && entry.category_ratings?.[key] != null)
            .map(([key, label]) => {
              const score = entry.category_ratings?.[key];
              if (score == null) return null;
              return (
                <div className="feedback-entry-category-rating" key={key}>
                  <span>{label}</span>
                  <strong aria-label={`${score} out of 5 stars`}>
                    {"★".repeat(score)}{"☆".repeat(5 - score)}
                    <small> {score}/5</small>
                  </strong>
                </div>
              );
            })}
        </div>
      )}
      <p className="feedback-message">{entry.message}</p>
      <div className="feedback-meta">
        <span>
          {entry.name || (entry.email ? "Contact provided" : "Anonymous")}
          {entry.email && (
            <>
              {" "}
              · <a href={`mailto:${entry.email}`}>{entry.email}</a>
            </>
          )}
        </span>
        <time dateTime={entry.created_at}>
          {new Date(entry.created_at).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          IST
        </time>
      </div>
      <details className="feedback-review" open={dirty || undefined}>
        <summary>
          Review response
          {dirty
            ? " · Unsaved changes"
            : entry.internal_notes
              ? " · Notes added"
              : ""}
        </summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !dirty) return;
            setBusy(true);
            setError("");
            try {
              await save(entry.id, status, notes);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "Could not save review. Your edits are preserved.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="feedback-review-grid">
            <label className="feedback-field">
              Review status
              <select
                disabled={busy}
                value={status}
                onChange={(e) => change({ status: e.target.value, notes })}
              >
                {Object.entries(statusLabels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="feedback-field">
              Internal notes
              <textarea
                disabled={busy}
                rows={3}
                maxLength={3000}
                value={notes}
                placeholder="Record the follow-up or resolution for your team…"
                onChange={(e) => change({ status, notes: e.target.value })}
              />
            </label>
          </div>
          <div className="feedback-review-footer">
            <span className="feedback-muted">
              Private to administrators · {notes.length}/3000
            </span>
            <button className="btn-builder-orange" disabled={busy || !dirty}>
              {busy ? "Saving…" : "Save review"}
            </button>
          </div>
          {error && (
            <p role="alert" className="feedback-error">
              {error}
            </p>
          )}
        </form>
      </details>
    </article>
  );
}

export default function AdminFeedbackPanel({
  apiBase,
  token,
}: {
  apiBase: string;
  token: string;
}) {
  const [data, setData] = useState<Inbox | null>(null);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [rating, setRating] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exporting, setExporting] = useState(false);
  const activeExport = useRef<AbortController | null>(null);
  const [changingSetting, setChangingSetting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const busy = exporting || changingSetting;
  const hasFilters = Boolean(category || status || rating);
  function clearFilters() {
    setCategory("");
    setStatus("");
    setRating("");
    setPage(1);
  }
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const params = (requestedPage: number) =>
    new URLSearchParams({
      page: String(requestedPage),
      ...(category ? { category } : {}),
      ...(status ? { status } : {}),
      ...(rating ? { rating } : {}),
    });
  async function request(path: string, init?: RequestInit) {
    const response = await fetch(`${apiBase}/api/admin/feedback${path}`, {
      ...init,
      headers,
    });
    const result = await response.json();
    if (!response.ok || result?.success !== true)
      throw new Error(result?.error || "Feedback request failed.");
    return result;
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request(`?${params(page)}`, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) {
          const result = verifiedInbox(value, page);
          setData(result);
          if (page > 1 && !result.entries.length)
            setPage(Math.max(1, Math.ceil(result.total / result.pageSize)));
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [apiBase, token, category, status, rating, page, revision]);

  useEffect(() => {
    setExporting(false);
    return () => {
      activeExport.current?.abort();
      activeExport.current = null;
    };
  }, [apiBase, token]);

  async function exportCsv() {
    if (!token || activeExport.current) return;
    const controller = new AbortController();
    activeExport.current = controller;
    const timeout = setTimeout(() => controller.abort(), 120000);
    setExporting(true);
    setActionError("");
    setNotice("");
    try {
      const rows: Entry[] = [];
      const seen = new Set<string>();
      const before = new Date().toISOString();
      let total: number | undefined;
      let pageSize: number | undefined;
      for (let exportPage = 1; ; exportPage++) {
        const value = await request(
          `?${params(exportPage)}&before=${encodeURIComponent(before)}`,
          { signal: controller.signal },
        );
        if (activeExport.current !== controller) return;
        const batch = verifiedInbox(value, exportPage);
        total ??= batch.total;
        pageSize ??= batch.pageSize;
        const expectedRows = Math.min(pageSize, Math.max(0, total - (exportPage - 1) * pageSize));
        if (batch.total !== total || batch.pageSize !== pageSize || batch.entries.length !== expectedRows ||
          batch.entries.some(row => seen.has(row.id)) || new Set(batch.entries.map(row => row.id)).size !== batch.entries.length) {
          throw new Error("Feedback changed while preparing the export. Retry the export to get a complete file.");
        }
        for (const row of batch.entries) {
          seen.add(row.id);
          rows.push(row);
        }
        if (exportPage * pageSize >= total) break;
      }
      const columns: (keyof Entry)[] = [
        "id",
        "edition_slug",
        "category",
        "rating",
        "category_ratings",
        "message",
        "name",
        "email",
        "status",
        "internal_notes",
        "created_at",
      ];
      const csv = [
        columns.join(","),
        ...rows.map((row) =>
          columns
            .map((key) =>
              feedbackCsvCell(
                key === "category_ratings"
                  ? JSON.stringify(row[key] || {})
                  : row[key],
              ),
            )
            .join(","),
        ),
      ].join("\r\n");
      const url = URL.createObjectURL(
        new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "vayuthon-event-feedback.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(`Exported ${rows.length} matching responses.`);
    } catch (err) {
      if (activeExport.current === controller) setActionError(
        err instanceof Error && !controller.signal.aborted
          ? err.message
          : "Export failed. Please retry the export.",
      );
    } finally {
      clearTimeout(timeout);
      if (activeExport.current === controller) {
        activeExport.current = null;
        setExporting(false);
      }
    }
  }
  return (
    <section className="feedback-inbox" aria-label="Event feedback inbox">
      <div className="feedback-settings">
        <div>
          <div className="feedback-eyebrow">FEEDBACK COLLECTION</div>
          <h3>Listen to your attendees</h3>
          <p className="feedback-muted">
            Review event ratings and attendee suggestions in one private inbox.
          </p>
        </div>
        <div className="feedback-settings-actions">
          <span
            className={`feedback-status ${data?.enabled ? "feedback-status-resolved" : "feedback-status-new"}`}
          >
            <span aria-hidden="true">● </span>
            {data
              ? data.enabled
                ? "Collection open"
                : "Collection closed"
              : "Checking availability…"}
          </span>
          <button
            className="btn-builder-orange"
            disabled={busy || loading || !data}
            onClick={async () => {
              if (!data) return;
              const enabled = !data.enabled;
              setChangingSetting(true);
              setActionError("");
              setNotice("");
              try {
                await request("/config", {
                  method: "PATCH",
                  body: JSON.stringify({ enabled }),
                });
                setData((current) =>
                  current ? { ...current, enabled } : current,
                );
                setNotice(
                  enabled
                    ? "Feedback collection opened. Attendees can now send responses."
                    : "Feedback collection closed. Existing responses remain available for review.",
                );
              } catch (err) {
                setActionError(
                  err instanceof Error
                    ? err.message
                    : "Could not update collection. Please retry.",
                );
              } finally {
                setChangingSetting(false);
              }
            }}
          >
            {changingSetting
              ? "Updating…"
              : data?.enabled
                ? "Close collection"
                : "Open collection"}
          </button>
          <a
            className="btn-builder-white"
            href="/dashboard/#eventFeedback"
            target="_blank"
            rel="noreferrer"
          >
            View form ↗
          </a>
        </div>
        <details className="feedback-guide">
          <summary>Feedback settings guide</summary>
          <ol>
            <li>
              <strong>Open collection</strong> when you are ready to accept
              event and website feedback. Collection starts closed.
            </li>
            <li>
              <strong>Share the form</strong> using{" "}
              <a href="/dashboard/#eventFeedback" target="_blank" rel="noreferrer">
                the dashboard feedback form
              </a>
              . Attendees can also find it in the footer and their dashboard.
            </li>
            <li>
              <strong>Review responses</strong> below. Mark an item Reviewing
              while following up, then Resolved once addressed. Notes are
              private; saving a review does not send a reply.
            </li>
            <li>
              <strong>Close collection</strong> to stop new submissions. You can
              still review and export existing responses, and reopen collection
              later.
            </li>
          </ol>
          <p>
            Attendees may submit anonymously or choose to share contact details.
            These settings control event and website feedback only. Project
            feedback and judge feedback have separate controls.
          </p>
        </details>
      </div>
      {notice && (
        <div className="feedback-notice" role="status">
          {notice}
        </div>
      )}
      {actionError && (
        <div className="feedback-error" role="alert">
          {actionError}
        </div>
      )}
      {data && (
        <div className="feedback-metrics" aria-label="Current edition summary">
          <div className="feedback-metric">
            <span>Total responses</span>
            <strong>{data.stats.total}</strong>
            <small>Current edition · all categories</small>
          </div>
          <div className="feedback-metric">
            <span>Average rating</span>
            <strong>
              {data.stats.average === null
                ? "—"
                : Number(data.stats.average).toFixed(1)}
              <small> / 5</small>
            </strong>
            <small>
              {data.stats.total
                ? "Across all category ratings"
                : "Waiting for your first response"}
            </small>
          </div>
          <div className="feedback-distribution">
            <span>Category rating distribution</span>
            {[5, 4, 3, 2, 1].map((n) => (
              <div className="feedback-rating-row" key={n}>
                <span>{n} ★</span>
                <meter
                  min={0}
                  max={Math.max(data.stats.totalRatings || data.stats.total, 1)}
                  value={data.stats.ratings[n] || 0}
                  aria-label={`${n} star responses`}
                />
                <span>{data.stats.ratings[n] || 0}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {data?.stats.categoryAverages && (
        <div className="feedback-category-summary" aria-label="Average rating per category">
          {currentRatingCategories.map((key) => {
              const label = categories[key];
              const summary = data.stats.categoryAverages?.[key];
              return (
                <div className="feedback-category-summary-card" key={key}>
                  <span>{label}</span>
                  <strong>
                    {summary?.average == null ? "—" : Number(summary.average).toFixed(1)}
                    <small> / 5</small>
                  </strong>
                  <small>{summary?.count || 0} ratings</small>
                </div>
              );
            })}
        </div>
      )}
      <div className="feedback-inbox-title">
        <div>
          <h3>Responses</h3>
          <p className="feedback-muted">
            Newest first. Filters apply to this list and your CSV export.
          </p>
        </div>
        <div className="feedback-toolbar-actions">
          <button
            className="btn-builder-white"
            disabled={busy || loading}
            onClick={() => setRevision((v) => v + 1)}
          >
            {loading && data ? "Refreshing…" : "Refresh"}
          </button>
          <button
            className="btn-builder-white"
            disabled={busy || loading || !data?.total}
            onClick={() => void exportCsv()}
          >
            {exporting ? "Exporting…" : "Export matching CSV"}
          </button>
        </div>
      </div>
      <div className="feedback-filters">
        <label className="feedback-field">
          Category
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {Object.entries(categories).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="feedback-field">
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {Object.entries(statusLabels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="feedback-field">
          Average rating
          <select
            value={rating}
            onChange={(e) => {
              setRating(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All ratings</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n}/5
              </option>
            ))}
          </select>
        </label>
        <button
          className="feedback-text-button"
          disabled={!hasFilters}
          onClick={clearFilters}
        >
          Clear filters
        </button>
      </div>
      {error && (
        <div role="alert" className="feedback-error">
          {error}{" "}
          <button
            className="feedback-text-button"
            onClick={() => setRevision((v) => v + 1)}
          >
            Retry loading
          </button>
        </div>
      )}
      {loading && (data
        ? <p role="status" className="feedback-muted">Updating responses…</p>
        : <DashboardLoader>Loading feedback…</DashboardLoader>)}
      {data && (
        <div aria-busy={loading}>
          <p className="feedback-result-count">
            {data.total
              ? `${(page - 1) * data.pageSize + 1}–${Math.min(page * data.pageSize, data.total)} of ${data.total} matching responses`
              : "0 matching responses"}
          </p>
          {!data.entries.length && !loading && (
            <div className="feedback-empty">
              <span aria-hidden="true">✉</span>
              <h4>
                {hasFilters
                  ? "No responses match these filters"
                  : "Your inbox is ready"}
              </h4>
              <p>
                {hasFilters
                  ? "Try another category, status, or rating to find what you need."
                  : data.enabled
                    ? "Share the feedback form with attendees. New responses will appear here."
                    : "Open collection when you are ready to hear from attendees."}
              </p>
              {hasFilters && (
                <button className="btn-builder-white" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          )}
          {data.entries.map((entry) => (
            <Review
              key={entry.id}
              entry={entry}
              draft={drafts[entry.id]}
              change={(draft) =>
                setDrafts((current) => ({ ...current, [entry.id]: draft }))
              }
              save={async (id, nextStatus, notes) => {
                await request(`/${id}`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    status: nextStatus,
                    internalNotes: notes,
                  }),
                });
                setData((current) =>
                  current
                    ? {
                        ...current,
                        entries: current.entries.map((row) =>
                          row.id === id
                            ? {
                                ...row,
                                status: nextStatus,
                                internal_notes: notes,
                              }
                            : row,
                        ),
                      }
                    : current,
                );
                setDrafts((current) => {
                  const next = { ...current };
                  delete next[id];
                  return next;
                });
                setNotice("Review saved.");
                // Keep the current list visible while refreshing counts and status filters.
                setRevision((v) => v + 1);
              }}
            />
          ))}
          {data.total > data.pageSize && (
            <div className="feedback-pagination">
              <button
                className="btn-builder-white"
                disabled={loading || page <= 1}
                onClick={() => setPage((v) => v - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of{" "}
                {Math.max(1, Math.ceil(data.total / data.pageSize))}
              </span>
              <button
                className="btn-builder-white"
                disabled={loading || page * data.pageSize >= data.total}
                onClick={() => setPage((v) => v + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
