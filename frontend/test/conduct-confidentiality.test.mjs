import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  CONDUCT_PRIVACY_NOTICE,
  CONSENT_NOTICE,
  NOTICE_VERSION,
} from "../../shared/consent.ts";
test("conduct data-use sentence and bumped notice reach the privacy page and active modal", () => {
  const sentence =
    "We may collect and use information about participants' conduct, teamwork, punctuality and compliance with event guidelines for event administration and recognition.";
  assert.equal(CONDUCT_PRIVACY_NOTICE, sentence);
  assert.ok(CONSENT_NOTICE.includes(sentence));
  assert.equal(NOTICE_VERSION, "v2-2026-11-conduct");
  for (const path of [
    "../src/pages/privacy.astro",
    "../src/components/privacy/ConsentModal.tsx",
  ])
    assert.match(
      readFileSync(new URL(path, import.meta.url), "utf8"),
      /\{CONDUCT_PRIVACY_NOTICE\}/,
    );
  assert.match(
    readFileSync(
      new URL("../src/pages/privacy.astro", import.meta.url),
      "utf8",
    ),
    /TODO: legal review/,
  );
});
test("public Astro pages contain no internal conduct methodology or standings", () => {
  const root = new URL("../src/pages/", import.meta.url);
  for (const file of readdirSync(root).filter((f) => f.endsWith(".astro"))) {
    const source = readFileSync(new URL(file, root), "utf8");
    assert.doesNotMatch(
      source,
      /conduct_marks|conduct_settings|Conduct Score.*Conduct Weight|conduct.*\/100|conduct.*deduction.*points/i,
      file,
    );
  }
});
