import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/index.ts";
import { mockStorage, DatabaseService } from "../src/services/supabase.ts";
import { invalidateLeaderboardCache } from "../src/routes/leaderboard.ts";
const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  ADMIN_API_TOKEN: "test-admin-dpdp-token-with-more-than-32-characters",
};
test("public college response excludes contacts/tokens and non-consented logo", async () => {
  const college = mockStorage.colleges[0];
  Object.assign(college, {
    coordinator_access_token: "never-public",
    coordinator_email: "private@example.test",
    principal_name: "Private",
    logo_url: "https://example.test/logo",
    logo_consent: false,
  });
  const r = await app.request(
    `/api/leaderboard/college/${college.id}`,
    {},
    env,
  );
  assert.equal(r.status, 200);
  const c = (await r.json()).details.college;
  assert.deepEqual(
    Object.keys(c).sort(),
    ["id", "name", "city", "state", "partner_status", "logo_url"].sort(),
  );
  assert.equal(c.logo_url, null);
  college.logo_consent = true;
  const rr = await app.request(
    `/api/leaderboard/college/${college.id}`,
    {},
    env,
  );
  assert.equal((await rr.json()).details.college.logo_url, college.logo_url);
});
test("credential lookup returns only safe facts by ID/hash", async () => {
  mockStorage.verifiableCredentials.push({
    id: "cert-dpdp",
    verification_hash: "a".repeat(64),
    recipient_name: "Builder",
    recipient_email: "private@example.test",
    award_title: "Participant",
    role: "participant",
    track: "Open",
    edition_slug: "2026",
    issued_at: new Date().toISOString(),
    metadata: { private: true },
  });
  const db = new DatabaseService(env);
  for (const id of ["cert-dpdp", "a".repeat(64)]) {
    const c = await db.getVerifiableCredentialById(id);
    assert.deepEqual(
      Object.keys(c).sort(),
      [
        "recipient_name",
        "award_title",
        "role",
        "track",
        "edition_slug",
        "issued_at",
        "valid",
      ].sort(),
    );
    assert.equal(c.valid, true);
  }
});
test("random long Bearer token never unlocks administrator leaderboard behavior", async () => {
  mockStorage.leaderboardConfig.public_display_mode = "recognition";
  invalidateLeaderboardCache();
  const res = await app.request(
    "/api/leaderboard?limit=100",
    { headers: { Authorization: `Bearer ${"random".repeat(20)}` } },
    env,
  );
  assert.equal(res.status, 200);
  assert.equal((await res.json()).limit, 10);
  const admin = await app.request(
    "/api/leaderboard?limit=100",
    { headers: { Authorization: `Bearer ${env.ADMIN_API_TOKEN}` } },
    env,
  );
  assert.equal((await admin.json()).limit, 100);
});
test("existing partner contact changes wait for review", async () => {
  const db = new DatabaseService(env),
    c = mockStorage.colleges[0];
  const old = c.coordinator_email;
  await db.onboardPartnerCollege({
    collegeId: c.id,
    collegeName: c.name,
    principalName: "Principal",
    principalDesignation: "Director",
    coordinatorName: "New Faculty",
    coordinatorEmail: "new@example.test",
    coordinatorPhone: "9876543210",
    logoConsent: true,
  });
  assert.equal(c.coordinator_email, old);
  const request = mockStorage.collegeContactRequests.at(-1);
  await db.reviewCollegeContactRequest(request.id, "approved", "system_admin");
  assert.equal(c.coordinator_email, "new@example.test");
  await assert.rejects(
    db.reviewCollegeContactRequest(request.id, "approved", "system_admin"),
  );
});
