import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseService, mockStorage } from "../src/services/supabase.ts";
import { consentEvents, sha256 } from "../src/services/consent.ts";
import app from "../src/index.ts";
import { consentTestSalt } from "./fixtures/dpdp.mjs";
const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  CONSENT_HASH_SALT: consentTestSalt,
};
const db = new DatabaseService(env);
const evidence = { ip_hash: "a".repeat(64), user_agent_hash: "b".repeat(64) };
const choices = {
  event_processing: true,
  age_18_declaration: true,
  career_opportunities: true,
  college_sharing: true,
};
const memberChoices = {
  event_processing: true,
  college_sharing: true,
  event_media: true,
};
async function fixture() {
  const teamId = crypto.randomUUID(),
    captainEmail = `${teamId}@captain.test`,
    email = `${teamId}@member.test`;
  mockStorage.config.event_date = "2026-12-19";
  mockStorage.config.duration_hours = 24;
  mockStorage.teams.push({
    id: teamId,
    team_name: `Confirm ${teamId}`,
    edition_slug: "2026",
    captain_email: captainEmail,
  });
  const captain = {
    id: crypto.randomUUID(),
    team_id: teamId,
    team_name: `Confirm ${teamId}`,
    edition_slug: "2026",
    name: "Captain Person",
    email: captainEmail,
    phone: "9876543210",
    is_captain: true,
    confirmation_status: "pending",
  };
  const member = {
    id: crypto.randomUUID(),
    team_id: teamId,
    team_name: `Confirm ${teamId}`,
    edition_slug: "2026",
    name: "Member Person",
    email,
    phone: "9876541234",
    college: "Test College",
    confirmation_status: "pending",
  };
  mockStorage.participants.push(captain, member);
  await db.recordConsentEvents(
    consentEvents(captainEmail, "2026", choices, "self_web", evidence),
  );
  const links = await db
    .confirmations()
    .initialize(teamId, captainEmail, evidence);
  return {
    captain,
    member,
    link: links.find((l) => l.participantId === member.id),
    teamId,
  };
}
test("hashed tokens reveal only first name/college, confirm once and flag matching device", async () => {
  const { member, captain, link } = await fixture();
  assert.equal(captain.confirmation_status, "confirmed");
  assert.equal(link.token.length, 64);
  assert.equal(member.confirmation_token_hash, await sha256(link.token));
  assert.notEqual(member.confirmation_token_hash, link.token);
  const res = await app.request(`/api/consent/confirm/${link.token}`, {}, env);
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(
    Object.keys(data).sort(),
    ["firstName", "college", "notice", "labels"].sort(),
  );
  assert.equal(data.firstName, "Member");
  const result = await db.confirmations().confirm({
    token: link.token,
    verification: "1234",
    choices: memberChoices,
    method: "member_link",
    evidence,
  });
  assert.equal(result.success, true);
  assert.equal(member.same_device_as_captain, true);
  assert.equal(member.confirmation_token_hash, null);
  assert.equal(member.confirmation_status, "confirmed");
  assert.equal(
    (
      await db.confirmations().confirm({
        token: link.token,
        verification: "1234",
        choices: memberChoices,
        method: "member_link",
        evidence,
      })
    ).success,
    false,
  );
  assert.equal(await db.confirmations().lookup(link.token), null);
  assert.equal(
    (await db.getCurrentConsent(member.email, "2026")).event_processing.method,
    "member_link",
  );
});
test("wrong-phone lockout and regenerate invalidates old token", async () => {
  const { member, link } = await fixture();
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await db.confirmations().confirm({
          token: link.token,
          verification: "0000",
          choices: memberChoices,
          method: "member_link",
          evidence,
        })
      ).success,
      false,
    );
  assert.equal(member.confirmation_attempts, 5);
  assert.equal(await db.confirmations().lookup(link.token), null);
  assert.equal(
    (
      await db.confirmations().confirm({
        token: link.token,
        verification: "1234",
        choices: memberChoices,
        method: "member_link",
        evidence,
      })
    ).success,
    false,
  );
  const newLink = await db.confirmations().createLink(member.id);
  assert.notEqual(newLink.token, link.token);
  assert.equal(member.confirmation_attempts, 0);
  assert.equal(await db.confirmations().lookup(link.token), null);
  assert.ok(await db.confirmations().lookup(newLink.token));
});
test("member modal derives the current phone suffix and never records an adult declaration", async () => {
  const { member, link } = await fixture();
  member.phone = "9000012345"; // edited after the captain created the link
  const result = await db.confirmations().confirm({
    token: link.token,
    choices: { ...memberChoices, career_opportunities: true, study_abroad_partners: true },
    method: "member_link",
    evidence,
  });
  assert.equal(result.success, true);
  const purposes = mockStorage.consentEvents
    .filter((event) => event.participant_id === member.id)
    .map((event) => event.purpose)
    .sort();
  assert.deepEqual(purposes, ["career_opportunities", "college_sharing", "event_media", "event_processing", "study_abroad_partners"].sort());
});
test("member-link endpoint rejects optional sharing for a participant marked minor", async () => {
  const { member, link } = await fixture();
  member.age_category = "minor";
  const response = await app.request(`/api/consent/confirm/${link.token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      consents: { ...memberChoices, career_opportunities: true, study_abroad_partners: true },
    }),
  }, env);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Optional sharing is not available/);
  assert.equal(member.confirmation_status, "pending");
});
test("expiry rejects confirmation and same network with different browser is not flagged", async () => {
  const { member, link } = await fixture();
  member.confirmation_expires_at = "2000-01-01";
  assert.equal(
    (
      await db.confirmations().confirm({
        token: link.token,
        verification: "1234",
        choices: memberChoices,
        method: "member_link",
        evidence,
      })
    ).success,
    false,
  );
  const fresh = await db.confirmations().createLink(member.id);
  assert.equal(
    (
      await db.confirmations().confirm({
        token: fresh.token,
        verification: "1234",
        choices: memberChoices,
        method: "member_link",
        evidence: { ...evidence, user_agent_hash: "c".repeat(64) },
      })
    ).success,
    true,
  );
  assert.equal(member.same_device_as_captain, false);
});
test("concurrent token replay permits exactly one confirmation", async () => {
  const { link } = await fixture();
  const results = await Promise.all(
    [1, 2].map(() =>
      db.confirmations().confirm({
        token: link.token,
        verification: "1234",
        choices: memberChoices,
        method: "member_link",
        evidence,
      }),
    ),
  );
  assert.equal(results.filter((r) => r.success).length, 1);
});
test("pending cannot enter exports or college sharing even with valid optional grants; withdrawal removes confirmed member", async () => {
  const { member, link } = await fixture();
  await db.recordConsentEvents(
    consentEvents(member.email, "2026", choices, "self_web", evidence),
  );
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    new RegExp(member.email),
  );
  assert.equal((await db.collegeEligibleParticipants([member])).length, 0);
  await db.confirmations().confirm({
    token: link.token,
    verification: "1234",
    choices: memberChoices,
    method: "member_link",
    evidence,
  });
  assert.match(
    await db.exportSponsorTalentDirectory("2026"),
    new RegExp(member.email),
  );
  assert.equal((await db.collegeEligibleParticipants([member])).length, 1);
  await db.recordConsentEvents(
    consentEvents(
      member.email,
      "2026",
      { career_opportunities: false, college_sharing: false },
      "withdrawal_page",
      evidence,
    ),
  );
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    new RegExp(member.email),
  );
  assert.equal((await db.collegeEligibleParticipants([member])).length, 0);
});
test("member cannot generate a peer link, unauthenticated desk confirmation is denied", async () => {
  const { member } = await fixture();
  const res = await app.request(
    `/api/consent/members/${member.id}/link`,
    { method: "POST" },
    env,
  );
  assert.equal(res.status, 401);
  const desk = await app.request(
    `/api/consent/desk/${member.id}`,
    {
      method: "POST",
      body: JSON.stringify({ consents: choices }),
      headers: { "Content-Type": "application/json" },
    },
    env,
  );
  assert.equal(desk.status, 401);
});
test("removed guardian API routes return 404", async () => {
  const response = await app.request("/api/guardian/unused-token", {}, env);
  assert.equal(response.status, 404);
});
test("three-member HTTP flow: captain links, independent confirmation, withdrawal and export", async () => {
  const suffix = crypto.randomUUID(),
    email = `captain-${suffix}@example.test`,
    memberEmail = `member-${suffix}@example.test`;
  const headers = { "Content-Type": "application/json" };
  async function post(path, body, extra = {}) {
    return app.request(
      path,
      {
        method: "POST",
        headers: { ...headers, ...extra },
        body: JSON.stringify(body),
      },
      env,
    );
  }
  mockStorage.config.status = "REGISTRATION_OPEN";
  Object.assign(mockStorage.config, { registration_fee: 499, public_checkout_enabled: true, enabled_payment_gateways: ['razorpay', 'cashfree'] });
  const account = await post("/api/auth/register", {
    email,
    password: "Password123!",
    fullName: "Captain Test",
    phone: "9876543210",
    role: "captain",
    consents: choices,
  });
  assert.equal(account.status, 201);
  const captainAccount = await account.json();
  const captainHeaders = {
    Authorization: `Bearer ${captainAccount.session.access_token}`,
  };
  const people = [
    { name: "Captain Test", email, isCaptain: true },
    { name: "Member One", email: memberEmail },
    { name: "Member Two", email: `other-${suffix}@example.test` },
  ].map((p) => ({
    ...p,
    phone: "9876541234",
    college: "Test College",
    degree: "BTech",
    graduationYear: 2026,
  }));
  const registered = await post(
    "/api/registrations",
    {
      teamName: `Squad ${suffix}`,
      plan: 'team_pass',
      problemStatementTitle: "A consent-aware test project",
      participants: people,
      captainConsent: true,
      consents: choices,
    },
    captainHeaders,
  );
  assert.equal(registered.status, 201, await registered.clone().text());
  const team = await registered.json();
  assert.equal(team.memberLinks.length, 3);
  assert.equal(team.memberLinks.filter((l) => l.token).length, 2);
  assert.equal(team.memberLinks[0].confirmationStatus, "confirmed");
  const memberLink = team.memberLinks.find((l) => l.name === "Member One");
  const confirmation = await post(`/api/consent/confirm/${memberLink.token}`, {
    verification: "1234",
    consents: { ...memberChoices, career_opportunities: true, study_abroad_partners: true },
  });
  assert.equal(confirmation.status, 200);
  assert.match(
    await db.exportSponsorTalentDirectory("2026"),
    new RegExp(memberEmail),
  );
  const pending = mockStorage.participants.find(
    (p) => p.email === people[2].email,
  );
  assert.equal(pending.confirmation_status, "pending");
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    new RegExp(pending.email),
  );
  const signup = await post("/api/auth/register", {
    email: memberEmail,
    password: "Password123!",
    fullName: "Member One",
    phone: "9876543210",
    consents: choices,
  });
  assert.equal(signup.status, 201);
  const user = await signup.json();
  const rejectedGuardian = await post(
    "/api/privacy/consent",
    { purposes: { guardian_consent_participation: true } },
    { Authorization: `Bearer ${user.session.access_token}` },
  );
  assert.equal(rejectedGuardian.status, 400);
  const priorGuardianEvents = mockStorage.consentEvents.filter(e =>
    e.subject_email === memberEmail && e.purpose === "guardian_consent_participation").length;
  const withdrawal = await post(
    "/api/privacy/consent",
    {
      purposes: {
        career_opportunities: false,
        study_abroad_partners: false,
        college_sharing: false,
        event_processing: true,
        event_media: false,
        age_18_declaration: true,
        guardian_consent_participation: false,
      },
    },
    { Authorization: `Bearer ${user.session.access_token}` },
  );
  assert.equal(withdrawal.status, 200);
  const saved = mockStorage.consentEvents.filter(e =>
    e.subject_email === memberEmail && e.method === "withdrawal_page");
  assert.equal(saved.length, 6);
  assert.equal(saved.some(e => e.purpose === "guardian_consent_participation"), false);
  assert.equal(mockStorage.consentEvents.filter(e =>
    e.subject_email === memberEmail && e.purpose === "guardian_consent_participation").length, priorGuardianEvents);
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    new RegExp(memberEmail),
  );
  const peerLink = await post(
    `/api/consent/members/${pending.id}/link`,
    {},
    { Authorization: `Bearer ${user.session.access_token}` },
  );
  assert.equal(peerLink.status, 403);
  const regen = await post(
    `/api/consent/members/${pending.id}/link`,
    {},
    captainHeaders,
  );
  assert.equal(regen.status, 200);
  const old = team.memberLinks.find((l) => l.name === "Member Two");
  assert.equal(await db.confirmations().lookup(old.token), null);
});
test("account self-confirmation and named staff desk consent record the correct method and actor", async () => {
  const self = await fixture();
  const account = await db.signUpUser({
    email: self.member.email,
    password: "Password123!",
    fullName: self.member.name,
    role: "participant",
    autoConfirm: true,
  });
  const response = await app.request(
    "/api/consent/self",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${account.session.access_token}`,
      },
      body: JSON.stringify({ consents: choices }),
    },
    env,
  );
  assert.equal(response.status, 200);
  assert.equal(
    (await db.getCurrentConsent(self.member.email, "2026")).event_processing
      .method,
    "self_web",
  );
  const desk = await fixture();
  const staff = await db.signUpUser({
    email: `staff-${crypto.randomUUID()}@example.test`,
    password: "Password123!",
    fullName: "Named Onboarder",
    role: "onboarder",
    autoConfirm: true,
  });
  const recorded = await app.request(
    `/api/consent/desk/${desk.member.id}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${staff.session.access_token}`,
      },
      body: JSON.stringify({ consents: choices }),
    },
    env,
  );
  assert.equal(recorded.status, 200);
  const event = (await db.getCurrentConsent(desk.member.email, "2026"))
    .event_processing;
  assert.equal(event.method, "onboarder_desk");
  assert.equal(event.recorded_by, staff.user.id);
  assert.equal(desk.member.confirmation_status, "confirmed");
});
