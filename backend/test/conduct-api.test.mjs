import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/index.ts";
import { mockStorage, DatabaseService } from "../src/services/supabase.ts";
const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  ADMIN_API_TOKEN: "conduct-test-only-admin-credential-more-than-32",
};
const headers = {
  Authorization: `Bearer ${env.ADMIN_API_TOKEN}`,
  "Content-Type": "application/json",
};
for (const path of [
  "/api/admin/conduct",
  "/api/admin/conduct/preview",
  "/api/admin/conduct/export",
])
  test(`confidential GET ${path} rejects public and ordinary roles`, async () => {
    assert.equal((await app.request(path, {}, env)).status, 401);
    for (const role of [
      "participant",
      "captain",
      "judge",
      "mentor",
      "volunteer",
      "coordinator",
      "onboarder",
    ]) {
      mockStorage.profiles.push({
        id: `conduct-${role}`,
        email: `${role}@example.test`,
        role,
      });
      const response = await app.request(
        path,
        { headers: { Authorization: `Bearer mock-jwt-conduct-${role}` } },
        env,
      );
      assert.equal(response.status, 403);
    }
    const response = await app.request(path, { headers }, env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
  });
test("starter scoring setup can be saved and locked on a new edition", async () => {
  const freshEnv = { ...env, EDITION_SLUG: "conduct-starter" };
  const path = "/api/admin/conduct";
  const read = async () => (await app.request(path, { headers }, freshEnv)).json();
  const write = (action, revision, payload) =>
    app.request(path, {
      method: "POST",
      headers,
      body: JSON.stringify({ action, revision, payload }),
    }, freshEnv);

  const { settings, initialConfig } = await read();
  assert.equal(settings.config, null);
  assert.equal(initialConfig.items.length, 19);
  assert.ok(initialConfig.items.every((item) => item.trigger === "manual"));

  const saved = await write("configure", settings.revision, initialConfig);
  assert.equal(saved.status, 200, await saved.text());
  const { settings: savedSettings } = await read();
  const locked = await write("lock", savedSettings.revision, {});
  assert.equal(locked.status, 200, await locked.text());
  assert.equal((await read()).settings.locked, true);
});
test("all conduct writes reject ordinary roles", async () => {
  for (const action of ["configure", "lock", "mark"]) {
    const res = await app.request(
      "/api/admin/conduct",
      {
        method: "POST",
        headers: {
          ...headers,
          Authorization: "Bearer mock-jwt-conduct-participant",
        },
        body: JSON.stringify({ action, revision: 0, payload: {} }),
      },
      env,
    );
    assert.equal(res.status, 403);
  }
});
test("any admin can unlock a rubric only with an audited reason", async () => {
  const { fixture } = await import("./helpers/conduct-fixture.mjs");
  mockStorage.conduct = {};
  const db = new DatabaseService(env),
    subjects = await db.getConductSubjects("2026");
  await db
    .conduct()
    .write("2026", "system_admin", "configure", fixture(), 0, subjects);
  await db.conduct().write("2026", "system_admin", "lock", {}, 1, subjects);
  const denied = await app.request(
    "/api/admin/conduct/unlock",
    {
      method: "POST",
      headers: {
        ...headers,
        Authorization: "Bearer mock-jwt-conduct-participant",
      },
      body: JSON.stringify({
        revision: 2,
        reason: "Correct a reviewed allocation",
      }),
    },
    env,
  );
  assert.equal(denied.status, 403);
  const badReason = await app.request(
    "/api/admin/conduct/unlock",
    {
      method: "POST",
      headers,
      body: JSON.stringify({ revision: 2, reason: "short" }),
    },
    env,
  );
  assert.equal(badReason.status, 400);
  const allowed = await app.request(
    "/api/admin/conduct/unlock",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        revision: 2,
        reason: "Correct a reviewed allocation",
      }),
    },
    env,
  );
  assert.equal(allowed.status, 200);
  const state = await db.conduct().state("2026");
  assert.equal(state.settings.locked, false);
  assert.equal(state.audit.at(-1).action, "unlock");
  assert.equal(
    state.audit.at(-1).details.reason,
    "Correct a reviewed allocation",
  );
});
test("explicitly disabled scoring blocks automatic deadline processing", async () => {
  const disabledEnv = { ...env, CONDUCT_SCORING_ENABLED: "false" };
  mockStorage.conduct = {};
  const { fixture } = await import("./helpers/conduct-fixture.mjs");
  const db = new DatabaseService(disabledEnv),
    config = fixture();
  const behaviour = config.items.find((item) => item.id === "simple-2");
  behaviour.trigger = "submission_deadline";
  behaviour.triggerAt = "2026-01-01T00:00:00Z";
  behaviour.automaticReasonCode = "observed";
  const subjects = await db.getConductSubjects("2026");
  await db
    .conduct()
    .write("2026", "system_admin", "configure", config, 0, subjects);
  await db.conduct().write("2026", "system_admin", "lock", {}, 1, subjects);
  const response = await app.request(
    "/api/admin/conduct/automatic",
    {
      method: "POST",
      headers,
      body: "{}",
    },
    disabledEnv,
  );
  assert.equal(response.status, 403);
  assert.equal((await db.conduct().state("2026")).marks.length, 0);
});
test("public and external read APIs never include conduct tables or scores", async () => {
  mockStorage.conduct = {
    2026: {
      settings: { revision: 0, locked: false, config: null },
      marks: [{ note: "CONFIDENTIAL_CONDUCT_SENTINEL" }],
      audit: [],
    },
  };
  for (const path of [
    "/api/config",
    "/api/leaderboard",
    "/api/content/sponsors",
  ]) {
    const response = await app.request(path, {}, env);
    assert.doesNotMatch(
      await response.text(),
      /CONFIDENTIAL_CONDUCT_SENTINEL|conduct_marks|conduct_settings/,
    );
  }
});
test("production never accepts mock session token", async () => {
  const db = new DatabaseService(env);
  db.isLive = true;
  db.client = {
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  };
  assert.equal(await db.getUserByToken("mock-jwt-conduct-participant"), null);
});
test("automatic submission deadline endpoint is organiser-only and idempotent", async () => {
  const { fixture } = await import("./helpers/conduct-fixture.mjs");
  const team = "11111111-1111-4111-8111-111111111111";
  mockStorage.teams.splice(0, mockStorage.teams.length, {
    id: team,
    edition_slug: "2026",
    team_name: "Automatic test",
  });
  mockStorage.conduct = {};
  const db = new DatabaseService(env),
    c = fixture();
  const behaviour = c.items.find((item) => item.id === "simple-2");
  behaviour.trigger = "submission_deadline";
  behaviour.triggerAt = "2026-01-01T00:00:00Z";
  behaviour.automaticReasonCode = "observed";
  const subjects = await db.getConductSubjects("2026");
  await db.conduct().write("2026", "system_admin", "configure", c, 0, subjects);
  await db.conduct().write("2026", "system_admin", "lock", {}, 1, subjects);
  const opts = { method: "POST", headers, body: "{}" };
  assert.equal(
    (
      await app.request(
        "/api/admin/conduct/automatic",
        {
          ...opts,
          headers: {
            ...headers,
            Authorization: "Bearer mock-jwt-conduct-participant",
          },
        },
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (await app.request("/api/admin/conduct/automatic", opts, env)).status,
    200,
  );
  assert.equal(
    (await app.request("/api/admin/conduct/automatic", opts, env)).status,
    200,
  );
  const state = await db.conduct().state("2026");
  assert.equal(state.marks.length, 1);
  assert.equal(state.marks[0].points, 2);
  assert.match(state.marks[0].incident_key, /^automatic-/);
  assert.equal(state.marks[0].source, "submission_deadline");
});
test("participant workspace responses and external exports exclude internal evaluations", async () => {
  const marker = "PRIVATE_CONDUCT_MARKER";
  const db = new DatabaseService(env);
  mockStorage.conduct = {
    2026: {
      settings: { revision: 0, locked: false, config: null },
      marks: [{ note: marker }],
      audit: [],
    },
  };
  const p = {
    id: "33333333-3333-4333-8333-333333333333",
    team_id: "11111111-1111-4111-8111-111111111111",
    edition_slug: "2026",
    name: "Private test",
    email: "participant@example.test",
    is_captain: true,
  };
  mockStorage.participants.push(p);
  mockStorage.profiles.push({ id: p.id, email: p.email, role: "participant" });
  for (const path of [
    "/api/squad/overview",
    "/api/squad/team",
    "/api/squad/my-team",
    "/api/squad/presentation/results",
    "/api/colleges/partner-wall",
  ]) {
    const response = await app.request(
      path,
      { headers: { Authorization: `Bearer mock-jwt-${p.id}` } },
      env,
    );
    assert.equal(response.status, 200, path);
    assert.doesNotMatch(
      await response.text(),
      /PRIVATE_CONDUCT_MARKER|conduct_marks|conduct_settings|conductScore/,
    );
  }
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    /PRIVATE_CONDUCT_MARKER|conductScore/,
  );
  mockStorage.colleges.find(c => c.id === 'col-chalapathi-univ').coordinator_email = 'conduct-faculty@example.com';
  mockStorage.profiles.push({ id: 'conduct-faculty', email: 'conduct-faculty@example.com', role: 'participant' });
  const collegePortal = await app.request(
    "/api/colleges/portal",
    {
      headers: { Authorization: "Bearer mock-jwt-conduct-faculty" },
    },
    env,
  );
  assert.equal(collegePortal.status, 200);
  assert.doesNotMatch(
    await collegePortal.text(),
    /PRIVATE_CONDUCT_MARKER|conduct_marks|conduct_settings|conductScore/,
  );
});
test("confidential CSV quotes multiline observations and neutralises formulas after whitespace", async () => {
  mockStorage.conduct = {
    2026: {
      settings: { revision: 0, locked: false, config: null },
      marks: [
        {
          team_id: "11111111-1111-4111-8111-111111111111",
          note: '  =SUM(1,2)\n"observation"',
        },
      ],
      audit: [],
    },
  };
  const res = await app.request("/api/admin/conduct/export", { headers }, env);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /"'  =SUM\(1,2\)\n""observation"""/);
});
test("opening attendance stays an organiser-reviewed suggestion", async () => {
  const { fixture } = await import("./helpers/conduct-fixture.mjs");
  mockStorage.conduct = {};
  const db = new DatabaseService(env),
    config = fixture();
  const behaviour = config.items.find((item) => item.id === "simple-2");
  behaviour.trigger = "opening_attendance";
  behaviour.triggerAt = "2026-01-01T00:00:00Z";
  behaviour.automaticReasonCode = "observed";
  const subjects = await db.getConductSubjects("2026");
  await db
    .conduct()
    .write("2026", "system_admin", "configure", config, 0, subjects);
  await db.conduct().write("2026", "system_admin", "lock", {}, 1, subjects);
  const res = await app.request("/api/admin/conduct", { headers }, env);
  const data = await res.json();
  assert.ok(data.suggestions.some((s) => s.source === "opening_attendance"));
  await app.request(
    "/api/admin/conduct/automatic",
    { method: "POST", headers, body: "{}" },
    env,
  );
  assert.equal((await db.conduct().state("2026")).marks.length, 0);
});
