import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseService, mockStorage } from "../src/services/supabase.ts";
import {
  consentEvents,
  consentEvidence,
  modalConsentEvents,
  NOTICE_VERSION,
} from "../src/services/consent.ts";
import { consentTestSalt } from "./fixtures/dpdp.mjs";
import {
  RequiredConsentSchema,
  PrivacyConsentInputSchema,
} from "../src/types/index.ts";
import { allChoices } from "../../shared/consent.ts";
const db = new DatabaseService({
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
});
const evidence = { ip_hash: "a".repeat(64), user_agent_hash: "b".repeat(64) };
test("consent hashing is salted, stable and fails closed without salt", async () => {
  const headers = new Headers({
    "cf-connecting-ip": "192.0.2.1",
    "user-agent": "test",
  });
  const hash = await consentEvidence(headers, consentTestSalt);
  assert.equal(hash.ip_hash.length, 64);
  assert.notEqual(
    hash.ip_hash,
    (await consentEvidence(headers, consentTestSalt + "x")).ip_hash,
  );
  await assert.rejects(consentEvidence(headers));
});
test("required purposes reject missing, false and unknown client fields", () => {
  assert.equal(
    RequiredConsentSchema.safeParse({
      event_processing: true,
      age_18_declaration: false,
    }).success,
    false,
  );
  assert.equal(
    PrivacyConsentInputSchema.safeParse({
      purposes: { career_opportunities: true },
      notice_version: "forged",
    }).success,
    false,
  );
  assert.equal(
    RequiredConsentSchema.safeParse(
      allChoices({
        event_processing: true,
        age_18_declaration: true,
        college_sharing: true,
      })
    ).success,
    true,
  );
});
test("modal event batches record only affirmative purposes for each variant", () => {
  const captain = modalConsentEvents(
    "captain@example.test", "2026", {}, "self_web", evidence,
  );
  assert.deepEqual(
    captain.map((event) => event.purpose).sort(),
    ["age_18_declaration", "college_sharing", "event_media", "event_processing"].sort(),
  );
  const member = modalConsentEvents(
    "member@example.test", "2026",
    { career_opportunities: true, study_abroad_partners: true },
    "member_link", evidence, undefined, undefined, false,
  );
  assert.deepEqual(
    member.map((event) => event.purpose).sort(),
    ["event_processing", "college_sharing", "event_media", "career_opportunities", "study_abroad_partners"].sort(),
  );
  assert.equal(member.some((event) => event.purpose === "age_18_declaration"), false);
});
test("latest consent, atomic compatibility flags, withdrawal and legacy exclusion", async () => {
  const email = "ledger@example.test";
  mockStorage.profiles.push({
    id: "ledger-user",
    email,
    share_with_sponsors: false,
  });
  mockStorage.participants.push({
    id: "ledger-member",
    email,
    name: "Ledger Builder",
    confirmation_status: "confirmed",
    edition_slug: "2026",
    share_with_sponsors: false,
  });
  mockStorage.participants.push({
    id: "wrong-edition",
    email: "other@example.test",
    name: "Other Year",
    edition_slug: "2025",
    share_with_sponsors: true,
  });
  const profile = mockStorage.profiles.at(-1),
    member = mockStorage.participants.at(-2);
  await db.recordConsentEvents(
    consentEvents(
      email,
      "2026",
      {
        event_processing: true,
        age_18_declaration: true,
        career_opportunities: true,
      },
      "self_web",
      evidence,
    ),
  );
  assert.equal(profile.share_with_sponsors, true);
  assert.equal(member.share_with_sponsors, true);
  assert.match(await db.exportSponsorTalentDirectory("2026"), /Ledger Builder/);
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2025"),
    /Ledger Builder/,
  );
  const before = mockStorage.consentEvents.length;
  await assert.rejects(
    db.recordConsentEvents([
      ...consentEvents(
        email,
        "2026",
        { career_opportunities: false },
        "withdrawal_page",
        evidence,
      ),
      { subject_email: email, purpose: "invalid" },
    ]),
  );
  assert.equal(mockStorage.consentEvents.length, before);
  assert.equal(member.share_with_sponsors, true);
  await db.recordConsentEvents(
    consentEvents(
      email,
      "2026",
      { career_opportunities: false },
      "withdrawal_page",
      evidence,
    ),
  );
  assert.equal(profile.share_with_sponsors, false);
  assert.equal(member.share_with_sponsors, false);
  assert.equal(
    (await db.getCurrentConsent(email, "2026")).career_opportunities.granted,
    false,
  );
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    /Ledger Builder/,
  );
  mockStorage.consentEvents.push({
    ...consentEvents(
      email,
      "2026",
      { career_opportunities: true },
      "self_web",
      evidence,
    )[0],
    notice_version: "legacy",
    method: "legacy_import",
    created_at: "2099-01-01",
  });
  member.share_with_sponsors = true;
  assert.doesNotMatch(
    await db.exportSponsorTalentDirectory("2026"),
    /Ledger Builder/,
  );
  assert.equal(NOTICE_VERSION, "v2-2026-11-conduct");
});
