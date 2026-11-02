import test from "node:test";
import assert from "node:assert/strict";
import {
  ConductService,
  CATEGORIES,
  configSchema,
  calculate,
  combined,
} from "../src/services/conduct.ts";
const team = "11111111-1111-4111-8111-111111111111",
  person = "22222222-2222-4222-8222-222222222222";
// Fixture allocations exercise the engine; these are not production rubric defaults.
import { fixture } from "./helpers/conduct-fixture.mjs";
const subjects = {
  teams: [{ id: team, edition_slug: "2026" }],
  participants: [{ id: person, team_id: team }],
};
async function setup() {
  const store = {};
  const service = new ConductService(null, store);
  await service.write("2026", "admin", "configure", fixture(), 0, subjects);
  await service.write("2026", "admin", "lock", {}, 1, subjects);
  return { service, store };
}
const input = (extra = {}) => ({
  id: crypto.randomUUID(),
  team_id: team,
  item_id: "detailed-0",
  round_id: "opening",
  points: 2,
  reason_code: "observed",
  note: "Arrived late",
  ...extra,
});
test("approved source allocation totals remain independently verifiable", () => {
  const detailed = [15, 15, 25, 15, 15, 10, 5];
  const simple = [10, 10, 10, 10, 10, 10];
  const individual = [5, 5, 5, 5];
  const bonus = [2, 3];
  assert.equal(detailed.reduce((sum, points) => sum + points, 0), 100);
  assert.equal(simple.reduce((sum, points) => sum + points, 0), 60);
  assert.equal(individual.reduce((sum, points) => sum + points, 0), 20);
  assert.equal(bonus.reduce((sum, points) => sum + points, 0), 5);
});
test("rubric enforces profile totals, categories, caps, unique rounds and reasons", () => {
  assert.equal(configSchema.safeParse(fixture()).success, true);
  for (const change of [
    (c) => c.items[0].max++,
    (c) => (c.items.at(-1).max = 6),
    (c) => c.rounds.push(c.rounds[0]),
    (c) => (c.items[0].category = "Appearance"),
    (c) => (c.items[0].trigger = "submission_deadline"),
  ]) {
    const c = fixture();
    change(c);
    assert.equal(configSchema.safeParse(c).success, false);
  }
});
test("unassessed never counts as zero or full score", () => {
  const score = calculate(fixture(), [], "detailed");
  assert.equal(score.total, null);
  assert.equal(score.complete, false);
});
for (const [profile, maximum] of [
  ["detailed", 100],
  ["simple", 60],
  ["individual", 20],
])
  test(`${profile} total and deduction-from-start use expected-round average`, () => {
    const c = fixture(),
      marks = c.items
        .filter((i) => i.profile === profile && i.mode !== "bonus")
        .flatMap((i) =>
          c.rounds.map((r) => ({
            ...input(),
            item_id: i.id,
            round_id: r.id,
            points: i.mode === "deduct" ? 0 : 20,
          })),
        );
    assert.equal(calculate(c, marks, profile).total, maximum);
    assert.equal(calculate(c, marks, profile).complete, true);
  });
test("bonus capped at five and missing bonus does not block completion", () => {
  const c = fixture();
  const marks = c.items
    .filter((i) => i.profile === "detailed")
    .flatMap((i) =>
      c.rounds.map((r) => ({
        ...input(),
        item_id: i.id,
        round_id: r.id,
        points: i.mode === "bonus" ? 5 : 0,
      })),
    );
  assert.equal(calculate(c, marks, "detailed").total, 105);
});
test("combined preview formula normalises simple and caps detailed bonus", () => {
  assert.equal(combined(80, 60, 60, 0.2), 84);
  assert.equal(combined(80, 105, 100, 0.2), 84);
  assert.equal(combined(80, 100, 100, 0), 80);
  assert.throws(() => combined(80, 60, 60, 2));
});
test("rubric lock prevents edit and stale revision rejects marks", async () => {
  const { service } = await setup();
  await assert.rejects(
    service.write("2026", "admin", "configure", fixture(), 2, subjects),
    /locked/,
  );
  await assert.rejects(
    service.write("2026", "admin", "mark", input(), 1, subjects),
    /changed/,
  );
});
test("scoring remains disabled until the restricted release flag is enabled", async () => {
  const store = {}, service = new ConductService(null, store, false);
  await service.write("2026", "admin", "configure", fixture(), 0, subjects);
  await service.write("2026", "admin", "lock", {}, 1, subjects);
  await assert.rejects(
    service.write("2026", "admin", "mark", input(), 2, subjects),
    /disabled pending release and rubric approval/,
  );
});
test("unlock requires a reason, preserves marked criteria and creates an audit record", async () => {
  const { service } = await setup();
  const mark = input();
  await service.write("2026", "admin", "mark", mark, 2, subjects);
  await assert.rejects(
    service.write("2026", "admin", "unlock", { reason: "short" }, 2, subjects),
    /at least 10/,
  );
  await service.write(
    "2026",
    "approved-super-admin",
    "unlock",
    { reason: "Correct a reviewed preview weight" },
    2,
    subjects,
  );
  const afterUnlock = await service.state("2026");
  assert.equal(afterUnlock.settings.locked, false);
  assert.equal(afterUnlock.settings.revision, 3);
  assert.equal(afterUnlock.audit.at(-1).action, "unlock");
  assert.equal(afterUnlock.audit.at(-1).details.previousRevision, 2);
  const changed = fixture();
  changed.items[0].max++;
  changed.items[1].max--;
  await assert.rejects(
    service.write("2026", "approved-super-admin", "configure", changed, 3, subjects),
    /freeze criteria/,
  );
});
test("deductions require code and observation, reject bounds and wrong subjects", async () => {
  const { service } = await setup();
  for (const payload of [
    input({ reason_code: undefined }),
    input({ note: "x" }),
    input({ points: 41 }),
    input({ participant_id: person }),
    input({ team_id: person }),
  ])
    await assert.rejects(
      service.write("2026", "admin", "mark", payload, 2, subjects),
    );
});
test("idempotent retry, conflicting identifier, duplicate active item", async () => {
  const { service } = await setup();
  const m = input();
  await service.write("2026", "admin", "mark", m, 2, subjects);
  await service.write("2026", "admin", "mark", m, 2, subjects);
  assert.equal((await service.state("2026")).marks.length, 1);
  await assert.rejects(
    service.write("2026", "admin", "mark", { ...m, points: 3 }, 2, subjects),
    /conflict/,
  );
  await assert.rejects(
    service.write("2026", "admin", "mark", input(), 2, subjects),
    /already exists/,
  );
});
test("void-and-replace retains original, correction reason and audit", async () => {
  const { service } = await setup();
  const m = input();
  await service.write("2026", "admin", "mark", m, 2, subjects);
  await assert.rejects(
    service.write(
      "2026",
      "admin",
      "mark",
      input({ replaces: m.id }),
      2,
      subjects,
    ),
  );
  await service.write(
    "2026",
    "admin",
    "mark",
    input({
      replaces: m.id,
      correction_reason: "Incorrect arrival observation",
      points: 0,
    }),
    2,
    subjects,
  );
  const state = await service.state("2026");
  assert.equal(state.marks.length, 2);
  assert.ok(state.marks[0].voided_at);
  assert.equal(state.audit.length, 4);
  assert.equal(calculate(fixture(), state.marks, "detailed").base, 40 / 3);
});
test("age does not enter rubric or calculation", async () => {
  const { service } = await setup();
  for (const age_category of ["minor", "adult"]) {
    const s = {
      ...subjects,
      participants: [{ id: person, team_id: team, age_category }],
    };
    await service.write(
      "2026",
      "admin",
      "mark",
      input({
        item_id: "recognition",
        participant_id: person,
        points: 10,
        round_id: age_category === "minor" ? "opening" : "midpoint",
      }),
      2,
      s,
    );
  }
  const state = await service.state("2026");
  assert.equal(calculate(fixture(), state.marks, "individual").total, 20 / 3);
});
test("automatic scoring is idempotent across repeated and concurrent submissions", async () => {
  const store = {},
    service = new ConductService(null, store),
    c = fixture();
  c.items[0].trigger = "submission_deadline";
  c.items[0].triggerAt = "2026-01-01T00:00:00Z";
  c.items[0].automaticReasonCode = "observed";
  await service.write("2026", "admin", "configure", c, 0, subjects);
  await service.write("2026", "admin", "lock", {}, 1, subjects);
  await Promise.all([
    service.write(
      "2026",
      "admin",
      "mark",
      input({ source: "submission_deadline" }),
      2,
      subjects,
    ),
    service.write(
      "2026",
      "admin",
      "mark",
      input({ source: "submission_deadline" }),
      2,
      subjects,
    ),
  ]);
  assert.equal((await service.state("2026")).marks.length, 1);
});
