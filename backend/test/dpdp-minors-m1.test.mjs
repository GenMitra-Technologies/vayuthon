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

async function setupMinorFixture() {
  const teamId = crypto.randomUUID();
  const captainEmail = `captain-${teamId}@test.example`;
  const minorEmail = `minor-${teamId}@test.example`;
  mockStorage.config.event_date = "2026-12-19";
  mockStorage.config.duration_hours = 24;

  const team = {
    id: teamId,
    team_name: `Squad ${teamId.slice(0, 6)}`,
    edition_slug: "2026",
    status: "confirmed",
    captain_email: captainEmail,
  };
  mockStorage.teams.push(team);

  const minor = {
    id: crypto.randomUUID(),
    team_id: teamId,
    edition_slug: "2026",
    name: "Alex Minor",
    email: minorEmail,
    college: "Chalapathi High School",
    age_category: "minor",
    checkin_token: crypto.randomUUID(),
    confirmation_status: "confirmed",
  };
  mockStorage.participants.push(minor);

  const staff = await db.signUpUser({
    email: `staff-${crypto.randomUUID()}@example.test`,
    password: "Password123!",
    fullName: "Desk Staff",
    role: "onboarder",
    autoConfirm: true,
  });

  return { team, minor, staff };
}

test("M1: approval needs all required fields", async () => {
  const { minor, staff } = await setupMinorFixture();
  const auth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  // Missing parentName
  const resNoName = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        relationship: "Mother",
        parentPhone: "9876543210",
        verifiedQuestions: true,
      }),
    },
    env
  );
  assert.equal(resNoName.status, 400);
  const dataNoName = await resNoName.json();
  assert.match(dataNoName.error, /Complete the required parent approval fields/);

  // Missing relationship
  const resNoRel = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Jane Doe",
        parentPhone: "9876543210",
        verifiedQuestions: true,
      }),
    },
    env
  );
  assert.equal(resNoRel.status, 400);

  // Missing / invalid parentPhone
  const resBadPhone = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Jane Doe",
        relationship: "Mother",
        parentPhone: "123", // invalid length
        verifiedQuestions: true,
      }),
    },
    env
  );
  assert.equal(resBadPhone.status, 400);
  const dataBadPhone = await resBadPhone.json();
  assert.match(dataBadPhone.error, /parent phone number/);

  // Missing verifiedQuestions
  const resNoQuestions = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Jane Doe",
        relationship: "Mother",
        parentPhone: "9876543210",
        verifiedQuestions: false,
      }),
    },
    env
  );
  assert.equal(resNoQuestions.status, 400);

  // Notes containing ID numbers or photos/links
  const resNotesId = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Jane Doe",
        relationship: "Mother",
        parentPhone: "9876543210",
        verifiedQuestions: true,
        notes: "Aadhaar number is 123456789012",
      }),
    },
    env
  );
  assert.equal(resNotesId.status, 400);
  const dataNotes = await resNotesId.json();
  assert.match(dataNotes.error, /Do not store ID numbers or photos in notes/);
});

test("M1: two unanswered attempts show 'Do not admit'", async () => {
  const { minor, staff } = await setupMinorFixture();
  const auth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  // Attempt 1: no answer
  const res1 = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "no_answer",
        parentPhone: "9876543210",
      }),
    },
    env
  );
  assert.equal(res1.status, 200);
  const data1 = await res1.json();
  assert.equal(data1.result.attempt_count, 1);

  // Scanner check 1: still blocked
  const scan1 = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scan1.eligible, false);
  assert.equal(scan1.error, "Do not admit - see Onboarder desk");

  // Attempt 2: no answer
  const res2 = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "no_answer",
        parentPhone: "9876543210",
      }),
    },
    env
  );
  assert.equal(res2.status, 200);
  const data2 = await res2.json();
  assert.equal(data2.result.attempt_count, 2);

  // Scanner check 2: blocked with 'Do not admit - see Onboarder desk'
  const scan2 = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scan2.eligible, false);
  assert.equal(scan2.error, "Do not admit - see Onboarder desk");

  // Desk members list reports 2 attempts
  const deskList = await db.confirmations().list(minor.team_id);
  const deskMinor = deskList.find((m) => m.id === minor.id);
  assert.equal(deskMinor.guardianApproval.attemptCount, 2);
  assert.equal(deskMinor.guardianApproval.outcome, "no_answer");
});

test("M1: refusal blocks entry", async () => {
  const { minor, staff } = await setupMinorFixture();
  const auth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  const res = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "refused",
        parentPhone: "9876543210",
        parentName: "Refusing Parent",
        relationship: "Father",
      }),
    },
    env
  );
  assert.equal(res.status, 200);

  // Scanner is blocked
  const scan = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scan.eligible, false);
  assert.equal(scan.error, "Do not admit - see Onboarder desk");

  // Ledger records guardian participation granted = false
  const consent = await db.getCurrentConsent(minor.email, "2026");
  assert.equal(consent.guardian_consent_participation?.granted, false);
});

test("M1: paper approval works", async () => {
  const { minor, staff } = await setupMinorFixture();
  const auth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  const res = await app.request(
    `/api/consent/desk/${minor.id}/guardian-verify`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        idType: "signed-form",
      }),
    },
    env
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.result.method, "paper");
  assert.equal(data.result.outcome, "agreed");

  // Participant verified in person
  assert.ok(minor.guardian_verified_in_person_at);
  assert.equal(minor.guardian_id_type, "signed-form");

  // Consent events written
  const consent = await db.getCurrentConsent(minor.email, "2026");
  assert.equal(consent.guardian_consent_participation?.granted, true);
  assert.equal(consent.event_media?.granted, true);

  // Scanner unblocked
  const scan = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scan.eligible, true);
  assert.ok(minor.checked_in_at);
});

test("M1: call approval writes the ledger events and unblocks the scanner", async () => {
  const { minor, staff } = await setupMinorFixture();
  const auth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  // Before approval: blocked
  const scanBefore = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scanBefore.eligible, false);
  assert.equal(scanBefore.error, "Do not admit - see Onboarder desk");

  // Record call approval
  const res = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Priya Sharma",
        relationship: "Mother",
        parentPhone: "919876543210",
        verifiedQuestions: true,
        witnessed: true,
      }),
    },
    env
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.result.outcome, "agreed");
  assert.equal(data.result.method, "call");
  assert.equal(data.result.parent_name, "Priya Sharma");

  // Check ledger events
  const consent = await db.getCurrentConsent(minor.email, "2026");
  assert.equal(consent.guardian_consent_participation?.granted, true);
  assert.equal(consent.guardian_consent_participation?.given_by, "guardian");
  assert.equal(consent.guardian_consent_participation?.given_by_name, "Priya Sharma");
  assert.equal(consent.guardian_consent_participation?.method, "onboarder_desk");
  assert.equal(consent.guardian_consent_participation?.recorded_by, staff.user.id);

  assert.equal(consent.event_media?.granted, true);
  assert.equal(consent.event_media?.given_by, "guardian");
  assert.equal(consent.event_media?.given_by_name, "Priya Sharma");

  // Scanner is now unblocked
  const scanAfter = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scanAfter.eligible, true);
  assert.ok(minor.checked_in_at);
});

test("M1: no-photo sticker records granted=false", async () => {
  const { minor, staff } = await setupMinorFixture();
  const auth = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  // First approve by call
  await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Rajesh Kumar",
        relationship: "Father",
        parentPhone: "9876543210",
        verifiedQuestions: true,
      }),
    },
    env
  );

  let consent = await db.getCurrentConsent(minor.email, "2026");
  assert.equal(consent.event_media?.granted, true);

  // Apply no-photo sticker
  const stickerRes = await app.request(
    `/api/consent/desk/${minor.id}/no-photo`,
    {
      method: "POST",
      headers: auth,
    },
    env
  );
  assert.equal(stickerRes.status, 200);

  // Check event_media is now false
  consent = await db.getCurrentConsent(minor.email, "2026");
  assert.equal(consent.event_media?.granted, false);
  assert.equal(consent.event_media?.given_by, "guardian");
  assert.equal(consent.event_media?.given_by_name, "Rajesh Kumar");
});
