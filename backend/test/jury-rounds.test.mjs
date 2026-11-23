import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/index.ts";
import { DatabaseService, mockStorage } from "../src/services/supabase.ts";

const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  EDITION_SLUG: "2026",
  ADMIN_API_TOKEN: "jury-workflow-admin-token-longer-than-32-characters",
};
const db = new DatabaseService(env);
const admin = {
  Authorization: `Bearer ${env.ADMIN_API_TOKEN}`,
  "Content-Type": "application/json",
};
const request = (path, body, headers = admin) =>
  app.request(
    path,
    {
      method: body ? "POST" : "GET",
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    env,
  );
const action = (action, payload = {}) =>
  request("/api/admin/jury-workflow/action", {
    action,
    reason: "Verified organizer decision",
    ...payload,
  });
const card = (roundId, teamId, score = 20) => ({
  roundId,
  teamId,
  status: "submitted",
  scoreInnovation: score,
  scoreFeasibility: score,
  scorePresentation: score,
  scoreImpact: score,
  feedbackStrengths: "Strong working prototype",
  feedbackImprovements: "Add automated integration tests",
  feedbackNextSteps: "Run a supervised user pilot",
});

test("Jury lifecycle separates rounds, restricts finalists and atomically confirms deliberation winners", async () => {
  for (const key of [
    "teams",
    "profiles",
    "evaluations",
    "staffAssignments",
    "podiumLocks",
    "juryDeliberations",
    "juryDeliberationVotes",
  ])
    mockStorage[key].length = 0;
  const teams = Array.from({ length: 4 }, (_, i) => ({
    id: crypto.randomUUID(),
    edition_slug: "2026",
    team_name: `Round team ${i}`,
    status: "confirmed",
    domain_tags: ["software"],
    captain_email: `captain${i}@test.example`,
  }));
  mockStorage.teams.push(...teams);
  const judges = Array.from({ length: 3 }, (_, i) => ({
    id: crypto.randomUUID(),
    full_name: `Judge ${i}`,
    email: `judge${i}@test.example`,
    role: "judge",
    expertise_domains: ["software"],
  }));
  mockStorage.profiles.push(...judges);
  for (const team of teams)
    for (const judge of judges.slice(0, 2))
      mockStorage.staffAssignments.push({
        team_id: team.id,
        staff_id: judge.id,
        assignment_type: "jury",
      });
  const judgeHeaders = (judge) => ({
    Authorization: `Bearer mock-jwt-${judge.id}`,
    "Content-Type": "application/json",
  });
  assert.equal(
    (
      await request(
        "/api/admin/jury-workflow",
        undefined,
        judgeHeaders(judges[0]),
      )
    ).status,
    403,
  );
  const initial = await (await request("/api/admin/jury-workflow")).json();
  const floor = initial.rounds.find((r) => r.kind === "floor");
  const final = initial.rounds.find((r) => r.kind === "final");
  assert.equal(floor.status, "pending");
  assert.equal(
    (
      await action("open", {
        kind: "final",
        judgeIds: judges.slice(0, 2).map((j) => j.id),
      })
    ).status,
    409,
  );
  assert.equal((await action("open", { kind: "floor" })).status, 200);
  const floorReview = (await (await request("/api/admin/jury-workflow")).json()).closeReview;
  assert.equal(floorReview.roundId, floor.id);
  assert.equal(floorReview.teams.length, 4);
  assert.equal(floorReview.teams[0].completedCount, 0);
  assert.equal(floorReview.teams[0].requiredCount, 2);
  assert.deepEqual(floorReview.teams[0].missingJudges.map((judge) => judge.id), judges.slice(0, 2).map((judge) => judge.id));
  assert.equal(
    (
      await request(
        "/api/judge/evaluate",
        card(final.id, teams[0].id),
        judgeHeaders(judges[0]),
      )
    ).status,
    409,
  );
  for (const [i, team] of teams.entries())
    for (const judge of judges.slice(0, 2))
      assert.equal(
        (
          await request(
            "/api/judge/evaluate",
            card(floor.id, team.id, 24 - i),
            judgeHeaders(judge),
          )
        ).status,
        200,
      );
  assert.equal((await action("close", { kind: "floor" })).status, 200);
  assert.equal(
    (
      await request(
        "/api/judge/evaluate",
        card(floor.id, teams[0].id),
        judgeHeaders(judges[0]),
      )
    ).status,
    409,
  );
  assert.equal(
    (await action("finalists", { teamIds: teams.slice(0, 3).map((t) => t.id) }))
      .status,
    200,
  );
  assert.equal(
    (
      await action("open", {
        kind: "final",
        judgeIds: judges.slice(0, 2).map((j) => j.id),
      })
    ).status,
    200,
  );
  const queue = await (
    await request("/api/judge/teams", undefined, judgeHeaders(judges[0]))
  ).json();
  assert.equal(queue.teams.length, 3);
  assert.equal(queue.round.id, final.id);
  assert.ok(queue.teams.every((t) => t.myEvaluation === null));
  const outsiders = await (
    await request("/api/judge/teams", undefined, judgeHeaders(judges[2]))
  ).json();
  assert.equal(outsiders.teams.length, 0);
  assert.equal(
    (
      await request(
        "/api/judge/evaluate",
        card(final.id, teams[3].id),
        judgeHeaders(judges[0]),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        "/api/judge/evaluate",
        card(floor.id, teams[0].id),
        judgeHeaders(judges[0]),
      )
    ).status,
    409,
  );
  // Closing early must not allow an incomplete deliberation to freeze judging.
  assert.equal((await action("close", { kind: "final" })).status, 200);
  assert.equal(
    (
      await request("/api/admin/deliberation/init", {
        topSquadIds: teams.slice(0, 3).map((t) => t.id),
      })
    ).status,
    400,
  );
  assert.equal(mockStorage.juryDeliberations.length, 0);
  assert.equal((await action("reopen", { kind: "final" })).status, 200);
  // Reverse the order deliberately: floor scores must have no effect on final winners.
  for (const [i, team] of teams.slice(0, 3).entries())
    for (const judge of judges.slice(0, 2))
      assert.equal(
        (
          await request(
            "/api/judge/evaluate",
            card(final.id, team.id, 18 + i),
            judgeHeaders(judge),
          )
        ).status,
        200,
      );
  const finalReview = (await (await request("/api/admin/jury-workflow")).json()).closeReview;
  assert.equal(finalReview.roundId, final.id);
  assert.deepEqual(finalReview.teams, []);
  const ranking = await db.getGlobalLeaderboard("2026");
  assert.equal(ranking.leaderboard[0].teamId, teams[2].id);
  assert.equal(ranking.leaderboard[0].finalJuryScore, 80);
  assert.equal(
    mockStorage.evaluations.filter(
      (e) => e.team_id === teams[0].id && e.judge_id === judges[0].id,
    ).length,
    2,
  );
  const corrected = { ...card(final.id, teams[0].id, 19) };
  assert.equal(
    (await request("/api/judge/evaluate", corrected, judgeHeaders(judges[0])))
      .status,
    409,
  );
  assert.equal(
    (
      await request(
        "/api/judge/evaluate",
        {
          ...corrected,
          correctionReason: "Verified an additional working feature",
        },
        judgeHeaders(judges[0]),
      )
    ).status,
    200,
  );
  assert.equal((mockStorage.evaluationCorrections || []).length, 1);
  assert.equal((await action("close", { kind: "final" })).status, 200);
  const begun = await request("/api/admin/deliberation/init", {
    topSquadIds: teams.slice(0, 3).map((t) => t.id),
    title: "Final discussion",
  });
  assert.equal(begun.status, 200);
  const session = (await begun.json()).session;
  const deliberationSummary = async (judge) => (
    await request("/api/judge/deliberation/current?summary=true", undefined, judgeHeaders(judge))
  ).json();
  assert.deepEqual((await deliberationSummary(judges[0])).session, { status: "active" });
  assert.equal((await deliberationSummary(judges[2])).session, null);
  const enriched = await db.getCurrentJuryDeliberation("2026");
  assert.equal(enriched.topSquads[0].metrics.innovation, 7.4);
  assert.equal(
    (
      await request(
        "/api/judge/deliberation/vote",
        {
          deliberationId: session.id,
          selectedSquadId: teams[0].id,
          rationale: "Verified live demonstration",
        },
        judgeHeaders(judges[2]),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        "/api/judge/deliberation/vote",
        {
          deliberationId: session.id,
          selectedSquadId: teams[0].id,
          rationale: "Verified live demonstration",
        },
        judgeHeaders(judges[0]),
      )
    ).status,
    200,
  );
  assert.equal((await action("reopen", { kind: "final" })).status, 409);
  const prizes = Array.from({ length: 3 }, (_, i) => ({
    id: crypto.randomUUID(),
    edition_slug: "2026",
    rank_or_title: `Place ${i + 1}`,
    category: "podium",
    is_active: true,
  }));
  mockStorage.prizes.push(...prizes);
  const winners = [teams[2], teams[1], teams[0]].map((team, i) => ({
    teamId: team.id,
    rank: i + 1,
    prizeId: prizes[i].id,
  }));
  assert.equal(
    (
      await action("lock", {
        winners: winners.map((w) => ({ ...w, rank: 1 })),
        deliberationId: session.id,
      })
    ).status,
    409,
  );
  assert.equal(mockStorage.podiumLocks.length, 0);
  assert.equal(
    (await action("lock", { winners, deliberationId: session.id })).status,
    200,
  );
  assert.equal(
    (await db.getCurrentJuryDeliberation("2026")).status,
    "certified",
  );
  assert.equal(mockStorage.podiumLocks[0].is_published, false);
  assert.equal((await db.getPublicOfficialResults("2026")).isPublished, false);
  assert.equal((await action("publish")).status, 200);
  assert.equal((await db.getPublicOfficialResults("2026")).winners.length, 3);
  assert.equal(
    (
      await request(
        "/api/judge/evaluate",
        { ...corrected, correctionReason: "Late correction after publication" },
        judgeHeaders(judges[0]),
      )
    ).status,
    403,
  );
  assert.equal((await action("reopen", { kind: "final" })).status, 409);
  const body = JSON.stringify(await db.getPublicOfficialResults("2026"));
  assert.equal(body.includes("Verified organizer decision"), false);
});
