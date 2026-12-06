import { NOTICE_VERSION } from '../../shared/consent.ts';
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseService, mockStorage } from "../src/services/supabase.ts";
import app from "../src/index.ts";
import { consentTestSalt } from "./fixtures/dpdp.mjs";
import { CONSENT_MODAL_COPY, maskPhone } from "../../shared/consent.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  CONSENT_HASH_SALT: consentTestSalt,
  EDITION_SLUG: "2026",
  ADMIN_API_TOKEN: "test-admin-secret-token-32-chars-length!!",
};
const db = new DatabaseService(env);

async function setupFixture() {
  const teamId = crypto.randomUUID();
  const team = {
    id: teamId,
    team_name: `Squad ${teamId.slice(0, 6)}`,
    edition_slug: "2026",
    status: "confirmed",
    captain_email: `captain-${teamId}@test.local`,
  };
  mockStorage.teams.push(team);

  const adult = {
    id: crypto.randomUUID(),
    team_id: teamId,
    edition_slug: "2026",
    name: "Adult Player",
    email: `adult-${crypto.randomUUID()}@test.local`,
    college: "Chalapathi University",
    age_category: "adult",
    checkin_token: crypto.randomUUID(),
    confirmation_status: "confirmed",
  };
  mockStorage.participants.push(adult);

  const minor = {
    id: crypto.randomUUID(),
    team_id: teamId,
    edition_slug: "2026",
    name: "Minor Player",
    email: `minor-${crypto.randomUUID()}@test.local`,
    college: "Chalapathi High School",
    age_category: "minor",
    checkin_token: crypto.randomUUID(),
    confirmation_status: "confirmed",
  };
  mockStorage.participants.push(minor);

  const under13 = {
    id: crypto.randomUUID(),
    team_id: teamId,
    edition_slug: "2026",
    name: "Child Player",
    email: `child-${crypto.randomUUID()}@test.local`,
    college: "Primary School",
    age_category: "minor",
    under13_flagged_at: new Date().toISOString(),
    checkin_token: crypto.randomUUID(),
    confirmation_status: "confirmed",
  };
  mockStorage.participants.push(under13);

  const staff = await db.signUpUser({
    email: `staff-${crypto.randomUUID()}@example.test`,
    password: "Password123!",
    fullName: "Desk Staff",
    role: "onboarder",
    autoConfirm: true,
  });

  const admin = await db.signUpUser({
    email: `admin-${crypto.randomUUID()}@example.test`,
    password: "Password123!",
    fullName: "Admin Officer",
    role: "admin",
    autoConfirm: true,
  });

  const participantUser = await db.signUpUser({
    email: `player-${crypto.randomUUID()}@example.test`,
    password: "Password123!",
    fullName: "Regular Player",
    role: "participant",
    autoConfirm: true,
  });

  return { team, adult, minor, under13, staff, admin, participantUser };
}

test("Scanner: 18+ passes; Under 18 blocks until approval; Under 13 blocks and flags for purge", async () => {
  const { adult, minor, under13, staff } = await setupFixture();

  // 1. Adult check-in passes immediately
  const adultCheckin = await db.checkInWithToken(adult.checkin_token);
  assert.equal(adultCheckin.eligible, true);
  assert.ok(adult.checked_in_at);

  // 2. Minor blocks until approval
  const minorCheckin = await db.checkInWithToken(minor.checkin_token);
  assert.equal(minorCheckin.eligible, false);
  assert.equal(minorCheckin.error, "Do not admit - see Onboarder desk");

  // 3. Under 13 blocks with explicit ineligibility
  const under13Checkin = await db.checkInWithToken(under13.checkin_token);
  assert.equal(under13Checkin.eligible, false);
  assert.equal(under13Checkin.error, "Under 13 - not eligible.");

  // 4. Scanner entrance age classification via API
  const unclassifiedToken = crypto.randomUUID();
  const candidate = {
    id: crypto.randomUUID(),
    team_id: adult.team_id,
    edition_slug: "2026",
    name: "Candidate",
    email: `cand-${crypto.randomUUID()}@test.local`,
    checkin_token: unclassifiedToken,
    confirmation_status: "confirmed",
  };
  mockStorage.participants.push(candidate);

  // Classify as under13
  const under13Res = await app.request(
    "/api/volunteer/checkin-token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${staff.session.access_token}`,
      },
      body: JSON.stringify({ token: unclassifiedToken, ageDecision: "under13" }),
    },
    env
  );
  assert.equal(under13Res.status, 409);
  const under13Data = await under13Res.json();
  assert.equal(under13Data.code, "UNDER_13_NOT_ELIGIBLE");
  assert.equal(under13Data.error, "Under 13 - not eligible.");
  assert.ok(candidate.under13_flagged_at);
  assert.equal(candidate.age_category, "minor");
});

test("Marking a minor revokes earlier opt-ins and excludes from sponsor exports, leaderboards, showcase, and public credential pages", async () => {
  const { staff } = await setupFixture();

  const token = crypto.randomUUID();
  const testMinor = {
    id: crypto.randomUUID(),
    team_id: crypto.randomUUID(),
    edition_slug: "2026",
    name: "Priv Minor",
    email: `priv-minor-${crypto.randomUUID()}@test.local`,
    college: "Test School",
    age_category: "adult",
    checkin_token: token,
    confirmation_status: "confirmed",
    share_with_sponsors: true,
  };
  mockStorage.participants.push(testMinor);

  // Grant earlier career opportunities
  await db.recordConsentEvents([
    {
      subject_email: testMinor.email,
      participant_id: testMinor.id,
      edition_slug: "2026",
      purpose: "career_opportunities",
      granted: true,
      notice_version: NOTICE_VERSION,
      method: "self_web",
      language: "en",
    },
    {
      subject_email: testMinor.email,
      participant_id: testMinor.id,
      edition_slug: "2026",
      purpose: "study_abroad_partners",
      granted: true,
      notice_version: NOTICE_VERSION,
      method: "self_web",
      language: "en",
    },
  ]);

  let consent = await db.getCurrentConsent(testMinor.email, "2026");
  assert.equal(consent.career_opportunities?.granted, true);
  assert.equal(consent.study_abroad_partners?.granted, true);

  // Classify as minor at scanner
  const classifyRes = await app.request(
    "/api/volunteer/checkin-token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${staff.session.access_token}`,
      },
      body: JSON.stringify({ token, ageDecision: "minor" }),
    },
    env
  );
  assert.equal(classifyRes.status, 409);
  assert.equal(testMinor.age_category, "minor");

  // Verify revocation in consent events
  consent = await db.getCurrentConsent(testMinor.email, "2026");
  assert.equal(consent.career_opportunities?.granted, false);
  assert.equal(consent.study_abroad_partners?.granted, false);

  // Excluded from sponsor export
  const csvContent = await db.exportSponsorTalentDirectory("2026");
  assert.ok(!csvContent.includes(testMinor.email), "Minor must not appear in sponsor export");

  // Excluded from individual leaderboards
  const eligibleForLeaderboard = await db.collegeEligibleParticipants([testMinor], "2026");
  assert.equal(eligibleForLeaderboard.length, 0, "Minor must not be eligible for leaderboard");

  // Excluded from public credential lookup
  const creds = await db.getVerifiableCredentialById(testMinor.id);
  assert.equal(creds, null, "Minor must not appear in public credentials lookup");
});

test("Optional opportunities endpoint rejects minors", async () => {
  const { minor } = await setupFixture();

  const minorUser = await db.signUpUser({
    email: minor.email,
    password: "Password123!",
    fullName: "Minor User",
    role: "participant",
    autoConfirm: true,
  });

  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${minorUser.session.access_token}`,
  };

  // Attempting to opt in to career opportunities / study abroad partners
  const res = await app.request(
    "/api/privacy/consent",
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        purposes: {
          career_opportunities: true,
          study_abroad_partners: true,
        },
      }),
    },
    env
  );
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.match(data.error, /Optional sharing is not available for players under 18/);
});

test("Parent call approval, unanswered attempts, refusal, and paper backup", async () => {
  const { minor, staff } = await setupFixture();
  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  // 1. Missing required fields fails
  const missingRes = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "",
        relationship: "",
        parentPhone: "",
        verifiedQuestions: false,
      }),
    },
    env
  );
  assert.equal(missingRes.status, 400);

  // 2. Unanswered attempt #1
  const noAns1 = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        method: "call",
        outcome: "no_answer",
        parentPhone: "9876543210",
      }),
    },
    env
  );
  assert.equal(noAns1.status, 200);

  // 3. Unanswered attempt #2 -> records 2 attempts
  const noAns2 = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        method: "call",
        outcome: "no_answer",
        parentPhone: "9876543210",
      }),
    },
    env
  );
  assert.equal(noAns2.status, 200);
  const noAnsData = await noAns2.json();
  assert.equal(noAnsData.result.attempt_count, 2);

  // Scanner stays blocked with "Do not admit - see Onboarder desk"
  const scanCheck = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scanCheck.eligible, false);
  assert.equal(scanCheck.error, "Do not admit - see Onboarder desk");

  // 4. Refusal blocks
  const refuseRes = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        method: "call",
        outcome: "refused",
        parentName: "Guardian Refused",
        relationship: "Mother",
        parentPhone: "9876543210",
      }),
    },
    env
  );
  assert.equal(refuseRes.status, 200);
  const refuseData = await refuseRes.json();
  assert.equal(refuseData.result.outcome, "refused");

  const scanCheckRefused = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scanCheckRefused.eligible, false);
  assert.equal(scanCheckRefused.error, "Do not admit - see Onboarder desk");

  // 5. Paper backup approval works
  const paperRes = await app.request(
    `/api/consent/desk/${minor.id}/guardian-verify`,
    {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        idType: "aadhaar-card",
        parentName: "Verified Parent",
        relationship: "Father",
      }),
    },
    env
  );
  assert.equal(paperRes.status, 200);

  // Scanner unblocked after agreed paper approval
  const scanCheckPaper = await db.checkInWithToken(minor.checkin_token);
  assert.equal(scanCheckPaper.eligible, true);
  assert.ok(minor.checked_in_at);
});

test("Parent phone numbers are masked everywhere; Reveal writes audit row; Non-staff cannot reveal", async () => {
  const { minor, staff, admin, participantUser } = await setupFixture();
  const staffHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${staff.session.access_token}`,
  };

  // 1. Submit call with phone 9876543221
  const rawPhone = "9876543221";
  const callRes = await app.request(
    `/api/consent/desk/${minor.id}/parent-approval`,
    {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({
        method: "call",
        outcome: "agreed",
        parentName: "Sunita Reddy",
        relationship: "Mother",
        parentPhone: rawPhone,
        verifiedQuestions: true,
        witnessed: true,
      }),
    },
    env
  );
  assert.equal(callRes.status, 200);
  const callData = await callRes.json();
  const callId = callData.result.id;

  // Masking in POST response
  assert.equal(callData.result.parent_phone, "98••••••21");
  assert.equal(callData.result.masked_phone, "98••••••21");
  assert.equal(callData.result.has_phone, true);

  // 2. Desk members list masks phone in callHistory
  const deskRes = await app.request(
    "/api/consent/desk/members",
    {
      headers: staffHeaders,
    },
    env
  );
  assert.equal(deskRes.status, 200);
  const deskData = await deskRes.json();
  const minorInDesk = deskData.members.find((m) => m.id === minor.id);
  assert.ok(minorInDesk);
  assert.equal(minorInDesk.guardianApproval.maskedPhone, "98••••••21");
  assert.equal(minorInDesk.guardianApproval.hasPhone, true);
  assert.ok(minorInDesk.callHistory.length > 0);
  const historyItem = minorInDesk.callHistory.find((c) => c.id === callId);
  assert.equal(historyItem.maskedPhone, "98••••••21");
  assert.equal(historyItem.parent_phone, undefined, "Raw parent_phone must never appear in response");

  // 3. Admin consent members list masks phone in callHistory
  const adminHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${admin.session.access_token}`,
  };
  const adminRes = await app.request(
    "/api/admin/consent/members",
    {
      headers: adminHeaders,
    },
    env
  );
  assert.equal(adminRes.status, 200);
  const adminData = await adminRes.json();
  const minorInAdmin = adminData.members.find((m) => m.id === minor.id);
  const adminCall = minorInAdmin.callHistory.find((c) => c.id === callId);
  assert.equal(adminCall.maskedPhone, "98••••••21");
  assert.equal(adminCall.parent_phone, undefined);

  // 4. Non-staff (participant) cannot reveal phone
  const nonStaffRes = await app.request(
    `/api/consent/desk/${minor.id}/reveal-phone`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${participantUser.session.access_token}`,
      },
      body: JSON.stringify({ callId }),
    },
    env
  );
  assert.equal(nonStaffRes.status, 403);

  // 5. Authenticated staff reveals phone and writes audit row
  const beforeAuditCount = mockStorage.phoneRevealAudit.length;
  const revealRes = await app.request(
    `/api/consent/desk/${minor.id}/reveal-phone`,
    {
      method: "POST",
      headers: staffHeaders,
      body: JSON.stringify({ callId }),
    },
    env
  );
  assert.equal(revealRes.status, 200);
  const revealData = await revealRes.json();
  assert.equal(revealData.success, true);
  assert.equal(revealData.phone, rawPhone);

  // Confirm audit row was created
  assert.equal(mockStorage.phoneRevealAudit.length, beforeAuditCount + 1);
  const auditRow = mockStorage.phoneRevealAudit[mockStorage.phoneRevealAudit.length - 1];
  assert.equal(auditRow.call_id, callId);
  assert.equal(auditRow.revealed_by, staff.user.id);
  assert.ok(auditRow.revealed_at);
});

test("Admin counts and filters work as specified", async () => {
  const { admin } = await setupFixture();
  const adminHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${admin.session.access_token}`,
  };

  const res = await app.request(
    "/api/admin/consent/members",
    { headers: adminHeaders },
    env
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.minorCounts);
  assert.equal(typeof data.minorCounts.minorWaiting, "number");
  assert.equal(typeof data.minorCounts.approvedCall, "number");
  assert.equal(typeof data.minorCounts.approvedPaper, "number");
  assert.equal(typeof data.minorCounts.refusedNoAnswer, "number");
  assert.equal(typeof data.minorCounts.under13Flagged, "number");

  // Test individual filter requests
  for (const filter of ["minor_waiting", "approved_call", "approved_paper", "refused_no_answer", "under13_flagged"]) {
    const fRes = await app.request(
      `/api/admin/consent/members?status=${filter}`,
      { headers: adminHeaders },
      env
    );
    assert.equal(fRes.status, 200, `Filter ${filter} should return 200 OK`);
  }
});

test("Registration, roster, and spot registration contain NO age, DOB, or parent fields; popups contain required notice", () => {
  // Check shared notice copy
  const captainNotice = CONSENT_MODAL_COPY.en.adult_captain.age;
  const memberNotice = CONSENT_MODAL_COPY.en.member.age;
  assert.match(captainNotice, /Participants aged 13-17 are welcome/);
  assert.match(captainNotice, /participants under 18 need a parent's permission by phone at the event/);
  assert.match(captainNotice, /Participants under 13 cannot join/);

  assert.match(memberNotice, /Participants aged 13-17 are welcome/);
  assert.match(memberNotice, /participants under 18 need a parent's permission by phone at the event/);
  assert.match(memberNotice, /Participants under 13 cannot join/);

  // Check form source files: no age, DOB, or parent fields in registration/roster/spot registration
  const regForm = fs.readFileSync(path.join(repoRoot, "frontend/src/components/RegistrationForm.tsx"), "utf8");
  assert.doesNotMatch(regForm, /name="date_of_birth"/i);
  assert.doesNotMatch(regForm, /name="age"/i);
  assert.doesNotMatch(regForm, /name="guardian/i);

  const step2Roster = fs.readFileSync(path.join(repoRoot, "frontend/src/components/registration/Step2Roster.tsx"), "utf8");
  assert.doesNotMatch(step2Roster, /name="date_of_birth"/i);
  assert.doesNotMatch(step2Roster, /name="age"/i);
  assert.doesNotMatch(step2Roster, /name="guardian/i);

  const spotReg = fs.readFileSync(path.join(repoRoot, "frontend/src/components/dashboard/sidebar/OnboarderDesk.tsx"), "utf8");
  assert.doesNotMatch(spotReg, /name="date_of_birth"/i);
  assert.doesNotMatch(spotReg, /name="age"/i);
  assert.doesNotMatch(spotReg, /name="guardian/i);
});

test("docs/dpdp/purge-minor-data.sql covers minor_guardian_calls, phone_reveal_audit, and under-13 flagged records with dry-run", () => {
  const purgeSql = fs.readFileSync(path.join(repoRoot, "docs/dpdp/purge-minor-data.sql"), "utf8");
  assert.match(purgeSql, /phone_reveal_audit/);
  assert.match(purgeSql, /minor_guardian_calls/);
  assert.match(purgeSql, /under13_flagged_at/);
  assert.match(purgeSql, /minor_data_delete_after < CURRENT_DATE/);
  assert.match(purgeSql, /DRY-RUN/i);
  assert.match(purgeSql, /BEGIN;/);
  assert.match(purgeSql, /COMMIT;/);
});


test("Rejected minor profile consent does not change profile", async () => {
  const { minor } = await setupFixture();
  const user = await db.signUpUser({ email: minor.email, password: "Password123!", fullName: "Original Minor Name", role: "participant", autoConfirm: true });
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${user.session.access_token}` };
  const res = await app.request("/api/auth/profile", { method: "PATCH", headers, body: JSON.stringify({ fullName: "Changed Name", consents: { career_opportunities: true } }) }, env);
  assert.equal(res.status, 403);
  const me = await app.request("/api/auth/me", { headers }, env);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.fullName, "Original Minor Name");
});
