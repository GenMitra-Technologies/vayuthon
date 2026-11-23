import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path) => readFileSync(resolve(root, path), "utf8");

test("New page /desk/consent exists and uses DashboardLayout and DeskConsentStation", () => {
  assert.equal(existsSync(resolve(root, "src/pages/desk/consent.astro")), true);
  const page = source("src/pages/desk/consent.astro");
  assert.match(page, /DashboardLayout/);
  assert.match(page, /DeskConsentStation/);
});

test("Old dashboard placement is gone from OnboarderDesk and replaced with link", () => {
  const desk = source("src/components/dashboard/sidebar/OnboarderDesk.tsx");
  assert.doesNotMatch(desk, /<DeskConsent/);
  assert.match(desk, /href=["']\/desk\/consent["']/);
});

test("DashboardSidebar includes Desk Consent navigation link for onboarder and admin", () => {
  const sidebar = source("src/components/dashboard/DashboardSidebar.tsx");
  assert.match(sidebar, /href=["']\/desk\/consent["']/);
  assert.match(sidebar, /Desk Consent/);
});

test("DeskConsentStation enforces role access checks and handles URL preselection", () => {
  const station = source("src/components/privacy/DeskConsentStation.tsx");
  // Allowed roles check
  assert.match(station, /ALLOWED_ROLES\s*=\s*\[.*["']onboarder["'].*["']coordinator["'].*["']admin["']/);
  // Denied access feedback
  assert.match(station, /No Access to Desk Consent/);
  // URL preselection
  assert.match(station, /window\.location\.search/);
  assert.match(station, /params\.get\(["'](id|participantId)["']\)/);
  // Camera QR scanner
  assert.match(station, /useQrCamera/);
  assert.match(source("src/components/dashboard/useQrCamera.ts"), /Html5Qrcode/);
});

test("VolunteerScanner provides Send to Onboarder desk button linking to /desk/consent", () => {
  const scanner = source("src/components/dashboard/sidebar/VolunteerScanner.tsx");
  assert.match(scanner, /Send to Onboarder desk/);
  assert.match(scanner, /\/desk\/consent/);
});
