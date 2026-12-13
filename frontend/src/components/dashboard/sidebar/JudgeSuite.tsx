import ListPagination, { useListPagination } from '../../ListPagination';
import DashboardLoader from '../DashboardLoader';
import React, { useEffect, useRef, useState } from "react";
import {
  createJudgeDraft,
  judgeCriteria,
  judgeDraftErrors,
  judgeDraftFingerprint,
  judgeDraftKey,
  limitJudgeScoreEntry,
  judgeSaveInput,
} from "../../../utils/judge-scorecard";
import type {
  JudgeDraft,
  JudgeDrafts,
  JudgeEvaluation,
  JudgeSaveInput,
  JudgeSaveResult,
} from "../../../utils/judge-scorecard";
import "../../../styles/judge-scorecard.css";

interface JudgeTeam {
  id: string;
  roundId: string;
  roundKind: string;
  roundStatus?: string;
  teamName: string;
  problemStatement: string;
  tableNumber?: string | null;
  medium?: string;
  domainTags?: string[];
  myEvaluation?: JudgeEvaluation | null;
  submission?: {
    title?: string;
    summary?: string;
    github_url?: string;
    source_archive_url?: string | null;
    evidence_url?: string | null;
    results_summary?: string | null;
    live_demo_url?: string;
    demo_video_url?: string;
  } | null;
}
interface JudgeSuiteProps {
  judgeTeams: JudgeTeam[];
  stageOpen: boolean | null;
  roundKind?: string;
  queueError: boolean;
  evaluatingTeamId: string | null;
  setEvaluatingTeamId: (id: string | null) => void;
  drafts: JudgeDrafts;
  setDrafts: React.Dispatch<React.SetStateAction<JudgeDrafts>>;
  savingScore: boolean;
  onSaveEvaluation: (input: JudgeSaveInput) => Promise<JudgeSaveResult>;
  onRefresh: () => Promise<boolean>;
}
const feedbackFields = [
  {
    key: "feedbackStrengths",
    label: "Strengths",
    help: "What did this team do well?",
  },
  {
    key: "feedbackImprovements",
    label: "Areas for improvement",
    help: "What could this project improve?",
  },
  {
    key: "feedbackNextSteps",
    label: "Recommended next steps",
    help: "What should this team do next?",
  },
] as const;
function tableOrder(team: JudgeTeam) {
  return Number(team.tableNumber?.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
}
function safeProjectUrl(url?: string | null) {
  try {
    const parsed = new URL(url || "");
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export default function JudgeSuite({
  judgeTeams,
  stageOpen,
  roundKind,
  queueError,
  evaluatingTeamId,
  setEvaluatingTeamId,
  drafts,
  setDrafts,
  savingScore,
  onSaveEvaluation,
  onRefresh,
}: JudgeSuiteProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [refreshing, setRefreshing] = useState(false);
  const [errors, setErrors] = useState<
    Partial<Record<keyof JudgeDraft, string>>
  >({});
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const scorecardTitle = useRef<HTMLHeadingElement>(null);
  const saveLock = useRef(false);
  const priorRound = useRef(judgeTeams[0]?.roundId);
  const roundId = judgeTeams[0]?.roundId;
  const selected = judgeTeams.find((team) => team.id === evaluatingTeamId);
  const key = selected ? judgeDraftKey(selected) : "";
  const draft = selected
    ? drafts[key] || createJudgeDraft(selected.myEvaluation)
    : createJudgeDraft();
  const dirty = selected
    ? judgeDraftFingerprint(draft) !==
      judgeDraftFingerprint(createJudgeDraft(selected.myEvaluation))
    : false;
  const submitted = selected?.myEvaluation?.status === "submitted";
  const busy = savingScore || refreshing;
  const open = stageOpen === true && !queueError;
  const completed = judgeTeams.filter(
    (t) => t.myEvaluation?.status === "submitted",
  ).length;
  const ordered = [...judgeTeams].sort(
    (a, b) =>
      tableOrder(a) - tableOrder(b) || a.teamName.localeCompare(b.teamName),
  );
  const matches = ordered.filter((team) => {
    const text =
      `${team.teamName} ${team.tableNumber || ""} ${team.problemStatement} ${(team.domainTags || []).join(" ")}`.toLowerCase();
    return (
      text.includes(search.toLowerCase().trim()) &&
      (filter === "all" ||
        (filter === "submitted"
          ? team.myEvaluation?.status === "submitted"
          : team.myEvaluation?.status !== "submitted"))
    );
  });
  const pages = useListPagination(matches, JSON.stringify([search, filter]), 12);
  const unsaved = judgeTeams.filter(
    (t) =>
      drafts[judgeDraftKey(t)] &&
      judgeDraftFingerprint(drafts[judgeDraftKey(t)]) !==
        judgeDraftFingerprint(createJudgeDraft(t.myEvaluation)),
  ).length;
  const next = ordered.find(
    (t) => t.id !== selected?.id && t.myEvaluation?.status !== "submitted",
  );
  const scores = judgeCriteria.map((c) =>
    draft[c.key].trim() === "" ? null : Number(draft[c.key]),
  );
  const scored = scores.filter(
    (n) => n !== null && Number.isFinite(n) && n >= 0 && n <= 25,
  ).length;
  const total = scores.reduce<number>(
    (sum, n) => sum + (n !== null && Number.isFinite(n) ? n : 0),
    0,
  );
  const roundName = roundKind === "final" ? "Final jury" : roundKind === "floor" ? "Floor evaluation" : "Judging";

  useEffect(() => {
    if (priorRound.current && priorRound.current !== roundId) {
      setEvaluatingTeamId(null);
      setErrors({});
      setNotice({
        type: "error",
        text: "The judging round changed. Choose a team to open its new scorecard.",
      });
    }
    priorRound.current = roundId;
  }, [roundId]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  function selectTeam(id: string) {
    if (busy) return;
    setEvaluatingTeamId(id || null);
    setErrors({});
    setNotice(null);
    requestAnimationFrame(() =>
      scorecardTitle.current?.focus({ preventScroll: true }),
    );
  }
  function change(field: keyof JudgeDraft, value: string) {
    if (!selected) return;
    setDrafts((current) => ({
      ...current,
      [key]: {
        ...(current[key] || createJudgeDraft(selected.myEvaluation)),
        [field]: value,
      },
    }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setNotice(null);
  }
  async function save(status: "draft" | "submitted") {
    if (!selected || !open || busy || saveLock.current) return;
    const validation = judgeDraftErrors(
      draft,
      status,
      Boolean(submitted && dirty),
    );
    if (Object.keys(validation).length) {
      setErrors(validation);
      setNotice({
        type: "error",
        text: "Check the highlighted fields before saving.",
      });
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return;
    }
    saveLock.current = true;
    setErrors({});
    setNotice(null);
    try {
      const result = await onSaveEvaluation(
        judgeSaveInput(selected.roundId, selected.id, draft, status),
      );
      if (result.success === false) {
        setNotice({ type: "error", text: result.error });
        return;
      }
      setDrafts((current) => ({
        ...current,
        [key]: createJudgeDraft(result.evaluation),
      }));
      setNotice({
        type: "success",
        text:
          status === "draft"
            ? "Draft saved. Submit it when your evaluation is complete."
            : submitted
              ? "Correction saved with your reason."
              : "Evaluation submitted. You can move to the next team.",
      });
    } catch {
      setNotice({
        type: "error",
        text: "Could not save. Your scores and comments are still here; please retry.",
      });
    } finally {
      saveLock.current = false;
    }
  }
  async function refresh() {
    if (busy || saveLock.current) return;
    setRefreshing(true);
    try {
      if (!(await onRefresh()))
        setNotice({
          type: "error",
          text: "Could not refresh the queue. Your edits have been kept.",
        });
    } catch {
      setNotice({
        type: "error",
        text: "Could not refresh the queue. Your edits have been kept.",
      });
    } finally {
      setRefreshing(false);
    }
  }
  return (
    <div className="judge-studio">
      <div className="judge-studio-toolbar">
        <div>
          <span className="judge-studio-eyebrow">{roundName}</span>
          <h2>Team evaluations</h2>
        </div>
        {stageOpen !== null && !queueError && (
          <div className="judge-studio-progress">
            <span>
              <strong>{completed}</strong> / {judgeTeams.length} submitted
            </span>
            <progress
              value={completed}
              max={Math.max(judgeTeams.length, 1)}
              aria-label="Evaluation progress"
            />
          </div>
        )}
        <button
          type="button"
          className="judge-secondary"
          disabled={busy}
          onClick={() => void refresh()}
        >
          {refreshing ? "Refreshing…" : "Refresh queue"}
        </button>
      </div>
      {queueError && <p className="judge-studio-info" role="alert">Could not load the judging queue. Use Refresh queue to try again.</p>}
      {stageOpen === null && !queueError && (
        <DashboardLoader>Loading your assigned teams…</DashboardLoader>
      )}
      {stageOpen === false && !queueError && (
        <p className="judge-studio-info" role="status">
          Judging is not open. Saved evaluations are available to review;
          scoring resumes when organizers open the round.
        </p>
      )}
      <div className="judge-workbench">
        <aside className="judge-team-rail" aria-label="Assigned teams">
          <div className="judge-rail-heading">
            <h3>Your teams</h3>
            {stageOpen !== null && !queueError && <span>{judgeTeams.length - completed} pending</span>}
          </div>
          <label className="judge-search">
            <span className="judge-sr-only">Search assigned teams</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team or table"
            />
          </label>
          <label className="judge-filter">
            <span className="judge-sr-only">Filter teams</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">All teams</option>
              <option value="pending">Pending & drafts</option>
              <option value="submitted">Submitted</option>
            </select>
          </label>
          <ListPagination label="Judging queue" pagination={pages} disabled={busy} />
          <div className="judge-team-list">
            {pages.items.map((team) => {
              const changed =
                drafts[judgeDraftKey(team)] &&
                judgeDraftFingerprint(drafts[judgeDraftKey(team)]) !==
                  judgeDraftFingerprint(createJudgeDraft(team.myEvaluation));
              return (
                <button
                  type="button"
                  key={judgeDraftKey(team)}
                  disabled={busy}
                  className={`judge-team-choice ${team.id === selected?.id ? "selected" : ""}`}
                  aria-current={team.id === selected?.id ? "true" : undefined}
                  aria-label={`Open scorecard for ${team.teamName}`}
                  onClick={() => selectTeam(team.id)}
                >
                  <span className="judge-choice-top">
                    <span>{team.tableNumber || "Table unassigned"}</span>
                    <span
                      className={`judge-card-status ${changed ? "unsaved" : team.myEvaluation?.status || "pending"}`}
                    >
                      {changed
                        ? "Unsaved"
                        : team.myEvaluation?.status === "submitted"
                          ? "Submitted"
                          : team.myEvaluation?.status === "draft"
                            ? "Draft"
                            : "Pending"}
                    </span>
                  </span>
                  <strong>{team.teamName}</strong>
                  <small>{team.problemStatement}</small>
                </button>
              );
            })}
            {!matches.length && stageOpen !== null && !queueError && (
              <p className="judge-list-empty">
                {judgeTeams.length
                  ? "No teams match your search."
                  : "No teams assigned yet."}
              </p>
            )}
          </div>
          {unsaved > 0 && (
            <p className="judge-rail-note">
              {unsaved} unsaved {unsaved === 1 ? "scorecard" : "scorecards"}.
              Switching teams keeps your edits.
            </p>
          )}
        </aside>
        <div className="judge-editor-column">
          <label className="judge-mobile-switch">
            Choose a team
            <select
              value={selected?.id || ""}
              disabled={busy}
              onChange={(e) => selectTeam(e.target.value)}
            >
              <option value="">Select an assigned team</option>
              {ordered.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.tableNumber ? `${team.tableNumber} · ` : ""}
                  {team.teamName} ·{" "}
                  {team.myEvaluation?.status === "submitted"
                    ? "Submitted"
                    : drafts[judgeDraftKey(team)]
                      ? "Draft / edits"
                      : "Pending"}
                </option>
              ))}
            </select>
          </label>
          {!selected ? (
            <div className="judge-scorecard judge-scorecard-empty">
              <div className="judge-empty-symbol" aria-hidden="true">
                ✎
              </div>
              <h3>One team. One scorecard.</h3>
              <p>
                Choose a team to see its project, enter four scores, and write
                your feedback together.
              </p>
              <button
                className="judge-primary"
                disabled={busy || !judgeTeams.length}
                onClick={() =>
                  selectTeam(
                    (
                      ordered.find(
                        (t) => t.myEvaluation?.status !== "submitted",
                      ) || ordered[0]
                    ).id,
                  )
                }
              >
                {completed === judgeTeams.length && judgeTeams.length > 0
                  ? "Review a submitted evaluation"
                  : "Start next pending team"}
              </button>
            </div>
          ) : (
            <form
              className="judge-scorecard"
              ref={formRef}
              noValidate
              aria-label={`Evaluation for ${selected.teamName}`}
              aria-busy={savingScore}
              onSubmit={(e) => {
                e.preventDefault();
                void save("submitted");
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  formRef.current?.requestSubmit();
                }
              }}
            >
              <div className="judge-scorecard-heading">
                <div>
                  <div className="judge-card-meta">
                    <span>{selected.tableNumber || "Table unassigned"}</span>
                    <span>{selected.medium || "Open innovation"}</span>
                    <span
                      className={`judge-card-status ${submitted ? "submitted" : selected.myEvaluation?.status || "pending"}`}
                    >
                      {submitted
                        ? "Submitted"
                        : selected.myEvaluation?.status === "draft"
                          ? "Saved draft"
                          : "Not submitted"}
                    </span>
                  </div>
                  <h3 ref={scorecardTitle} tabIndex={-1}>
                    {selected.teamName}
                  </h3>
                  <p>{selected.problemStatement}</p>
                </div>
              </div>
              <div className="judge-project-context">
                {selected.submission?.title && (
                  <strong>{selected.submission.title}</strong>
                )}
                {selected.submission?.summary && (
                  <details>
                    <summary>Project summary</summary>
                    <p>{selected.submission.summary}</p>
                  </details>
                )}
                {selected.submission?.results_summary && (
                  <details>
                    <summary>Results summary</summary>
                    <p>{selected.submission.results_summary}</p>
                  </details>
                )}
                <div className="judge-project-links">
                  {[
                    ["Repository", selected.submission?.github_url],
                    ["Source archive", selected.submission?.source_archive_url],
                    ["Project evidence", selected.submission?.evidence_url],
                    ["Live demo", selected.submission?.live_demo_url],
                    ["Demo video", selected.submission?.demo_video_url],
                  ].map(([label, url]) => {
                    const href = safeProjectUrl(url);
                    return href ? (
                      <a
                        key={label}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {label} ↗
                      </a>
                    ) : null;
                  })}
                </div>
                {!selected.submission && (
                  <span>
                    Review the team's project in person. Online links have not
                    been provided.
                  </span>
                )}
              </div>
              <fieldset
                disabled={busy || !open}
                className="judge-scorecard-body"
              >
                <div className="judge-score-column">
                  <div className="judge-column-heading">
                    <h4>Scores</h4>
                    <span>Each criterion / 25</span>
                  </div>
                  <div className="judge-criteria">
                    {judgeCriteria.map((criterion) => (
                      <div
                        className={`judge-criterion ${errors[criterion.key] ? "has-error" : ""}`}
                        key={criterion.key}
                      >
                        <div>
                          <div className="judge-criterion-label-row">
                            <label htmlFor={`judge-${criterion.key}`}>
                              {criterion.label}
                            </label>
                            <span>
                              {draft[criterion.key] || "—"} / 25
                            </span>
                          </div>
                          <p>{criterion.description}</p>
                        </div>
                        <input
                          id={`judge-${criterion.key}`}
                          type="number"
                          min={0}
                          max={25}
                          step="0.01"
                          inputMode="decimal"
                          value={draft[criterion.key]}
                          onChange={(e) =>
                            change(
                              criterion.key,
                              limitJudgeScoreEntry(e.target.value),
                            )
                          }
                          aria-invalid={Boolean(errors[criterion.key])}
                          aria-describedby={
                            errors[criterion.key]
                              ? `judge-${criterion.key}-error`
                              : undefined
                          }
                          placeholder="—"
                        />
                        {errors[criterion.key] && (
                          <small
                            id={`judge-${criterion.key}-error`}
                            className="judge-field-error"
                          >
                            {errors[criterion.key]}
                          </small>
                        )}
                      </div>
                    ))}
                  </div>
                  <label className="judge-text-field judge-private-notes">
                    Private notes{" "}
                    <span>Optional · not shared with the team</span>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={draft.privateFeedback}
                      onChange={(e) =>
                        change("privateFeedback", e.target.value)
                      }
                      aria-label="Private notes"
                      placeholder="Add any private observations"
                      aria-invalid={Boolean(errors.privateFeedback)}
                    />
                    {errors.privateFeedback && (
                      <small className="judge-field-error">
                        {errors.privateFeedback}
                      </small>
                    )}
                  </label>
                </div>
                <div className="judge-feedback-column">
                  <div className="judge-column-heading">
                    <h4>Written feedback</h4>
                    <span>Shared with the team after release</span>
                  </div>
                  <p className="judge-feedback-intro" id="judge-feedback-help">
                    Write your own assessment of this project. Each field needs
                    at least 5 characters to submit.
                  </p>
                  {feedbackFields.map((field) => (
                    <label
                      className="judge-text-field"
                      key={field.key}
                      htmlFor={`judge-${field.key}`}
                    >
                      {field.label}
                      <textarea
                        id={`judge-${field.key}`}
                        aria-label={field.label}
                        rows={3}
                        maxLength={2000}
                        value={draft[field.key]}
                        onChange={(e) => change(field.key, e.target.value)}
                        placeholder={field.help}
                        aria-invalid={Boolean(errors[field.key])}
                        aria-describedby={`judge-feedback-help judge-${field.key}-help`}
                      />
                      <small
                        id={`judge-${field.key}-help`}
                        className={errors[field.key] ? "judge-field-error" : ""}
                      >
                        {errors[field.key] || ""}
                      </small>
                    </label>
                  ))}
                </div>
                {submitted && dirty && (
                  <label className="judge-text-field judge-correction">
                    Reason for correction
                    <textarea
                      value={draft.correctionReason}
                      maxLength={500}
                      rows={2}
                      onChange={(e) =>
                        change("correctionReason", e.target.value)
                      }
                      aria-label="Reason for correction"
                      placeholder="Explain why this submitted evaluation needs to change"
                      aria-invalid={Boolean(errors.correctionReason)}
                      aria-describedby="judge-correction-error"
                    />
                    <small
                      id="judge-correction-error"
                      className={
                        errors.correctionReason ? "judge-field-error" : ""
                      }
                    >
                      {errors.correctionReason ||
                        "Required for changes to a submitted evaluation. The previous values are kept in history."}
                    </small>
                  </label>
                )}
              </fieldset>
              <div className="judge-scorecard-actions">
                {notice && (
                  <p
                    role={notice.type === "error" ? "alert" : "status"}
                    className={`judge-save-notice ${notice.type}`}
                  >
                    {notice.text}
                  </p>
                )}
                <div className="judge-actions-row">
                  <div className="judge-live-total">
                    <span>
                      {scored === 4 ? "Total score" : "Score in progress"}
                    </span>
                    <strong>
                      {total.toLocaleString("en-IN", {
                        maximumFractionDigits: 2,
                      })}
                      <small> / 100</small>
                    </strong>
                    <span>
                      {scored === 4
                        ? dirty
                          ? "Unsaved changes"
                          : submitted
                            ? "Evaluation submitted"
                            : "Ready to review"
                        : `${scored} of 4 criteria entered`}
                    </span>
                  </div>
                  <div className="judge-save-buttons">
                    {!submitted && (
                      <button
                        type="button"
                        className="judge-secondary"
                        disabled={busy || !open || !dirty}
                        onClick={() => void save("draft")}
                      >
                        Save draft
                      </button>
                    )}
                    <button
                      type="submit"
                      className="judge-primary"
                      disabled={busy || !open || (submitted && !dirty)}
                    >
                      {savingScore
                        ? "Saving…"
                        : submitted
                          ? "Save correction"
                          : "Submit evaluation"}
                    </button>
                    {submitted && !dirty && next && (
                      <button
                        type="button"
                        className="judge-secondary"
                        disabled={busy}
                        onClick={() => selectTeam(next.id)}
                      >
                        Next pending team →
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </form>
          )}
          {!selected && notice && (
            <p className={`judge-save-notice ${notice.type}`} role="status">
              {notice.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
