import test from "node:test";
import assert from "node:assert/strict";
import {
  ConductService,
  CATEGORIES,
  SIMPLE_CATEGORIES,
  configSchema,
  calculate,
  combined,
} from "../src/services/conduct.ts";
import { fixture } from "./helpers/conduct-fixture.mjs";

const team = "11111111-1111-4111-8111-111111111111";
const person = "22222222-2222-4222-8222-222222222222";
const subjects = {
  teams: [{ id: team, edition_slug: "2026" }],
  participants: [{ id: person, team_id: team }],
};
const input = (extra = {}) => ({
  id: crypto.randomUUID(),
  team_id: team,
  item_id: "detailed-0",
  round_id: "opening",
  points: 15,
  note: "Confirmed arrival observation",
  ...extra,
});
const incident = (extra = {}) =>
  input({
    item_id: "simple-2",
    points: 2,
    reason_code: "observed",
    note: "Observed conduct incident",
    incident_key: `incident-${crypto.randomUUID()}`,
    ...extra,
  });
async function setup() {
  const store = {},
    service = new ConductService(null, store);
  await service.write("2026", "admin", "configure", fixture(), 0, subjects);
  await service.write("2026", "admin", "lock", {}, 1, subjects);
  return { service, store };
}

test("approved detailed, simple, individual and separate bonus allocations validate", () => {
  const c = fixture();
  assert.equal(configSchema.safeParse(c).success, true);
  assert.deepEqual(
    c.items
      .filter((i) => i.profile === "detailed" && i.mode !== "bonus")
      .map((i) => i.max),
    [15, 15, 25, 15, 15, 10, 5],
  );
  assert.deepEqual(
    c.items.filter((i) => i.profile === "simple").map((i) => i.category),
    [...SIMPLE_CATEGORIES],
  );
  assert.equal(
    c.items
      .filter((i) => i.profile === "simple")
      .some((i) => i.category === "Fair play"),
    false,
  );
  assert.deepEqual(
    c.items.filter((i) => i.profile === "individual").map((i) => i.max),
    [5, 5, 5, 5],
  );
  assert.equal(
    c.items
      .filter((i) => i.mode === "bonus")
      .reduce((sum, i) => sum + i.max, 0),
    5,
  );
  for (const mutate of [
    (x) => (x.items.find((i) => i.id === "simple-0").max = 9),
    (x) => (x.items.find((i) => i.id === "simple-5").category = "Fair play"),
    (x) => delete x.items.find((i) => i.id === "simple-2").incident_deduction,
    (x) =>
      (x.items.find((i) => i.id === "detailed-0").rounds_expected = [
        "unknown",
      ]),
  ]) {
    const changed = fixture();
    mutate(changed);
    assert.equal(configSchema.safeParse(changed).success, false);
  }
});

test("per-item expected rounds control averaging and completion without silent full marks", () => {
  const c = fixture();
  const punctuality = c.items.find((i) => i.id === "detailed-0");
  const simplePunctuality = c.items.find((i) => i.id === "simple-0");
  const individualPunctuality = c.items.find((i) => i.id === "individual-0");
  punctuality.rounds_expected = ["opening", "midpoint", "closing"];
  simplePunctuality.rounds_expected = ["opening", "midpoint", "closing"];
  individualPunctuality.rounds_expected = ["opening", "midpoint", "closing"];
  assert.deepEqual(punctuality.rounds_expected, [
    "opening",
    "midpoint",
    "closing",
  ]);
  const oneRound = calculate(c, [input()], "detailed");
  assert.equal(oneRound.categories.Punctuality, 5);
  assert.equal(oneRound.missing, 8);
  assert.equal(oneRound.complete, false);
  const oneSimpleRound = calculate(
    c,
    [input({ item_id: "simple-0", points: 10 })],
    "simple",
  );
  assert.equal(oneSimpleRound.categories.Punctuality, 10 / 3);
  assert.equal(oneSimpleRound.complete, false);
  const oneIndividualRound = calculate(
    c,
    [
      input({
        item_id: "individual-0",
        participant_id: person,
        points: 5,
      }),
    ],
    "individual",
  );
  assert.equal(oneIndividualRound.categories.Punctuality, 5 / 3);
  assert.equal(oneIndividualRound.complete, false);
  const allExpected = c.items
    .filter((i) => i.profile === "detailed" && i.mode !== "bonus")
    .flatMap((i) =>
      i.rounds_expected.map((round_id) =>
        input({ item_id: i.id, round_id, points: i.max }),
      ),
    );
  const detailed = calculate(c, allExpected, "detailed");
  assert.equal(detailed.base, 100);
  assert.equal(detailed.complete, true);
});

test("simple, individual, bonus and combined preview retain approved caps", () => {
  const c = fixture();
  const simpleMarks = c.items
    .filter((i) => i.profile === "simple")
    .map((i) =>
      input({
        item_id: i.id,
        round_id: "opening",
        points: i.mode === "deduct" ? 0 : 10,
      }),
    );
  const individualMarks = c.items
    .filter((i) => i.profile === "individual")
    .map((i) =>
      input({
        item_id: i.id,
        participant_id: person,
        round_id: "opening",
        points: 5,
      }),
    );
  const bonusMarks = c.items
    .filter((i) => i.mode === "bonus")
    .map((i) => input({ item_id: i.id, round_id: "opening", points: i.max }));
  assert.equal(calculate(c, simpleMarks, "simple").total, 60);
  assert.equal(calculate(c, individualMarks, "individual").total, 20);
  const detailedBase = c.items
    .filter((i) => i.profile === "detailed" && i.mode !== "bonus")
    .flatMap((i) =>
      i.rounds_expected.map((round_id) =>
        input({ item_id: i.id, round_id, points: i.max }),
      ),
    );
  assert.equal(
    calculate(c, [...detailedBase, ...bonusMarks], "detailed").total,
    105,
  );
  assert.equal(combined(80, 60, 60, 0.2), 84);
  assert.equal(combined(80, 105, 100, 0.2), 84);
});

test("behaviour incidents deduct two each, floor at zero, need evidence and reject duplicates", async () => {
  const { service } = await setup();
  for (const bad of [
    incident({ points: 1 }),
    incident({ incident_key: undefined }),
    incident({ reason_code: undefined }),
    incident({ note: "x" }),
  ])
    await assert.rejects(
      service.write("2026", "admin", "mark", bad, 2, subjects),
    );
  const first = incident({ incident_key: "incident-a" });
  await service.write("2026", "admin", "mark", first, 2, subjects);
  await assert.rejects(
    service.write(
      "2026",
      "admin",
      "mark",
      incident({ incident_key: "incident-a" }),
      2,
      subjects,
    ),
    /already exists/,
  );
  for (let i = 0; i < 5; i++)
    await service.write(
      "2026",
      "admin",
      "mark",
      incident({ incident_key: `incident-${i}` }),
      2,
      subjects,
    );
  const score = calculate(
    fixture(),
    (await service.state("2026")).marks,
    "simple",
  );
  assert.equal(score.categories["Behaviour and respect"], 0);
});

test("mark validation retains subject, bounds, retry and automatic-idempotency safeguards", async () => {
  const { service } = await setup();
  for (const bad of [
    input({ points: 16 }),
    input({ participant_id: person }),
    input({ team_id: person }),
  ])
    await assert.rejects(
      service.write("2026", "admin", "mark", bad, 2, subjects),
    );

  const mark = input();
  await service.write("2026", "admin", "mark", mark, 2, subjects);
  await service.write("2026", "admin", "mark", mark, 2, subjects);
  assert.equal((await service.state("2026")).marks.length, 1);
  await assert.rejects(
    service.write("2026", "admin", "mark", { ...mark, points: 3 }, 2, subjects),
    /conflict/,
  );

  const automaticStore = {};
  const automatic = new ConductService(null, automaticStore);
  const config = fixture();
  const automaticItem = config.items.find((item) => item.id === "simple-2");
  automaticItem.trigger = "submission_deadline";
  automaticItem.triggerAt = "2026-01-01T00:00:00.000Z";
  automaticItem.automaticReasonCode = "observed";
  await automatic.write("2026", "admin", "configure", config, 0, subjects);
  await automatic.write("2026", "admin", "lock", {}, 1, subjects);
  await Promise.all([
    automatic.write(
      "2026",
      "admin",
      "mark",
      incident({ source: "submission_deadline", incident_key: "deadline-1" }),
      2,
      subjects,
    ),
    automatic.write(
      "2026",
      "admin",
      "mark",
      incident({ source: "submission_deadline", incident_key: "deadline-2" }),
      2,
      subjects,
    ),
  ]);
  assert.equal((await automatic.state("2026")).marks.length, 1);
});

test("void-and-replace preserves incident identity, recalculates score and audits correction", async () => {
  const { service } = await setup();
  const original = incident({ incident_key: "incident-correction" });
  await service.write("2026", "admin", "mark", original, 2, subjects);
  await service.write(
    "2026",
    "admin",
    "mark",
    incident({
      id: crypto.randomUUID(),
      incident_key: "incident-correction",
      replaces: original.id,
      correction_reason: "Corrected duplicate observation",
    }),
    2,
    subjects,
  );
  const state = await service.state("2026");
  assert.equal(state.marks.length, 2);
  assert.ok(state.marks[0].voided_at);
  assert.equal(
    calculate(fixture(), state.marks, "simple").categories[
      "Behaviour and respect"
    ],
    8,
  );
  assert.equal(state.audit.filter((a) => a.action === "mark").length, 2);
});

test("rubric locking, release gate and equal-age recognition remain protected", async () => {
  const { service } = await setup();
  await assert.rejects(
    service.write("2026", "admin", "configure", fixture(), 2, subjects),
    /locked/,
  );
  await assert.rejects(
    service.write("2026", "admin", "mark", input(), 1, subjects),
    /Rubric changed/,
  );
  const disabled = new ConductService(null, {}, false);
  await disabled.write("2026", "admin", "configure", fixture(), 0, subjects);
  await disabled.write("2026", "admin", "lock", {}, 1, subjects);
  await assert.rejects(
    disabled.write("2026", "admin", "mark", input(), 2, subjects),
    /disabled/,
  );
  for (const age of ["minor", "adult"]) {
    await service.write(
      "2026",
      "admin",
      "mark",
      input({
        item_id: age === "minor" ? "individual-0" : "individual-1",
        participant_id: person,
        points: 5,
      }),
      2,
      {
        ...subjects,
        participants: [{ ...subjects.participants[0], age_category: age }],
      },
    );
  }
  assert.equal(
    calculate(fixture(), (await service.state("2026")).marks, "individual")
      .base,
    10,
  );
});
