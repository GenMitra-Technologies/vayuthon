import { mockStorage } from "../../src/services/supabase.ts";

// Fixtures for older feature-specific tests. Lifecycle transitions themselves
// are exercised through the API and real PostgreSQL in jury-rounds*.test.mjs.
export async function seedRoundFixture(
  db,
  {
    kind = "floor",
    teamIds = [],
    judgeIds = [],
    status = "open",
    allowGeneralists = true,
  } = {},
) {
  const state = await db.juryWorkflow().state("2026");
  const round = state.rounds.find((r) => r.kind === kind);
  for (const other of state.rounds)
    other.status =
      other.kind === kind
        ? status
        : other.kind === "legacy" || kind === "final"
          ? "closed"
          : "pending";
  Object.assign(round, {
    judge_ids: judgeIds,
    allow_generalists: allowGeneralists,
    min_reviews: 2,
  });
  if (kind === "final")
    mockStorage.juryFinalists = teamIds.map((team_id) => ({
      edition_slug: "2026",
      team_id,
    }));
  return round;
}
