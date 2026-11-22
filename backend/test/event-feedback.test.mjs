import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/index.ts";
import { DatabaseService, mockStorage } from "../src/services/supabase.ts";

const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  EDITION_SLUG: "2026",
  ADMIN_API_TOKEN: "feedback-test-admin-secret-at-least-32-characters",
};
const admin = {
  Authorization: `Bearer ${env.ADMIN_API_TOKEN}`,
  "Content-Type": "application/json",
};
const participantId = crypto.randomUUID();
mockStorage.profiles.push({
  id: participantId,
  email: "builder@example.com",
  full_name: "Builder",
  role: "participant",
});
const participantHeaders = {
  Authorization: `Bearer mock-jwt-${participantId}`,
};
let ip = 1;
const payload = (extra = {}) => ({
  submissionId: crypto.randomUUID(),
  categoryRatings: {
    event_experience: 4,
    registration: 4,
    website_issue: 4,
    suggestion: 4,
    other: 4,
  },
  message: "The schedule could be easier to find.",
  ...extra,
});
const submit = (input, headers = {}, customEnv = env) =>
  app.request(
    "/api/event-feedback",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "cf-connecting-ip": `feedback-test-${ip++}`,
        ...participantHeaders,
        ...headers,
      },
      body: typeof input === "string" ? input : JSON.stringify(input),
    },
    customEnv,
  );

test("Event feedback lifecycle, privacy, validation, isolation, and moderation", async () => {
  mockStorage.eventFeedback.length = 0;
  mockStorage.config.event_feedback_enabled = false;
  assert.equal(
    (await app.request("/api/event-feedback/config", {}, env)).status,
    200,
  );
  assert.equal((await submit(payload())).status, 403);
  assert.equal((await app.request("/api/admin/feedback", {}, env)).status, 401);
  assert.equal(
    (
      await app.request(
        "/api/admin/feedback",
        { headers: participantHeaders },
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await app.request(
        "/api/admin/feedback/config",
        {
          method: "PATCH",
          headers: participantHeaders,
          body: JSON.stringify({ enabled: true }),
        },
        env,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await app.request(
        "/api/admin/feedback/config",
        {
          method: "PATCH",
          headers: admin,
          body: JSON.stringify({ enabled: "true" }),
        },
        env,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await app.request(
        "/api/admin/feedback/config",
        {
          method: "PATCH",
          headers: admin,
          body: JSON.stringify({ enabled: true }),
        },
        env,
      )
    ).status,
    200,
  );
  assert.equal((await submit("{invalid")).status, 400);
  for (const input of [
    payload({ message: "          " }),
    payload({ rating: 6 }),
    payload({ category: "anything" }),
    payload({ categoryRatings: { event_experience: 1, registration: 2, website_issue: 3, suggestion: 4, other: 6 } }),
    payload({ email: "bad-email" }),
    payload({ internal_notes: "injected" }),
  ])
    assert.equal((await submit(input)).status, 400);
  const anonymous = payload();
  const responses = await Promise.all([
    submit(anonymous, participantHeaders),
    submit(anonymous, participantHeaders),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
  assert.equal(mockStorage.eventFeedback.length, 1);
  assert.equal(mockStorage.eventFeedback[0].user_id, null);
  assert.equal(mockStorage.eventFeedback[0].email, null);
  assert.equal(mockStorage.eventFeedback[0].category, "all_categories");
  assert.deepEqual(mockStorage.eventFeedback[0].category_ratings, {
    event_experience: 4,
    registration: 4,
    website_issue: 4,
    suggestion: 4,
    other: 4,
  });
  assert.equal(
    (
      await submit({
        ...anonymous,
        message: "Different feedback using the same submission key.",
      })
    ).status,
    409,
  );
  assert.equal((await submit(payload(), { Authorization: "" })).status, 401);
  assert.equal((await submit(payload({ shareIdentity: true }), { Authorization: "" })).status, 401);
  assert.equal((await submit(payload(), { Authorization: "Bearer invalid" })).status, 401);
  assert.equal(
    (
      await submit(
        payload({
          shareIdentity: true,
          name: "Spoof",
          email: "spoof@example.com",
        }),
        participantHeaders,
      )
    ).status,
    201,
  );
  assert.equal(mockStorage.eventFeedback[1].user_id, participantId);
  assert.equal(mockStorage.eventFeedback[1].email, "builder@example.com");
  assert.equal(
    (
      await submit(
        payload({
          name: "Guest",
          email: "guest@example.com",
          categoryRatings: undefined,
          category: "suggestion",
          rating: 2,
        }),
      )
    ).status,
    201,
  );
  const listResponse = await app.request(
    "/api/admin/feedback?category=website_issue",
    { headers: admin },
    env,
  );
  assert.equal(listResponse.headers.get("Cache-Control"), "no-store");
  const list = await listResponse.json();
  assert.equal(list.total, 2);
  assert.equal(list.stats.total, 3);
  assert.equal(list.stats.ratings["4"], 10);
  assert.equal(list.stats.categoryAverages.website_issue.average, 4);
  assert.equal(list.stats.totalRatings, 11);
  const registrationList = await (
    await app.request("/api/admin/feedback?category=registration", { headers: admin }, env)
  ).json();
  assert.equal(registrationList.total, 2);
  assert.equal("payload_hash" in list.entries[0], false);
  assert.equal("submission_id" in list.entries[0], false);
  const id = list.entries[0].id;
  assert.equal(
    (
      await app.request(
        `/api/admin/feedback/${id}`,
        {
          method: "PATCH",
          headers: admin,
          body: JSON.stringify({
            status: "resolved",
            internalNotes: "Navigation improved.",
          }),
        },
        env,
      )
    ).status,
    200,
  );
  const resolved = await (
    await app.request(
      "/api/admin/feedback?status=resolved",
      { headers: admin },
      env,
    )
  ).json();
  assert.equal(resolved.total, 1);
  assert.equal(resolved.entries[0].internal_notes, "Navigation improved.");
  assert.equal(
    (
      await app.request(
        `/api/admin/feedback/${id}`,
        {
          method: "PATCH",
          headers: admin,
          body: JSON.stringify({ status: "bad", internalNotes: "" }),
        },
        env,
      )
    ).status,
    400,
  );
  assert.equal(
    (await app.request("/api/admin/feedback?rating=6", { headers: admin }, env))
      .status,
    400,
  );
  const otherEnv = { ...env, EDITION_SLUG: "2027" };
  const other = await (
    await app.request("/api/admin/feedback", { headers: admin }, otherEnv)
  ).json();
  assert.equal(other.total, 0);
  assert.equal(other.stats.total, 0);
  assert.equal(
    (
      await app.request(
        `/api/admin/feedback/${id}`,
        {
          method: "PATCH",
          headers: admin,
          body: JSON.stringify({ status: "new", internalNotes: "" }),
        },
        otherEnv,
      )
    ).status,
    404,
  );
  assert.equal((await app.request("/api/event-feedback", {}, env)).status, 404);
  const oversized = payload({ message: "a".repeat(17000) });
  assert.equal((await submit(oversized)).status, 413);
});

test("Event feedback limits repeated submissions and fails closed without production binding", async () => {
  mockStorage.config.event_feedback_enabled = true;
  const fixedHeaders = { "cf-connecting-ip": "feedback-rate-limit-test" };
  for (let i = 0; i < 5; i++)
    assert.equal((await submit(payload(), fixedHeaders)).status, 201);
  const limited = await submit(payload(), fixedHeaders);
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get("Retry-After"));
  assert.equal(
    (await submit(payload(), {}, { ...env, ENVIRONMENT: "production" })).status,
    500,
  );
});

test("Feedback paging and export cutoff keep later submissions out", async () => {
  const db = new DatabaseService(env);
  for (let i = 0; i < 55; i++)
    await db.recordEventFeedback({
      edition_slug: "paging",
      submission_id: crypto.randomUUID(),
      payload_hash: "a".repeat(64),
      category: "other",
      rating: 3,
      category_ratings: { other: 3 },
      message: "Paging test response.",
      name: null,
      email: null,
      user_id: null,
    });
  const first = await db.listEventFeedback("paging", { page: 1 });
  const second = await db.listEventFeedback("paging", { page: 2 });
  assert.equal(first.entries.length, 50);
  assert.equal(second.entries.length, 5);
  assert.equal(
    new Set([...first.entries, ...second.entries].map((row) => row.id)).size,
    55,
  );
  assert.equal(
    (
      await db.listEventFeedback("paging", {
        page: 1,
        before: "2000-01-01T00:00:00.000Z",
      })
    ).total,
    0,
  );
});
