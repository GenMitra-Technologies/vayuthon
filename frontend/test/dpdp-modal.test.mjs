import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path) => readFileSync(resolve(root, path), "utf8");

test("ConsentModal starts optional sharing off and gates agree until the notice is read", () => {
  const modal = source("src/components/privacy/ConsentModal.tsx");
  assert.match(modal, /useState\(false\).*optional|const \[optional, setOptional\] = useState\(false\)/s);
  assert.match(modal, /disabled=\{!read\}/);
  assert.match(modal, /onScroll=\{e=>\{.*setRead\(true\)/s);
});

test("registration and signup contain no page-level consent checkbox component", () => {
  for (const path of [
    "src/components/registration/Step3Review.tsx",
    "src/components/auth/RegisterForm.tsx",
  ]) {
    const file = source(path);
    assert.doesNotMatch(file, /ConsentFields/);
    assert.doesNotMatch(file, /type=["']checkbox["']/);
    assert.match(file, /ConsentModal/);
  }
});

test("removed guardian routes have no frontend page and no backend route", () => {
  assert.equal(existsSync(resolve(root, "src/pages/guardian/[token].astro")), false);
  assert.equal(existsSync(resolve(root, "../backend/src/routes/guardian-consent.ts")), false);
});
