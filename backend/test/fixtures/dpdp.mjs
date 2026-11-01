export const requiredConsents = {
  event_processing: true,
  age_18_declaration: true,
};
export const consentTestSalt = "local-consent-test-salt-at-least-32-characters";
// Explicit confirmation/college-sharing fixtures for suites about rankings, not consent.
export function grantFixtureConsent(storage) {
  for (const p of storage.participants) {
    if (!p.email) continue;
    p.confirmation_status = "confirmed";
    for (const purpose of [
      "event_processing",
      "age_18_declaration",
      "college_sharing",
    ]) {
      storage.consentEvents.push({
        subject_email: p.email.toLowerCase(),
        edition_slug: p.edition_slug || "2026",
        purpose,
        granted: true,
        notice_version: "v1-2026-11",
        language: "en",
        method: "self_web",
        created_at: new Date().toISOString(),
      });
    }
  }
}
