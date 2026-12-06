import DashboardLoader from '../../DashboardLoader';
import { useEffect, useState } from "react";
import "../../../../styles/jury-workflow.css";

type Round = {
  id: string;
  kind: string;
  status: string;
  min_reviews: number;
  judge_ids: string[];
  allow_generalists: boolean;
};
type Row = {
  teamId: string;
  teamName: string;
  evaluationsCount: number;
  finalJuryScore: number;
  warnings: string[];
};
type Ranking = {
  leaderboard: Row[];
  readinessForPodiumLock: { isReady: boolean; blockers: string[] };
};
type CloseReview = {
  roundId: string;
  teams: {
    teamId: string;
    teamName: string;
    completedCount: number;
    requiredCount: number;
    missingJudges: { id: string; name: string }[];
  }[];
};
type Workflow = {
  closeReview?: CloseReview | null;
  feedbackReleased: boolean;
  rounds: Round[];
  finalistIds: string[];
  floor: Ranking;
  final: Ranking;
  legacy: Ranking;
  judges: { id: string; fullName: string; email: string; expertiseDomains: string[] }[];
  prizes: {
    id: string;
    title?: string;
    name?: string;
    rank_or_title?: string;
    category?: string;
  }[];
  events: { id: string; action: string; reason: string; created_at: string }[];
  podiumLock: {
    is_published: boolean;
    prize_mappings: { teamId: string; rank: number; prizeId: string }[];
    decision_reason?: string;
  } | null;
};
function RoundCloseReview({ review, round }: { review?: CloseReview | null; round: Round }) {
  if (review?.roundId !== round.id) {
    return <p>Refresh the workflow to check outstanding scorecards before closing.</p>;
  }
  if (!review.teams.length) return <p>All required and assigned scorecards are submitted.</p>;
  return (
    <details className="jury-guide" open>
      <summary>{review.teams.length} {review.teams.length === 1 ? 'team has' : 'teams have'} outstanding scorecards</summary>
      <p>Closing ends scoring. Check the outstanding reviews before you continue.</p>
      <ul>
        {review.teams.map((team) => (
          <li key={team.teamId}>
            <strong>{team.teamName}</strong>
            {' · '}{team.completedCount} submitted, {team.requiredCount} required
            {team.missingJudges.length > 0 && (
              <span> · Waiting for {team.missingJudges.map((judge) => judge.name).join(', ')}</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function AdminJuryWorkflow({
  apiBase,
  token,
  initialTab = "floor",
}: {
  apiBase: string;
  token: string;
  initialTab?: "floor" | "winners";
}) {
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [data, setData] = useState<Workflow | null>(null);
  const [session, setSession] = useState<any>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [panel, setPanel] = useState<string[]>([]);
  const [minReviews, setMinReviews] = useState(2);
  const [generalists, setGeneralists] = useState(false);
  const [shortlistCount, setShortlistCount] = useState(10);
  const [winners, setWinners] = useState<
    { teamId: string; rank: number; prizeId: string }[]
  >([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const busy = saving || needsRefresh;
  const [loading, setLoading] = useState(true);
  const [judgeDomainDrafts, setJudgeDomainDrafts] = useState<Record<string, string>>({});
  const [savingJudgeId, setSavingJudgeId] = useState<string | null>(null);
  async function request(path: string, body?: unknown, signal?: AbortSignal) {
    const response = await fetch(`${apiBase}/api/admin/${path}`, {
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    if (!response.ok || !result.success)
      throw new Error(result.error || "Jury request failed.");
    return result;
  }
  async function load(signal?: AbortSignal, reset = false) {
    const [result, current] = await Promise.all([
      request("jury-workflow", undefined, signal),
      request("deliberation/current", undefined, signal),
    ]);
    if (signal?.aborted) return;
    setData(result);
    setSession(current.session);
    setNeedsRefresh(false);
    if (reset || !data) {
      setSelected(result.finalistIds);
      setPanel(
        result.rounds.find((r: Round) => r.kind === "final")?.judge_ids || [],
      );
      setGeneralists(
        Boolean(
          result.rounds.find((r: Round) => r.kind === "final")
            ?.allow_generalists,
        ),
      );
      setWinners(
        result.podiumLock?.prize_mappings ||
          result.final.leaderboard.slice(0, 3).map((row: Row, i: number) => ({
            teamId: row.teamId,
            rank: i + 1,
            prizeId: "",
          })),
      );
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    load(controller.signal, true)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [apiBase, token]);
  async function refreshAfterDecision(reset = false) {
    setNeedsRefresh(true);
    try {
      await load(undefined, reset);
    } catch {
      setError("The decision was saved, but the workflow could not refresh. Refresh before making another change.");
    }
  }

  async function act(action: string, payload: Record<string, unknown> = {}) {
    if (busy) return;
    if (reason.trim().length < 5) {
      setError(
        "Add a short decision reason before continuing (at least five characters).",
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("jury-workflow/action", {
        action,
        reason: reason.trim(),
        ...payload,
      });
      setNotice("Decision saved.");
      setReason("");
      await refreshAfterDecision(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save decision.");
    } finally {
      setBusy(false);
    }
  }
  async function saveJudgeExpertise(judgeId: string) {
    if (!data || busy || savingJudgeId) return;
    const judge = data.judges.find((item) => item.id === judgeId);
    if (!judge) return;
    const domains = Array.from(new Set(
      (judgeDomainDrafts[judgeId] ?? judge.expertiseDomains.join(","))
        .split(",")
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean),
    ));
    setSavingJudgeId(judgeId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/admin/judges/${encodeURIComponent(judgeId)}/expertise`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ domains }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Unable to update judge expertise.");
      setData((current) => current ? {
        ...current,
        judges: current.judges.map((item) => item.id === judgeId ? { ...item, expertiseDomains: domains } : item),
      } : current);
      setJudgeDomainDrafts((current) => ({ ...current, [judgeId]: domains.join(", ") }));
      setNotice(domains.length ? `Expertise domains saved for ${judge.fullName}.` : `Expertise domains cleared for ${judge.fullName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update judge expertise.");
    } finally {
      setSavingJudgeId(null);
    }
  }
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  if (!data)
    return (
      <div className="jury-workflow">
        {error ? (
          <p role="alert">
            {error}{" "}
            <button
              onClick={() => {
                setError("");
                setLoading(true);
                load(undefined, true)
                  .catch((err) => setError(err.message))
                  .finally(() => setLoading(false));
              }}
            >
              Retry
            </button>
          </p>
        ) : (
          <DashboardLoader>Loading jury workflow…</DashboardLoader>
        )}
      </div>
    );
  const floor = data.rounds.find((r) => r.kind === "floor")!;
  const final = data.rounds.find((r) => r.kind === "final")!;
  const locked = Boolean(data.podiumLock);
  const finalEligible = data.final.leaderboard;
  const reviewBlockers = data.final.readinessForPodiumLock.blockers.filter(
    (b) => !b.startsWith("Unresolved tie"),
  );
  return (
    <div className="jury-workflow">
      <div className="jury-intro">
        <div>
          <p>
            Floor marks select finalists. Fresh final-jury marks decide the
            winners. Audience voting remains separate.
          </p>
        </div>
        <button
          className="btn-builder-white"
          disabled={saving || loading}
          onClick={async () => {
            setLoading(true);
            setError("");
            try {
              await load(undefined, needsRefresh);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Refresh failed.");
            } finally {
              setLoading(false);
            }
          }}
        >
          {loading ? "Refreshing…" : "Refresh workflow"}
        </button>
      </div>
      <details className="jury-guide jury-expertise-manager">
        <summary>Assign judge expertise domains ({data.judges.length} judges)</summary>
        <p>Enter comma-separated domains that match squad domain tags. Judges are matched to squads by these domains. Save an empty field to clear an assignment.</p>
        {!data.judges.length ? (
          <p>No judge accounts are available yet.</p>
        ) : (
          <div className="jury-expertise-list">
            {data.judges.map((judge) => (
              <div className="jury-expertise-row" key={judge.id}>
                <div className="jury-expertise-identity">
                  <strong>{judge.fullName}</strong>
                  <span>{judge.email}</span>
                </div>
                <label>
                  Expertise domains
                  <input
                    type="text"
                    value={judgeDomainDrafts[judge.id] ?? judge.expertiseDomains.join(", ")}
                    onChange={(event) => setJudgeDomainDrafts((current) => ({ ...current, [judge.id]: event.target.value }))}
                    placeholder="e.g. healthcare, robotics, agriculture"
                    aria-label={`Expertise domains for ${judge.fullName}`}
                  />
                </label>
                <button
                  type="button"
                  className="btn-builder-orange"
                  disabled={savingJudgeId !== null}
                  onClick={() => saveJudgeExpertise(judge.id)}
                >
                  {savingJudgeId === judge.id ? "Saving…" : "Save domains"}
                </button>
              </div>
            ))}
          </div>
        )}
      </details>
      <ol className="jury-progress" aria-label="Competition steps">
        {[
          "Floor evaluation",
          "Confirm finalists",
          "Final jury",
          "Lock winners",
          "Publish results",
        ].map((step, i) => (
          <li
            key={step}
            className={
              (i === 0 && floor.status === "closed") ||
              (i === 1 && data.finalistIds.length > 0) ||
              (i === 2 && final.status === "closed") ||
              (i === 3 && locked) ||
              (i === 4 && data.podiumLock?.is_published)
                ? "complete"
                : ""
            }
          >
            <span>{i + 1}</span>
            {step}
          </li>
        ))}
      </ol>
      <div className="dashboard-tab-row jury-tabs" role="tablist" aria-label="Jury workflow sections">
        {[
          ["floor", "Floor & finalists"],
          ["final", "Final jury"],
          ["winners", "Winners & publishing"],
          ["history", "History & guide"],
        ].map(([id, label], index, tabs) => (
          <button
            key={id}
            id={`jury-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            aria-controls={`jury-panel-${id}`}
            tabIndex={activeTab === id ? 0 : -1}
            onClick={() => setActiveTab(id)}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
              else if (event.key === "ArrowLeft") next = (index + tabs.length - 1) % tabs.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = tabs.length - 1;
              else return;
              event.preventDefault();
              setActiveTab(tabs[next][0]);
              document.getElementById(`jury-tab-${tabs[next][0]}`)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {notice && (
        <p className="jury-success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="jury-error" role="alert">
          {error}
        </p>
      )}
      {activeTab !== "history" && !data.podiumLock?.is_published && (
        <label className="jury-reason">
          Decision reason{" "}
          <textarea
            value={reason}
            maxLength={2000}
            rows={2}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why are you making this change? Required for every round, shortlist, or winner decision."
          />
          <small>
            This explanation is saved in the decision history. Complete it
            before using an action below.
          </small>
        </label>
      )}
      <section className="jury-card" id="jury-panel-floor" role="tabpanel" aria-labelledby="jury-tab-floor" tabIndex={0} hidden={activeTab !== "floor"}>
        <header>
          <h3>1. Floor evaluation</h3>
          <span className={`jury-state ${floor.status}`}>{floor.status}</span>
        </header>
        <p>
          Judges visit their assigned teams. These scores choose the shortlist
          and never contribute to final winner scores.
        </p>
        {floor.status === "pending" && !locked && (
          <div className="jury-actions">
            <label>
              Reviews required per team
              <input
                type="number"
                min={2}
                max={10}
                value={minReviews}
                onChange={(e) => setMinReviews(Number(e.target.value))}
              />
            </label>
            <button
              className="btn-builder-orange"
              disabled={busy}
              onClick={() => act("open", { kind: "floor", minReviews })}
            >
              Open floor evaluation
            </button>
          </div>
        )}
        {floor.status === "open" && (
          <>
            <RoundCloseReview review={data.closeReview} round={floor} />
            <button
              className="btn-builder-white"
              disabled={busy}
              onClick={() => act("close", { kind: "floor" })}
            >
              Close floor evaluation
            </button>
          </>
        )}
        {floor.status === "closed" && final.status === "pending" && !locked && (
          <button
            className="btn-builder-white"
            disabled={busy}
            onClick={() => act("reopen", { kind: "floor" })}
          >
            Reopen floor evaluation
          </button>
        )}
        <p className="jury-muted">
          {floor.min_reviews} submitted reviews required per team.
        </p>
        <div className="jury-table-wrap">
          <table>
            <caption>Floor results and finalist selection</caption>
            <thead>
              <tr>
                <th>Advance</th>
                <th>Team</th>
                <th>Reviews</th>
                <th>Floor score /100</th>
              </tr>
            </thead>
            <tbody>
              {data.floor.leaderboard.map((row) => (
                <tr key={row.teamId}>
                  <td>
                    <input
                      aria-label={`Advance ${row.teamName}`}
                      type="checkbox"
                      checked={selected.includes(row.teamId)}
                      disabled={
                        busy ||
                        floor.status !== "closed" ||
                        final.status !== "pending" ||
                        locked ||
                        row.evaluationsCount < floor.min_reviews
                      }
                      onChange={() => setSelected(toggle(selected, row.teamId))}
                    />
                  </td>
                  <th scope="row">{row.teamName}</th>
                  <td>
                    {row.evaluationsCount}/{floor.min_reviews}
                  </td>
                  <td>
                    {row.evaluationsCount ? row.finalJuryScore.toFixed(2) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.floor.leaderboard.length && (
          <p>No eligible teams registered yet.</p>
        )}
        {floor.status === "closed" && final.status === "pending" && !locked && (
          <div className="jury-actions">
            <label>
              Suggested finalist count
              <input
                type="number"
                min={3}
                max={1000}
                value={shortlistCount}
                onChange={(e) => setShortlistCount(Number(e.target.value))}
              />
            </label>
            <button
              className="btn-builder-white"
              disabled={busy}
              onClick={() =>
                setSelected(
                  data.floor.leaderboard
                    .filter((r) => r.evaluationsCount >= floor.min_reviews)
                    .slice(0, shortlistCount)
                    .map((r) => r.teamId),
                )
              }
            >
              Select top eligible teams
            </button>
            <button
              className="btn-builder-orange"
              disabled={busy || selected.length < 3}
              onClick={() => act("finalists", { teamIds: selected })}
            >
              Confirm {selected.length} finalists
            </button>
          </div>
        )}
        <p className="jury-muted">
          {data.finalistIds.length} finalists confirmed. At least three are
          required for a three-place podium.
        </p>
      </section>
      <section className="jury-card" id="jury-panel-final" role="tabpanel" aria-labelledby="jury-tab-final" tabIndex={0} hidden={activeTab !== "final"}>
        <header>
          <h3>2. Final jury</h3>
          <span className={`jury-state ${final.status}`}>{final.status}</span>
        </header>
        <p>
          One shared panel scores every finalist using new scorecards. Each
          criterion is out of 25; submitted totals are averaged out of 100.
        </p>
        {final.status === "pending" && !locked && (
          <>
            <div className="jury-panel-list">
              {data.judges.map((j) => (
                <label key={j.id}>
                  <input
                    type="checkbox"
                    checked={panel.includes(j.id)}
                    onChange={() => setPanel(toggle(panel, j.id))}
                  />{" "}
                  <span>
                    {j.fullName}
                    <small>
                      {j.expertiseDomains.join(", ") ||
                        "No expertise domains set"}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {!data.judges.length && (
              <p>Add judge accounts before opening the final.</p>
            )}
            <label className="jury-check">
              <input
                type="checkbox"
                checked={generalists}
                onChange={(e) => setGeneralists(e.target.checked)}
              />
              Allow shared-panel generalist reviews to qualify for awards
            </label>
            <p className="jury-muted">
              Enable this deliberately when the final panel evaluates projects
              outside its domain expertise. Otherwise each finalist needs the
              required number of domain-expert reviews.
            </p>
            <div className="jury-actions">
              <label>
                Minimum qualifying reviews
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={minReviews}
                  onChange={(e) => setMinReviews(Number(e.target.value))}
                />
              </label>
              <button
                className="btn-builder-orange"
                disabled={
                  busy ||
                  floor.status !== "closed" ||
                  data.finalistIds.length < 3 ||
                  panel.length < minReviews
                }
                onClick={() =>
                  act("open", {
                    kind: "final",
                    judgeIds: panel,
                    minReviews,
                    allowGeneralists: generalists,
                  })
                }
              >
                Open final jury
              </button>
            </div>
          </>
        )}
        {final.status === "open" && (
          <>
            <RoundCloseReview review={data.closeReview} round={final} />
            <button
              className="btn-builder-white"
              disabled={busy}
              onClick={() => act("close", { kind: "final" })}
            >
              Close final jury
            </button>
          </>
        )}
        {final.status === "closed" && !session && !locked && (
          <button
            className="btn-builder-white"
            disabled={busy}
            onClick={() => act("reopen", { kind: "final" })}
          >
            Reopen final jury
          </button>
        )}
        <div className="jury-table-wrap">
          <table>
            <caption>Final-round ranking only</caption>
            <thead>
              <tr>
                <th>Team</th>
                <th>Reviews</th>
                <th>Final score /100</th>
              </tr>
            </thead>
            <tbody>
              {finalEligible.map((row) => (
                <tr key={row.teamId}>
                  <th scope="row">{row.teamName}</th>
                  <td>
                    {row.evaluationsCount}/{final.min_reviews}
                  </td>
                  <td>
                    {row.evaluationsCount ? row.finalJuryScore.toFixed(2) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {final.status === "closed" && !locked && (
          <>
            {data.final.readinessForPodiumLock.blockers.length > 0 && (
              <div className="jury-warning">
                <strong>Before confirming winners</strong>
                <ul>
                  {data.final.readinessForPodiumLock.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            )}
            {!session && (
              <button
                className="btn-builder-white"
                disabled={busy || reviewBlockers.length > 0}
                onClick={async () => {
                  if (reason.trim().length < 5) {
                    setError("Record a reason before starting deliberation.");
                    return;
                  }
                  setBusy(true);
                  setError("");
                  try {
                    await request("deliberation/init", {
                      topSquadIds: finalEligible
                        .slice(0, 10)
                        .map((r) => r.teamId),
                      title: "Final Jury Deliberation",
                      reason,
                    });
                    setReason("");
                    setNotice("Deliberation started.");
                    await refreshAfterDecision(true);
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Could not start deliberation.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Start final deliberation
              </button>
            )}
          </>
        )}
        {session && (
          <div className="jury-deliberation">
            <h4>
              Deliberation ·{" "}
              {session.status === "certified"
                ? "Winners confirmed"
                : "Panel discussion"}
            </h4>
            <p>
              {session.votesCount || 0} recommendations recorded. Votes support
              discussion; they do not change score averages.
            </p>
            <ul>
              {(session.topSquads || []).map((row: any) => (
                <li key={row.id}>
                  {row.name}: {row.headToHeadVotes} recommendations
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section className="jury-card" id="jury-panel-winners" role="tabpanel" aria-labelledby="jury-tab-winners" tabIndex={0} hidden={activeTab !== "winners"}>
        <header>
          <h3>3. Confirm and announce winners</h3>
          <span className="jury-state">
            {data.podiumLock?.is_published
              ? "Published"
              : locked
                ? "Locked"
                : "Not confirmed"}
          </span>
        </header>
        {locked ? (
          <>
            <ol>
              {[...data.podiumLock!.prize_mappings]
                .sort((a, b) => a.rank - b.rank)
                .map((w) => (
                  <li key={w.rank}>
                    Rank {w.rank}:{" "}
                    {finalEligible.find((t) => t.teamId === w.teamId)
                      ?.teamName || w.teamId}
                  </li>
                ))}
            </ol>
            <p>{data.podiumLock?.decision_reason}</p>
            <p>
              Winners are locked. Scorecards and round decisions can no longer
              change.
            </p>
            {data.podiumLock?.is_published && (
              <a className="btn-builder-orange" href="#admin/credentials">Open Certificates</a>
            )}
            {data.podiumLock?.is_published && (
              <div className="jury-deliberation">
                <h4>Participant judge feedback</h4>
                <p>
                  {data.feedbackReleased
                    ? "Constructive judge feedback is available to the participating teams."
                    : "Results are public. Choose when to share constructive judge feedback with the teams."}
                </p>
                <button
                  className="btn-builder-white"
                  disabled={busy || data.feedbackReleased}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      await request("event/release-feedback", {});
                      setNotice(
                        "Judge feedback released to participating teams.",
                      );
                      await refreshAfterDecision();
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Could not release judge feedback.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {data.feedbackReleased
                    ? "Feedback released"
                    : "Release judge feedback"}
                </button>
              </div>
            )}
            {!data.podiumLock?.is_published && (
              <button
                className="btn-builder-orange"
                disabled={busy}
                onClick={() => act("publish")}
              >
                Publish official results
              </button>
            )}
          </>
        ) : (
          <>
            <p>
              Choose a team and prize for each place. Explain ties and any
              departure from the score ranking in the decision reason. Locking
              confirms winners; publishing announces them publicly.
            </p>
            {[1, 2, 3].map((rank) => {
              const winner = winners.find((w) => w.rank === rank) || {
                rank,
                teamId: "",
                prizeId: "",
              };
              const change = (key: "teamId" | "prizeId", value: string) =>
                setWinners((current) => [
                  ...current.filter((w) => w.rank !== rank),
                  { ...winner, [key]: value },
                ]);
              return (
                <div className="jury-winner" key={rank}>
                  <strong>Rank {rank}</strong>
                  <label>
                    Winning team
                    <select
                      value={winner.teamId}
                      onChange={(e) => change("teamId", e.target.value)}
                    >
                      <option value="">Choose finalist</option>
                      {finalEligible.map((row) => (
                        <option key={row.teamId} value={row.teamId}>
                          {row.teamName} · {row.finalJuryScore.toFixed(2)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Prize
                    <select
                      value={winner.prizeId}
                      onChange={(e) => change("prizeId", e.target.value)}
                    >
                      <option value="">Choose prize</option>
                      {data.prizes.map((prize) => (
                        <option key={prize.id} value={prize.id}>
                          {prize.rank_or_title ||
                            prize.title ||
                            prize.name ||
                            prize.category ||
                            prize.id}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              );
            })}
            <button
              className="btn-builder-orange"
              disabled={
                busy ||
                final.status !== "closed" ||
                reviewBlockers.length > 0 ||
                winners.length !== 3 ||
                winners.some((w) => !w.teamId || !w.prizeId)
              }
              onClick={() =>
                act("lock", {
                  winners,
                  ...(session ? { deliberationId: session.id } : {}),
                })
              }
            >
              {session
                ? "Certify deliberation and lock winners"
                : "Confirm and lock winners"}
            </button>
          </>
        )}
      </section>
      <div id="jury-panel-history" role="tabpanel" aria-labelledby="jury-tab-history" tabIndex={0} hidden={activeTab !== "history"} className="jury-history">
      <details className="jury-guide">
        <summary>How to run judging</summary>
        <ol>
          <li>
            Assign floor judges under Stages & Presentations → Table & Judge
            Matrix. Open floor evaluation below; each team needs at least the
            configured number of submitted reviews.
          </li>
          <li>
            Close floor evaluation, choose the finalists, and record your
            selection reason. Selecting fewer or different teams than the
            suggested shortlist is an organizer decision.
          </li>
          <li>
            Choose a shared panel for the final. Those judges see every finalist
            with a fresh scorecard. Every selected panel judge must evaluate
            every finalist.
          </li>
          <li>
            Close final judging. Optionally start deliberation to discuss close
            results and collect panel recommendations. Voting does not change
            score averages.
          </li>
          <li>
            Choose teams and prizes for ranks 1–3, explain your decision
            (including any tie or departure from ranking), and confirm the
            winners. If deliberation is active, the same action certifies it and
            locks the podium together.
          </li>
          <li>
            Publish results when ready for the public announcement. Judge
            feedback still needs a separate release.
          </li>
        </ol>
        <p>
          Closed rounds reject new marks and edits. Reopening requires a reason;
          reopening floor evaluation clears the shortlist. Floor cannot reopen
          after final judging begins. Final cannot reopen once deliberation
          starts or winners are locked.
        </p>
      </details>
      <details className="jury-guide">
        <summary>Legacy scorecards · preserved separately</summary>
        <p>
          Existing scorecards were preserved in a read-only legacy round. They
          are excluded from floor and final results because their original round
          cannot be safely inferred.
        </p>
        <ul>
          {data.legacy.leaderboard
            .filter((r) => r.evaluationsCount > 0)
            .map((r) => (
              <li key={r.teamId}>
                {r.teamName}: {r.finalJuryScore.toFixed(2)}/100 ·{" "}
                {r.evaluationsCount} submitted legacy reviews
              </li>
            ))}
        </ul>
      </details>
      <details className="jury-guide">
        <summary>Decision history</summary>
        <ol>
          {data.events.map((event) => (
            <li key={event.id}>
              <strong>{event.action}</strong> ·{" "}
              {new Date(event.created_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST<p>{event.reason}</p>
            </li>
          ))}
        </ol>
        {!data.events.length && <p>No round decisions recorded yet.</p>}
      </details>
      </div>
    </div>
  );
}
