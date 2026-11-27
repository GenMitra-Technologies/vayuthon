import DashboardLoader from '../../DashboardLoader';
import ConfirmActionDialog from "../../ConfirmActionDialog";
import React, { useEffect, useRef, useState } from "react";
import {
  addPending,
  flushPending,
  queueKey,
  readPending,
} from "../../../../utils/conduct-queue";
import "../../../../styles/conduct.css";
const tabs = [
  ["evaluate", "Record scores"],
  ["standings", "Team scores"],
  ["individuals", "Individual recognition"],
  ["rubric", "Scoring setup"],
  ["history", "History & corrections"],
  ["automatic", "Automatic scoring"],
  ["preview", "Score preview"],
];
const profileLabels: Record<string, string> = {
  detailed: "Full team review",
  simple: "Quick team review",
  individual: "Individual recognition",
};
const modeLabels: Record<string, string> = {
  award: "Award points",
  deduct: "Deduct points",
  bonus: "Award bonus points",
};
export default function AdminConductPanel({
  apiBase,
  token,
}: {
  apiBase: string;
  token: string;
}) {
  const [data, setData] = useState<any>(null),
    [tab, setTab] = useState("evaluate"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(0);
  const [query, setQuery] = useState(""),
    [team, setTeam] = useState(""),
    [participant, setParticipant] = useState(""),
    [round, setRound] = useState("opening"),
    [item, setItem] = useState(""),
    [points, setPoints] = useState(0),
    [reason, setReason] = useState(""),
    [note, setNote] = useState(""),
    [correction, setCorrection] = useState<any>(null),
    [correctionReason, setCorrectionReason] = useState("");
  const [draft, setDraft] = useState<any>(null),
    [preview, setPreview] = useState<any>(null),
    [profile, setProfile] = useState("detailed"),
    [evaluationProfile, setEvaluationProfile] = useState("detailed"),
    [scoreAction, setScoreAction] = useState<"award" | "deduct">("award"),
    [scanning, setScanning] = useState(false),
    [incidentKey, setIncidentKey] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [rubricSection, setRubricSection] = useState("overview");
  const [rubricProfile, setRubricProfile] = useState("detailed");
  const scanner = useRef<any>(null),
    working = useRef(false);
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  async function request(path = "", body?: unknown) {
    const response = await fetch(`${apiBase}/api/admin/conduct${path}`, {
      headers,
      cache: "no-store",
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      const err = Object.assign(
        new Error(result.error || "Internal request failed"),
        { retryable: response.status >= 500 },
      );
      throw err;
    }
    return result;
  }
  async function load() {
    const result = await request();
    setData(result);
    setDraft(
      (current: any) =>
        current ||
        structuredClone(result.settings.config || result.initialConfig),
    );
    setPending(
      readPending(sessionStorage, queueKey(result.actorId, result.edition))
        .length,
    );
  }
  useEffect(() => {
    let cancelled = false;
    request()
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setDraft(
            structuredClone(result.settings.config || result.initialConfig),
          );
          setPending(
            readPending(
              sessionStorage,
              queueKey(result.actorId, result.edition),
            ).length,
          );
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
      scanner.current?.stop().catch(() => {});
    };
  }, [apiBase, token]);
  const [rubricConfirmation, setRubricConfirmation] = useState<"lock" | "unlock" | null>(null);

  async function run(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete action");
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function send(payload: any, clearManualEntry = true) {
    const body = { action: "mark", revision: data.settings.revision, payload };
    try {
      await request("", body);
    } catch (e) {
      if (e instanceof TypeError || (e as any).retryable) {
        const rows = addPending(
          sessionStorage,
          queueKey(data.actorId, data.edition),
          {
            id: payload.id,
            revision: body.revision,
            payload,
            queuedAt: Date.now(),
          },
        );
        setPending(rows.length);
        setNotice(
          "Saved on this device as pending. Retry when connected; not yet recorded on the server.",
        );
        return;
      }
      throw e;
    }
    setNotice("Score saved.");
    if (clearManualEntry) {
      setCorrection(null);
      setNote("");
      setCorrectionReason("");
    }
    await load();
  }
  async function sync() {
    await run(async () => {
      await flushPending(
        sessionStorage,
        queueKey(data.actorId, data.edition),
        async (row) => {
          await request("", {
            action: "mark",
            revision: row.revision,
            payload: row.payload,
          });
        },
      );
      await load();
      setNotice("Pending scores synced.");
    });
  }
  useEffect(() => {
    const retry = () => {
      if (data && pending && !working.current) void sync();
    };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [data, pending]);
  function selectTeam(id: string) {
    setTeam(id);
    setParticipant("");
    setCorrection(null);
  }
  function scanValue(value: string) {
    const match =
      data.teams.find((t: any) => t.id === value || t.public_id === value) ||
      data.teams.find((t: any) => value.endsWith("/" + t.id));
    if (!match) {
      setError("No team matches this code. Search by team name or ID.");
      return;
    }
    selectTeam(match.id);
    setQuery(match.team_name);
  }
  async function startScan() {
    setScanning(true);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const camera = new Html5Qrcode("conduct-scanner");
      scanner.current = camera;
      await camera.start(
        { facingMode: "environment" },
        { fps: 8, qrbox: 220 },
        (value) => {
          scanValue(value);
          void camera.stop().then(() => setScanning(false));
        },
        () => {},
      );
    } catch {
      setScanning(false);
      setError("Camera unavailable. Enter the team code or search instead.");
    }
  }
  const categories: string[] = data?.categories || [];
  const config = data?.settings.config,
    selectedItem = config?.items.find((i: any) => i.id === item),
    selectedTeam = data?.teams.find((t: any) => t.id === team);
  const availableItems = config?.items.filter(
    (i: any) =>
      i.profile === evaluationProfile &&
      (scoreAction === "deduct" ? i.mode === "deduct" : i.mode !== "deduct"),
  ) ?? [];
  function clearCriterion() {
    setItem("");
    setIncidentKey("");
    setReason("");
    setPoints(0);
    setNote("");
  }
  const clampPoints = (value: number, maximum = selectedItem?.max || 0) =>
    Math.min(maximum, Math.max(0, Number.isFinite(value) ? value : 0));
  const field = (label: string, control: React.ReactNode) => (
    <label className="conduct-field">
      <span>{label}</span>
      {React.isValidElement(control)
        ? React.cloneElement(control as React.ReactElement<any>, {
            "aria-label": label,
          })
        : control}
    </label>
  );
  if (!data || !draft)
    return (
      <div className="conduct-workspace">
        <div className="conduct-card">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button
                className="btn-builder-white"
                onClick={() => void run(load)}
              >
                Retry
              </button>
            </>
          ) : (
            <DashboardLoader>Loading confidential organiser workspace…</DashboardLoader>
          )}
        </div>
      </div>
    );
  const hasDeadlineRules = config?.items.some(
    (criterion: any) => criterion.trigger === "submission_deadline",
  );
  const automaticReady = data.settings.locked && data.scoringEnabled;

  return (
    <div className="conduct-workspace" aria-busy={busy}>
      <div className="conduct-toolbar">
        <p>
          <strong>Organiser-only tool.</strong> These scores help review fair play
          and conduct. They do not change technical judging scores, and award
          suggestions always need organiser approval.
        </p>
        <button
          className="btn-builder-white"
          disabled={busy}
          onClick={() => void run(load)}
        >
          Refresh
        </button>
      </div>
      <div
        className="conduct-tabs"
        role="tablist"
        aria-label="Fair play assessment steps"
      >
        {tabs.map(([id, label], index) => (
          <button
            key={id}
            id={`conduct-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`conduct-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            onKeyDown={(e) => {
              let next = index;
              if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
              else if (e.key === "ArrowLeft")
                next = (index + tabs.length - 1) % tabs.length;
              else if (e.key === "Home") next = 0;
              else if (e.key === "End") next = tabs.length - 1;
              else return;
              e.preventDefault();
              setTab(tabs[next][0]);
              document.getElementById(`conduct-tab-${tabs[next][0]}`)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="conduct-quick-guide">
        <strong>How to use this page</strong>
        <ol>
          <li>Choose a review type and team.</li>
          <li>Choose <b>Award points</b> to give points, including bonuses, or <b>Deduct points</b> to take points away for an issue.</li>
        </ol>
      </div>
      {error && !rubricConfirmation && (
        <p className="conduct-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="conduct-notice" role="status">
          {notice}
        </p>
      )}
      {!data.scoringEnabled && (
        <p className="conduct-pending" role="status">
          Scoring is temporarily unavailable while the scoring rules await
          approval. You can still review the setup and existing scores.
        </p>
      )}
      {pending > 0 && (
        <div className="conduct-pending">
          <strong>{pending} score(s) waiting to sync</strong>
          <p>
            Stored only in this browser tab for up to 12 hours. Sync before
            signing out or closing the tab. Validation conflicts remain pending
            for organiser review.
          </p>
          <button
            disabled={busy}
            className="btn-builder-orange"
            onClick={() => void sync()}
          >
            Retry pending submissions
          </button>
        </div>
      )}
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-evaluate"
        aria-labelledby="conduct-tab-evaluate"
        hidden={tab !== "evaluate"}
      >
        <div className="conduct-toolbar conduct-entry-header">
          <h3>{selectedTeam ? `Record a score for ${selectedTeam.team_name}` : "Record a team or individual score"}</h3>
          <button
            type="button"
            className="btn-builder-white"
            onClick={() => {
              setTab("history");
              document.getElementById("conduct-tab-history")?.focus();
            }}
          >
            View score history
          </button>
        </div>
        {!data.settings.locked ? (
          <div className="conduct-next-step">
            <p>Scoring rules are not locked yet. Review the criteria and rounds in Scoring setup, save them, then lock the rules before recording scores.</p>
            <button type="button" className="btn-builder-white" onClick={() => setTab("rubric")}>Open scoring setup</button>
          </div>
        ) : (
          <>
            <div className="conduct-grid">
              {field(
                "Search team or scan code",
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Team name, ID or public code"
                />,
              )}
              <div className="conduct-actions">
                <button
                  disabled={busy || scanning}
                  className="btn-builder-white"
                  onClick={() => void startScan()}
                >
                  Scan team QR
                </button>
                <button
                  className="btn-builder-white"
                  onClick={() => scanValue(query)}
                >
                  Find code
                </button>
                {scanning && (
                  <button
                    className="btn-builder-white"
                    onClick={() => {
                      void scanner.current?.stop();
                      setScanning(false);
                    }}
                  >
                    Stop camera
                  </button>
                )}
              </div>
            </div>
            <div id="conduct-scanner" hidden={!scanning} />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!selectedItem) {
                  setError("Choose what you are assessing.");
                  return;
                }
                const safePoints = clampPoints(points, selectedItem.max);
                if (safePoints !== points) setPoints(safePoints);
                void run(() =>
                  send({
                    id: crypto.randomUUID(),
                    team_id: team,
                    ...(selectedItem?.profile === "individual"
                      ? { participant_id: participant }
                      : {}),
                    item_id: item,
                    round_id: round,
                    points: safePoints,
                    ...(selectedItem?.incident_deduction === 2
                      ? { incident_key: incidentKey }
                      : {}),
                    ...(reason ? { reason_code: reason } : {}),
                    note,
                    source: "manual",
                    ...(correction
                      ? {
                          replaces: correction.id,
                          correction_reason: correctionReason,
                        }
                      : {}),
                  }),
                );
              }}
            >
              <fieldset disabled={busy || !data.scoringEnabled}>
                <div
                  className="conduct-profile-switch"
                  role="group"
                  aria-label="Score type"
                >
                  {[
                    ["detailed", "Full team review · 100 pts"],
                    ["simple", "Quick team review · 60 pts"],
                    ["individual", "Individual · 20 pts"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={evaluationProfile === id}
                      disabled={Boolean(correction)}
                      onClick={() => {
                        setEvaluationProfile(id);
                        clearCriterion();
                        setParticipant("");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div
                  className="conduct-profile-switch conduct-score-action"
                  role="group"
                  aria-label="Point action"
                >
                  {(["award", "deduct"] as const).map((action) => (
                    <button
                      key={action}
                      type="button"
                      aria-pressed={scoreAction === action}
                      disabled={Boolean(correction)}
                      onClick={() => {
                        if (scoreAction === action) return;
                        setScoreAction(action);
                        clearCriterion();
                      }}
                    >
                      {modeLabels[action]}
                    </button>
                  ))}
                </div>
                {availableItems.length === 0 && (
                  <p role="status">
                    {scoreAction === "deduct"
                      ? "This review type has no deduction criteria. Choose another review type or switch to Award points."
                      : "This review type has no award criteria. Choose another review type or switch to Deduct points."}
                  </p>
                )}
                <div className="conduct-grid">
                  {field(
                    "Team",
                    <select
                      required
                      value={team}
                      disabled={Boolean(correction)}
                      onChange={(e) => selectTeam(e.target.value)}
                    >
                      <option value="">Choose team</option>
                      {data.teams
                        .filter(
                          (t: any) =>
                            t.id === team ||
                            [t.team_name, t.public_id, t.id].some((v) =>
                              String(v || "")
                                .toLowerCase()
                                .includes(query.toLowerCase()),
                            ),
                        )
                        .map((t: any) => (
                          <option key={t.id} value={t.id}>
                            {t.team_name} · {t.public_id || t.id}
                          </option>
                        ))}
                    </select>,
                  )}
                  {field(
                    "Assessment round",
                    <select
                      value={round}
                      disabled={Boolean(correction)}
                      onChange={(e) => setRound(e.target.value)}
                    >
                      {config.rounds
                        .filter((r: any) =>
                          (
                            selectedItem?.rounds_expected || [
                              config.rounds[0]?.id,
                            ]
                          ).includes(r.id),
                        )
                        .map((r: any) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                    </select>,
                  )}
                  {field(
                    "What are you assessing?",
                    <select
                      required
                      value={item}
                      disabled={Boolean(correction) || availableItems.length === 0}
                      onChange={(e) => {
                        setItem(e.target.value);
                        setParticipant("");
                        setIncidentKey("");
                        const next = config.items.find(
                          (x: any) => x.id === e.target.value,
                        );
                        setPoints(next?.incident_deduction === 2 ? 2 : 0);
                        setRound(
                          (next?.rounds_expected || [config.rounds[0]?.id])[0],
                        );
                      }}
                    >
                      <option value="">Choose criterion</option>
                      {availableItems.map((i: any) => (
                        <option key={i.id} value={i.id}>
                          {i.label}{i.mode === "bonus" ? " (bonus)" : ""} · up to {i.max} pts
                        </option>
                      ))}
                    </select>,
                  )}
                  {selectedItem?.profile === "individual" &&
                    field(
                      "Participant",
                      <select
                        required
                        value={participant}
                        disabled={Boolean(correction)}
                        onChange={(e) => setParticipant(e.target.value)}
                      >
                        <option value="">Choose participant</option>
                        {data.participants
                          .filter((p: any) => p.team_id === team)
                          .map((p: any) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>,
                    )}
                  <label className="conduct-field">
                    <span>
                      {selectedItem?.mode === "deduct"
                        ? selectedItem?.incident_deduction === 2
                          ? "Points to deduct for this incident"
                          : "Points to deduct"
                        : selectedItem?.mode === "bonus"
                          ? "Bonus points to award"
                          : "Points to award"}
                    </span>
                    <span className="conduct-score-input">
                      <input
                        aria-label="Points"
                        type="number"
                        required
                        inputMode="decimal"
                        disabled={!selectedItem}
                        min="0"
                        max={selectedItem?.max || 0}
                        step={
                          selectedItem?.incident_deduction === 2 ? "2" : "0.5"
                        }
                        value={points}
                        readOnly={selectedItem?.incident_deduction === 2}
                        onChange={(e) =>
                          setPoints(
                            clampPoints(
                              Number(e.target.value),
                              selectedItem?.max || 0,
                            ),
                          )
                        }
                      />
                      <strong>
                        {selectedItem?.incident_deduction === 2
                          ? "Fixed deduction"
                          : selectedItem
                            ? `Max ${selectedItem.max}`
                            : "Choose a criterion"}
                      </strong>
                    </span>
                  </label>
                  {selectedItem?.incident_deduction === 2 &&
                    field(
                      "Incident reference (one per issue)",
                      <input
                        required
                        value={incidentKey}
                        maxLength={120}
                        placeholder="For example, incident-01"
                        onChange={(e) => setIncidentKey(e.target.value)}
                      />,
                    )}
                  {selectedItem?.mode === "deduct" &&
                    field(
                      "Reason for deduction",
                      <select
                        required
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      >
                        <option value="">Choose reason</option>
                        {config.reasons.map((r: any) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>,
                    )}
                </div>
                {selectedItem && (
                  <p className="conduct-muted">
                    {selectedItem.mode === "deduct"
                      ? selectedItem.incident_deduction === 2
                        ? "Behaviour starts at 10 points. Each recorded incident takes away 2 points, down to 0. Use a different reference for each incident."
                        : `This round starts at ${selectedItem.max} points. Enter 0 when there is no deduction.`
                      : selectedItem.mode === "bonus"
                        ? `Award up to ${selectedItem.max} extra points for this criterion in this round.`
                        : `Enter the points earned for this criterion in this round, from 0 to ${selectedItem.max}.`}
                  </p>
                )}
                {field(
                  selectedItem?.mode === "deduct"
                    ? "What happened? (required for a deduction)"
                    : "What did they do well? (optional)",
                  <textarea
                    required={selectedItem?.mode === "deduct"}
                    minLength={selectedItem?.mode === "deduct" ? 5 : undefined}
                    maxLength={1000}
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />,
                )}
                {correction &&
                  field(
                    "Correction reason",
                    <textarea
                      required
                      minLength={5}
                      maxLength={1000}
                      value={correctionReason}
                      onChange={(e) => setCorrectionReason(e.target.value)}
                    />,
                  )}
                <div className="conduct-actions">
                  <button
                    type="submit"
                    className="btn-builder-orange"
                    disabled={!team || !item || busy}
                  >
                    {correction
                      ? "Save corrected score"
                      : selectedItem?.mode === "deduct"
                        ? "Save deduction"
                        : selectedItem?.mode === "bonus"
                          ? "Save bonus points"
                          : "Save score"}
                  </button>
                  {correction && (
                    <button
                      type="button"
                      className="btn-builder-white"
                      onClick={() => setCorrection(null)}
                    >
                      Cancel correction
                    </button>
                  )}
                </div>
              </fieldset>
            </form>
          </>
        )}
      </section>
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-automatic"
        aria-labelledby="conduct-tab-automatic"
        hidden={tab !== "automatic"}
      >
        <h3>Automatic scoring</h3>
        {!data.settings.locked && <p>Lock the scoring rules before applying automatic deductions.</p>}
        <h4>Submission deadlines</h4>
        {hasDeadlineRules ? (
          <>
            <p>Use saved submission times to apply the configured deadline deductions across teams.</p>
            <button
              type="button"
              className="btn-builder-white"
              disabled={busy || !automaticReady}
              onClick={() =>
                void run(async () => {
                  await request("/automatic", {});
                  await load();
                  setNotice("Submission deadline deductions applied.");
                })
              }
            >
              Apply submission deadline deductions
            </button>
          </>
        ) : (
          <p>No submission deadline rules are configured.</p>
        )}
        <h4>Suggestions to review</h4>
        {data.suggestions.length === 0 && <p>No automatic suggestions to review.</p>}
        {data.suggestions.map((suggestion: any) => (
          <form
            key={suggestion.key}
            className="conduct-suggestion"
            onSubmit={(e) => {
              e.preventDefault();
              const reasonCode = new FormData(e.currentTarget).get("reason");
              void run(() =>
                send({
                  id: crypto.randomUUID(),
                  team_id: suggestion.team_id,
                  item_id: suggestion.item_id,
                  round_id: suggestion.round_id,
                  points: suggestion.points,
                  ...(suggestion.incident_key ? { incident_key: suggestion.incident_key } : {}),
                  source: suggestion.source,
                  reason_code: reasonCode,
                  note: suggestion.note,
                }, false),
              );
            }}
          >
            <strong>
              {suggestion.teamName} ·{" "}
              {config?.items.find((i: any) => i.id === suggestion.item_id)?.label}
            </strong>
            <p>{suggestion.note} Proposed deduction: {suggestion.points} points.</p>
            <fieldset disabled={busy || !automaticReady}>
              {field(
                "Reason for deduction",
                <select name="reason" required defaultValue="">
                  <option value="">Choose a reason</option>
                  {config?.reasons.map((entry: any) => (
                    <option key={entry.id} value={entry.id}>{entry.label}</option>
                  ))}
                </select>,
              )}
              <button type="submit" className="btn-builder-white">
                {suggestion.source === "opening_attendance"
                  ? "Confirm attendance suggestion"
                  : "Confirm deadline suggestion"}
              </button>
            </fieldset>
          </form>
        ))}
      </section>
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-standings"
        aria-labelledby="conduct-tab-standings"
        hidden={tab !== "standings"}
      >
        <h3>Team conduct scores</h3>
        {field(
          "Score view",
          <select value={profile} onChange={(e) => setProfile(e.target.value)}>
            <option value="detailed">Full team review</option>
            <option value="simple">Quick team review</option>
          </select>,
        )}
        <p>
          A squad appears in recommendations only after all required scores are
          recorded. These are internal conduct scores; technical rankings stay
          unchanged.
        </p>
        <div className="conduct-table">
          <table>
            <thead>
              <tr>
                <th>Team</th>
                <th>Score</th>
                <th>Status</th>
                <th>Categories</th>
              </tr>
            </thead>
            <tbody>
              {[...data.standings]
                .sort(
                  (a: any, b: any) =>
                    (b[profile]?.total ?? -1) - (a[profile]?.total ?? -1),
                )
                .map((row: any) => (
                  <tr key={row.teamId}>
                    <th scope="row">{row.teamName}</th>
                    <td>
                      {row[profile]?.total?.toFixed(2) ?? "Not assessed"}
                      {row[profile]?.bonus > 0 &&
                        ` (+${row[profile].bonus.toFixed(2)} bonus)`}
                    </td>
                    <td>
                      {row[profile]?.complete
                        ? "Complete"
                        : `${row[profile]?.missing ?? "—"} marks pending`}
                    </td>
                    <td>
                      <details>
                        <summary>Breakdown</summary>
                        {Object.entries(row[profile]?.categories || {}).map(
                          ([k, v]) => (
                            <p key={k}>
                              {k}: {Number(v).toFixed(2)}
                            </p>
                          ),
                        )}
                      </details>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!data.teams.length && <p>No teams available.</p>}
        <h4>Suggested team recognition</h4>
        <p>
          Top conduct scores:{" "}
          {data.recommendations?.team.map((r: any) => r.teamName).join(", ") ||
            "Awaiting complete assessments"}
        </p>
        <p>
          Spirit of VAYUTHON:{" "}
          {data.recommendations?.spirit
            .map((r: any) => r.teamName)
            .join(", ") || "Awaiting complete assessments"}
        </p>
        <p className="conduct-muted">{data.uiCopy.spirit}</p>
        <button
          disabled={busy}
          className="btn-builder-white"
          onClick={() =>
            void run(async () => {
              const response = await fetch(
                `${apiBase}/api/admin/conduct/export`,
                { headers },
              );
              if (!response.ok) throw Error("Export denied");
              const url = URL.createObjectURL(await response.blob());
              const a = document.createElement("a");
              a.href = url;
              a.download = "confidential-conduct.csv";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            })
          }
        >
          Export confidential CSV
        </button>
      </section>
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-individuals"
        aria-labelledby="conduct-tab-individuals"
        hidden={tab !== "individuals"}
      >
        <h3>Individual recognition scores</h3>
        <p>{data.uiCopy.recognition}</p>
        {data.individuals.map((p: any) => (
          <div className="conduct-suggestion" key={p.id}>
            <strong>{p.name}</strong>
            <p>
              {p.score?.total?.toFixed(2) ?? "Not assessed"} ·{" "}
              {p.score?.complete ? "Complete" : "Incomplete"}
            </p>
          </div>
        ))}
        {!data.individuals.length && <p>No participant records available.</p>}
        <h4>Recommendations</h4>
        <p>
          {data.recommendations?.individual
            .map((p: any) => p.name)
            .join(", ") || "Awaiting complete individual assessments"}
        </p>
      </section>
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-rubric"
        aria-labelledby="conduct-tab-rubric"
        hidden={tab !== "rubric"}
      >
        <h3>Scoring setup</h3>
        <p>
          {data.settings.locked
            ? "Scoring rules are locked. Existing scores keep the rules they were recorded under. An admin can reopen setup with an audit reason."
            : data.uiCopy.rubric}
        </p>
        {data.settings.locked && data.canUnlockRubric && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError("");
              setRubricConfirmation("unlock");
            }}
          >
            <h4>Reopen scoring setup</h4>
            <p>
              Explain why the rules need to change. Existing scores keep their
              original criteria and rounds. Scoring pauses until the updated
              rules are saved and locked again.
            </p>
            {field(
              "Unlock reason",
              <textarea
                required
                minLength={10}
                maxLength={2000}
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
              />,
            )}
            <button type="submit" className="btn-builder-white" disabled={busy}>
              Reopen setup and pause scoring
            </button>
          </form>
        )}
        <div
          className="conduct-rubric-nav"
          role="tablist"
          aria-label="Rubric editor sections"
        >
            {[
              ["overview", "Summary"],
              ["rounds", `Rounds (${draft.rounds.length})`],
              ["criteria", `Scoring items (${draft.items.length})`],
              ["reasons", `Deduction reasons (${draft.reasons.length})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={rubricSection === id}
                onClick={() => setRubricSection(id)}
              >
                {label}
              </button>
            ))}
        </div>
        <fieldset disabled={busy || data.settings.locked}>
          {rubricSection === "overview" && (
            <div className="conduct-rubric-section">
              <h4>Configuration overview</h4>
              {field(
                "Influence of conduct in this private preview (0–1)",
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  value={draft.weight}
                  onChange={(e) =>
                    setDraft({ ...draft, weight: Number(e.target.value) })
                  }
                />,
              )}
              <div className="conduct-rubric-summary">
                <div><strong>{draft.rounds.length}</strong><span>Rounds</span></div>
                <div><strong>{draft.items.length}</strong><span>Criteria</span></div>
                <div><strong>{draft.reasons.length}</strong><span>Reason codes</span></div>
              </div>
              <p className="conduct-muted">
                Edit one part at a time. Save the scoring rules when finished,
                then lock them to allow score entry.
              </p>
            </div>
          )}
          {rubricSection === "rounds" && (
            <div className="conduct-rubric-section">
          <h4>Assessment rounds</h4>
          {draft.rounds.map((r: any, index: number) => (
            <div className="conduct-grid" key={index}>
              {field(
                "Round ID",
                <input
                  value={r.id}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      rounds: draft.rounds.map((x: any, i: number) =>
                        i === index ? { ...x, id: e.target.value } : x,
                      ),
                    })
                  }
                />,
              )}
              {field(
                "Round label",
                <input
                  value={r.label}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      rounds: draft.rounds.map((x: any, i: number) =>
                        i === index ? { ...x, label: e.target.value } : x,
                      ),
                    })
                  }
                />,
              )}
            </div>
          ))}
          <button
            type="button"
            className="btn-builder-white"
            onClick={() =>
              setDraft({
                ...draft,
                rounds: [
                  ...draft.rounds,
                  {
                    id: `round-${draft.rounds.length + 1}`,
                    label: "Custom round",
                  },
                ],
              })
            }
          >
            Add custom round
          </button>
            </div>
          )}
          {rubricSection === "criteria" && (
            <div className="conduct-rubric-section">
          <h4>Criteria allocations</h4>
          <div className="conduct-profile-switch" aria-label="Criterion profile">
            {["detailed", "simple", "individual"].map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={rubricProfile === value}
                onClick={() => setRubricProfile(value)}
              >
                {profileLabels[value]} ({draft.items.filter((item: any) => item.profile === value).length})
              </button>
            ))}
          </div>
          <p className="conduct-muted">
            Select a criterion to expand its allocation, rounds and automation
            settings.
          </p>
          {draft.items.map((i: any, index: number) => {
            if (i.profile !== rubricProfile) return null;
            const update = (key: string, value: unknown) =>
              setDraft({
                ...draft,
                items: draft.items.map((x: any, n: number) =>
                  n === index
                    ? (() => {
                        const next = { ...x, [key]: value };
                        const simpleBehaviour =
                          next.profile === "simple" &&
                          next.category === "Behaviour and respect";
                        return {
                          ...next,
                          ...(simpleBehaviour
                            ? { mode: "deduct", max: 10, incident_deduction: 2 }
                            : { incident_deduction: undefined }),
                        };
                      })()
                    : x,
                ),
              });
            return (
              <details className="conduct-rubric-item" key={index}>
                <summary>
                  <span>
                    <strong>{i.label || "Untitled criterion"}</strong>
                    <small>
                      {i.category} · {profileLabels[i.profile] || i.profile}
                    </small>
                  </span>
                  <span className="conduct-rubric-meta">
                    {i.max} pts ·{" "}
                    {(i.rounds_expected || [draft.rounds[0]?.id]).length}{" "}
                    {(i.rounds_expected || [draft.rounds[0]?.id]).length === 1
                      ? "round"
                      : "rounds"}
                  </span>
                </summary>
                <div className="conduct-grid">
                  {field(
                    "Item ID",
                    <input
                      value={i.id}
                      onChange={(e) => update("id", e.target.value)}
                    />,
                  )}
                  {field(
                    "Criterion name",
                    <input
                      value={i.label}
                      onChange={(e) => update("label", e.target.value)}
                    />,
                  )}
                  {field(
                    "Category",
                    <select
                      value={i.category}
                      onChange={(e) => update("category", e.target.value)}
                    >
                      {categories.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>,
                  )}
                  {field(
                    "Score type",
                    <select
                      value={i.profile}
                      onChange={(e) => update("profile", e.target.value)}
                    >
                      <option value="detailed">Full team review</option>
                      <option value="simple">Quick team review</option>
                      <option value="individual">Individual recognition</option>
                    </select>,
                  )}
                  {field(
                    "How are points recorded?",
                    <select
                      value={i.mode}
                      onChange={(e) => update("mode", e.target.value)}
                    >
                      {Object.entries(modeLabels).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>,
                  )}
                  {field(
                    i.mode === "deduct" ? "Starting points" : "Maximum points",
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={i.max}
                      onChange={(e) => update("max", Number(e.target.value))}
                    />,
                  )}
                  {field(
                    "Automatic suggestion",
                    <select
                      value={i.trigger}
                      onChange={(e) => update("trigger", e.target.value)}
                    >
                      {[
                        "manual",
                        "submission_deadline",
                        "opening_attendance",
                      ].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>,
                  )}
                  {i.trigger !== "manual" &&
                    field(
                      "Deadline (UTC ISO timestamp)",
                      <input
                        placeholder="2026-12-19T09:00:00Z"
                        value={i.triggerAt || ""}
                        onChange={(e) => update("triggerAt", e.target.value)}
                      />,
                    )}
                  {field(
                    "Expected rounds",
                    <div>
                      {draft.rounds.map((round: any) => (
                        <label key={round.id} className="conduct-check">
                          <input
                            type="checkbox"
                            checked={(
                              i.rounds_expected || [draft.rounds[0]?.id]
                            ).includes(round.id)}
                            onChange={(e) =>
                              update(
                                "rounds_expected",
                                e.target.checked
                                  ? [
                                      ...new Set([
                                        ...(i.rounds_expected || [
                                          draft.rounds[0]?.id,
                                        ]),
                                        round.id,
                                      ]),
                                    ]
                                  : (
                                      i.rounds_expected || [draft.rounds[0]?.id]
                                    ).filter((id: string) => id !== round.id),
                              )
                            }
                          />{" "}
                          {round.label}
                        </label>
                      ))}
                    </div>,
                  )}
                  {i.profile === "simple" &&
                    i.category === "Behaviour and respect" && (
                      <p className="conduct-muted">
                        Behaviour starts at 10 points. Record each incident separately. Each one deducts 2 points and requires a reason and observation.
                      </p>
                    )}
                  {i.trigger !== "manual" &&
                    field(
                      "Automatic reason code",
                      <select
                        value={i.automaticReasonCode || ""}
                        onChange={(e) =>
                          update("automaticReasonCode", e.target.value)
                        }
                      >
                        <option value="">Choose reason code</option>
                        {draft.reasons.map((r: any) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>,
                    )}
                </div>
                <button
                  type="button"
                  className="btn-builder-white"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      items: draft.items.filter(
                        (_: any, n: number) => n !== index,
                      ),
                    })
                  }
                >
                  Remove item
                </button>
              </details>
            );
          })}
          <button
            type="button"
            className="btn-builder-white"
            onClick={() =>
              setDraft({
                ...draft,
                items: [
                  ...draft.items,
                  {
                    id: `item-${draft.items.length + 1}`,
                    label: "",
                    category: categories[0],
                    profile: rubricProfile,
                    mode: "award",
                    max: 0,
                    trigger: "manual",
                    rounds_expected: [draft.rounds[0]?.id],
                  },
                ],
              })
            }
          >
            Add criterion
          </button>
            </div>
          )}
          {rubricSection === "reasons" && (
            <div className="conduct-rubric-section">
          <h4>Deduction reason codes</h4>
          {draft.reasons.map((r: any, index: number) => (
            <div className="conduct-grid" key={index}>
              {field(
                "Code",
                <input
                  value={r.id}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      reasons: draft.reasons.map((x: any, n: number) =>
                        n === index ? { ...x, id: e.target.value } : x,
                      ),
                    })
                  }
                />,
              )}
              {field(
                "Description",
                <input
                  value={r.label}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      reasons: draft.reasons.map((x: any, n: number) =>
                        n === index ? { ...x, label: e.target.value } : x,
                      ),
                    })
                  }
                />,
              )}
            </div>
          ))}
          <button
            type="button"
            className="btn-builder-white"
            onClick={() =>
              setDraft({
                ...draft,
                reasons: [
                  ...draft.reasons,
                  { id: `reason-${draft.reasons.length + 1}`, label: "" },
                ],
              })
            }
          >
            Add reason code
          </button>
            </div>
          )}
          <div className="conduct-actions">
            <button
              className="btn-builder-orange"
              onClick={() =>
                void run(async () => {
                  await request("", {
                    action: "configure",
                    revision: data.settings.revision,
                    payload: draft,
                  });
                  await load();
                  setNotice("Scoring setup saved. Review it, then lock it before recording scores.");
                })
              }
            >
              Save scoring setup
            </button>
            {data.settings.config && (
              <button
                className="btn-builder-white"
                onClick={() => {
                  setError("");
                  setRubricConfirmation("lock");
                }}
              >
                Lock scoring setup
              </button>
            )}
          </div>
        </fieldset>
      </section>
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-history"
        aria-labelledby="conduct-tab-history"
        hidden={tab !== "history"}
      >
        <h3>Score history & corrections</h3>
        <p>
          Corrections require a reason and create a replacement. Original marks
          remain in the audit trail.
        </p>
        {[...data.marks].reverse().map((m: any) => (
          <article className="conduct-suggestion" key={m.id}>
            <strong>
              {data.teams.find((t: any) => t.id === m.team_id)?.team_name} ·{" "}
              {config?.items.find((i: any) => i.id === m.item_id)?.label}
            </strong>
            <p>
              {m.points} points · {m.round_id} ·{" "}
              {m.voided_at ? "Voided" : "Active"}
            </p>
            <p>{m.note}</p>
            <p className="conduct-muted">
              {m.actor} ·{" "}
              {new Date(m.created_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </p>
            {m.void_reason && <p>Correction: {m.void_reason}</p>}
            {!m.voided_at && (
              <button
                className="btn-builder-white"
                disabled={busy}
                onClick={() => {
                  setCorrection(m);
                  setTeam(m.team_id);
                  setParticipant(m.participant_id || "");
                  setItem(m.item_id);
                  const criterion = config?.items.find((i: any) => i.id === m.item_id);
                  setEvaluationProfile(criterion?.profile || "detailed");
                  setScoreAction(criterion?.mode === "deduct" ? "deduct" : "award");
                  setRound(m.round_id);
                  setPoints(m.points);
                  setIncidentKey(m.incident_key || "");
                  setNote(m.note);
                  setReason(m.reason_code || "");
                  setCorrectionReason("");
                  setTab("evaluate");
                }}
              >
                Correct mark
              </button>
            )}
          </article>
        ))}
        {!data.marks.length && <p>No marks recorded.</p>}
        <details>
          <summary>Configuration & mark audit ({data.audit.length})</summary>
          {data.audit.map((a: any) => (
            <p key={a.id}>
              {a.action} · {a.actor} ·{" "}
              {new Date(a.created_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </p>
          ))}
        </details>
      </section>
      <section
        className="conduct-card"
        role="tabpanel"
        id="conduct-panel-preview"
        aria-labelledby="conduct-tab-preview"
        hidden={tab !== "preview"}
      >
        <h3>Estimated combined score · Read only</h3>
        <p>{data.uiCopy.preview}</p>
        {field(
          "Preview profile",
          <select value={profile} onChange={(e) => setProfile(e.target.value)}>
            <option value="detailed">Full team review</option>
            <option value="simple">Quick team review</option>
          </select>,
        )}
        <button
          className="btn-builder-white"
          disabled={busy}
          onClick={() =>
            void run(async () =>
              setPreview(await request(`/preview?profile=${profile}`)),
            )
          }
        >
          Load preview
        </button>
        {preview && (
          <>
            <p>
            Score type: {profileLabels[preview.profile] || preview.profile} · Conduct influence: {preview.weight ?? 0}
            </p>
            {preview.rows.map((r: any) => (
              <div className="conduct-suggestion" key={r.teamId}>
                <strong>{r.teamName}</strong>
                <p>
                  Technical: {Number(r.technical).toFixed(2)} · Conduct:{" "}
                  {r.conduct?.toFixed(2) ?? "Not assessed"} · Preview:{" "}
                  {r.preview?.toFixed(2) ?? "Awaiting complete assessment"}
                </p>
              </div>
            ))}
            {!preview.rows.length && <p>No final jury scores available.</p>}
          </>
        )}
      </section>
      {rubricConfirmation && (
        <ConfirmActionDialog
          title={rubricConfirmation === "lock" ? "Lock scoring setup?" : "Reopen scoring setup?"}
          description={rubricConfirmation === "lock"
            ? "Scoring becomes available after locking. Reopening requires an admin reason and creates an audit entry."
            : "New scores pause. Your reason and the current rules are recorded in the audit history."}
          confirmLabel={rubricConfirmation === "lock" ? "Lock scoring setup" : "Reopen scoring setup"}
          busy={busy}
          error={error}
          onClose={() => { setRubricConfirmation(null); setError(""); }}
          onConfirm={() => void run(async () => {
            const unlocking = rubricConfirmation === "unlock";
            if (unlocking) {
              await request("/unlock", { revision: data.settings.revision, reason: unlockReason });
              setUnlockReason("");
            } else {
              await request("", { action: "lock", revision: data.settings.revision, payload: {} });
            }
            setRubricConfirmation(null);
            await load();
            setNotice(unlocking
              ? "Rubric unlocked with audit history. Marking is paused until relocked."
              : "Scoring setup locked. You can now record scores.");
          })}
        />
      )}
    </div>
  );
}
