import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseService, mockStorage } from "../src/services/supabase.ts";
import app from "../src/index.ts";
import { consentTestSalt } from "./fixtures/dpdp.mjs";

const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  CONSENT_HASH_SALT: consentTestSalt,
  EDITION_SLUG: "2026",
};
const db = new DatabaseService(env);

async function setupTestUser(role = "participant") {
  return await db.signUpUser({
    email: `${role}-${crypto.randomUUID()}@example.test`,
    password: "Password123!",
    fullName: `Test ${role}`,
    role,
    autoConfirm: true,
  });
}

async function setupMinor() {
  const teamId = crypto.randomUUID();
  const team = {
    id: teamId,
    team_name: `Squad ${teamId.slice(0, 6)}`,
    edition_slug: "2026",
    status: "confirmed",
    captain_email: `captain-${teamId}@test.example`,
  };
  mockStorage.teams.push(team);

  const minor = {
    id: crypto.randomUUID(),
    team_id: teamId,
    edition_slug: "2026",
    name: "Jordan Minor",
    email: `minor-${crypto.randomUUID()}@test.example`,
    college: "Chalapathi High School",
    age_category: "minor",
    checkin_token: crypto.randomUUID(),
    confirmation_status: "confirmed",
  };
  mockStorage.participants.push(minor);
  return { team, minor };
}

test("Desk Consent: Role access allowed for onboarder, coordinator, and admin", async () => {
  for (const role of ["onboarder", "coordinator", "admin"]) {
    const user = await setupTestUser(role);
    const res = await app.request(
      "/api/consent/desk/members",
      {
        headers: { Authorization: `Bearer ${user.session.access_token}` },
      },
      env
    );
    assert.equal(res.status, 200, `Expected 200 OK for role ${role}`);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(Array.isArray(data.members));
  }
});

test("Desk Consent: Role access denied for participant, judge, mentor, volunteer", async () => {
  for (const role of ["participant", "judge", "mentor", "volunteer"]) {
    const user = await setupTestUser(role);
    const res = await app.request(
      "/api/consent/desk/members",
      {
        headers: { Authorization: `Bearer ${user.session.access_token}` },
      },
      env
    );
    assert.equal(res.status, 403, `Expected 403 Forbidden for role ${role}`);
  }

  // Unauthenticated request
  const unauthRes = await app.request("/api/consent/desk/members", {}, env);
  assert.equal(unauthRes.status, 401, "Expected 401 Unauthorized for missing token");
});

test("Desk Consent: Preselected participant can be fetched from desk members", async () => {
  const { minor } = await setupMinor();
  const staff = await setupTestUser("onboarder");

  const res = await app.request(
    "/api/consent/desk/members",
    {
      headers: { Authorization: `Bearer ${staff.session.access_token}` },
    },
    env
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  const found = data.members.find((m) => m.id === minor.id);
  assert.ok(found, "Preselected minor ID should be found in desk members list");
  assert.equal(found.name, "Jordan Minor");
  assert.equal(found.ageCategory, "minor");
});

test("Desk Consent: Approval from new page unblocks scanner", async () => {
  const { minor } = await setupMinor();
  const staff = await setupTestUser("onboarder");
  const volunteer = await setupTestUser("volunteer");

  // 1. Initial scan without approval is blocked with 409 and returns participantId
  const initialScan = await app.request(
    "/api/volunteer/checkin-token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${volunteer.session.access_token}`,
      },
      body: JSON.stringify({ token: minor.checkin_token }),
    },
    env
  );
  assert.equal(initialScan.status, 409);
  const scanData = await initialScan.json();
  assert.equal(scanData.error, "Do not admit - see Onboarder desk");
  assert.equal(scanData.participantId, minor.id, "Scanner response includes participantId for preselection");

  // 2. Staff approves the minor via desk parent approval endpoint
  const approvalRes = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${staff.session.access_token}`,
      },
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Maria Minor",
        relationship: "Mother",
        parentPhone: "9876543210",
        verifiedQuestions: true,
        witnessed: true,
      }),
    },
    env
  );
  assert.equal(approvalRes.status, 200);
  const approvalData = await approvalRes.json();
  assert.equal(approvalData.success, true);

  // 3. Scanner check-in now succeeds immediately
  const unblockedScan = await app.request(
    "/api/volunteer/checkin-token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${volunteer.session.access_token}`,
      },
      body: JSON.stringify({ token: minor.checkin_token }),
    },
    env
  );
  assert.equal(unblockedScan.status, 200);
  const unblockedData = await unblockedScan.json();
  assert.equal(unblockedData.success, true);
  assert.equal(unblockedData.participant.id, minor.id);
  assert.ok(unblockedData.participant.checkedInAt);
});

test("No-QR desk check-in requires staff identity and preserves eligibility and repeat semantics", async () => {
  const { team, minor } = await setupMinor();
  const adult = {
    ...minor, id: crypto.randomUUID(), age_category: "adult",
    name: "Present Builder", checkin_token: null, confirmation_status: "pending",
  };
  mockStorage.participants.push(adult);
  const staff = await setupTestUser("onboarder");
  const volunteer = await setupTestUser("volunteer");
  const request = (id, auth, body = { photoIdChecked: true, verifiedAge: "adult" }) =>
    app.request(`/api/consent/desk/${id}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth.session.access_token}` } : {}) },
      body: JSON.stringify(body),
    }, env);
  assert.equal((await request(adult.id, null)).status, 401);
  assert.equal((await request(adult.id, volunteer)).status, 403);
  assert.equal((await request(adult.id, staff, { verifiedAge: "adult" })).status, 400);
  assert.equal((await request(adult.id, staff, { photoIdChecked: true, verifiedAge: "under13" })).status, 400);
  assert.equal((await request(minor.id, staff)).status, 409);
  assert.equal((await request(minor.id, staff, { photoIdChecked: true, verifiedAge: "minor" })).status, 409);
  team.status = "pending_payment";
  assert.equal((await request(adult.id, staff)).status, 409);
  team.status = "confirmed";
  adult.edition_slug = "2025";
  assert.equal((await request(adult.id, staff)).status, 404);
  adult.edition_slug = "2026";
  adult.withdrawn_at = new Date().toISOString();
  assert.equal((await request(adult.id, staff)).status, 404);
  adult.withdrawn_at = null;
  adult.under13_flagged_at = new Date().toISOString();
  assert.equal((await request(adult.id, staff)).status, 409);
  adult.under13_flagged_at = null;
  assert.equal(adult.checked_in_at, undefined);
  const first = await request(adult.id, staff);
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.equal(result.checkedInAt, adult.checked_in_at);
  assert.equal(result.confirmationStatus, "pending");
  assert.equal(Object.keys(result).sort().join(","), "checkedInAt,confirmationStatus,success");
  assert.deepEqual(await (await request(adult.id, staff)).json(), result);
});

test("Volunteer scanner adds only no-QR arrival tools with the existing eligibility guards", async () => {
  const { team, minor } = await setupMinor();
  const adult = { ...minor, id: crypto.randomUUID(), age_category: "adult", checkin_token: null };
  const withdrawn = { ...adult, id: crypto.randomUUID(), withdrawn_at: new Date().toISOString() };
  mockStorage.participants.push(adult, withdrawn);
  const volunteer = await setupTestUser("volunteer");
  const participant = await setupTestUser("participant");
  const request = (path, user, body) => app.request(path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${user.session.access_token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }, env);
  const roster = "/api/volunteer/no-qr/roster";
  const post = (id) => `/api/volunteer/no-qr/${id}`;
  const adultCheck = { photoIdChecked: true, verifiedAge: "adult" };
  assert.equal((await request(roster)).status, 401);
  assert.equal((await request(roster, participant)).status, 403);
  assert.equal((await request(post(adult.id), participant, adultCheck)).status, 403);
  assert.equal((await request("/api/consent/desk/members", volunteer)).status, 403);
  assert.equal((await request(`/api/consent/desk/${minor.id}/parent-approval`, volunteer, { method: "paper" })).status, 403);
  const list = await request(roster, volunteer);
  assert.equal(list.status, 200);
  assert.match(list.headers.get("cache-control"), /no-store/);
  const rows = (await list.json()).participants;
  const row = rows.find(row => row.id === adult.id);
  assert.deepEqual(Object.keys(row).sort(), ["checkedInAt", "id", "name", "squadCode", "teamName"]);
  assert.equal(rows.some(row => row.id === withdrawn.id), false);
  assert.equal((await request(post(adult.id), volunteer, { verifiedAge: "adult" })).status, 400);
  assert.equal((await request(post(minor.id), volunteer, { ...adultCheck, verifiedAge: "minor" })).status, 409);
  assert.equal((await request(post(minor.id), volunteer, adultCheck)).status, 409);
  team.status = "pending_payment";
  assert.equal((await request(post(adult.id), volunteer, adultCheck)).status, 409);
  assert.equal((await (await request(roster, volunteer)).json()).participants.some(row => row.id === adult.id), false);
  team.status = "confirmed";
  assert.equal((await request(post(withdrawn.id), volunteer, adultCheck)).status, 404);
  const first = await request(post(adult.id), volunteer, adultCheck);
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.checkedInAt, adult.checked_in_at);
  assert.deepEqual(await (await request(post(adult.id), volunteer, adultCheck)).json(), body);
});
