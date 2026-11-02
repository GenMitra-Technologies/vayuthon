import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import app from "../backend/src/index.ts";
import {
  DatabaseService,
  mockStorage,
} from "../backend/src/services/supabase.ts";
import { fixture } from "../backend/test/helpers/conduct-fixture.mjs";
const env = {
  ENVIRONMENT: "test",
  USE_MOCK_STORAGE: "true",
  EDITION_SLUG: "2026",
  CONSENT_HASH_SALT: "local-browser-test-only-consent-salt-32-plus",
  ADMIN_API_TOKEN: "local-browser-test-only-admin-credential-32-plus",
};
const db = new DatabaseService(env),
  actor = "11111111-1111-4111-8111-111111111110",
  team = "11111111-1111-4111-8111-111111111111";
const user = {
  id: actor,
  fullName: "Demo Organiser",
  email: "organiser@example.test",
  role: "admin",
};
mockStorage.profiles.push({
  id: actor,
  full_name: user.fullName,
  email: user.email,
  role: "admin",
});
mockStorage.teams.push({
  id: team,
  team_name: "Conduct Demo Builders",
  public_id: "VAYU26-DEMO",
  edition_slug: "2026",
  status: "confirmed",
  captain_email: "captain@example.test",
});
mockStorage.participants.push({
  id: "22222222-2222-4222-8222-222222222222",
  name: "Demo Builder",
  team_id: team,
  edition_slug: "2026",
  email: "builder@example.test",
  age_category: "minor",
});
const subjects = await db.getConductSubjects("2026");
await db.conduct().write("2026", actor, "configure", fixture(), 0, subjects);
await db.conduct().write("2026", actor, "lock", {}, 1, subjects);
const out = "docs/dpdp/ui-screens";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const width of [390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    await context.addInitScript((u) => {
      localStorage.setItem("vayuthon_user", JSON.stringify(u));
      localStorage.setItem("vayuthon_token", `mock-jwt-${u.id}`);
      localStorage.setItem("vayuthon_admin_subview", "dashboard");
    }, user);
    let offline = false;
    await context.route("**/api/**", async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (
        offline &&
        url.pathname === "/api/admin/conduct" &&
        request.method() === "POST"
      )
        return route.abort("failed");
      const response = await app.request(
        url.pathname + url.search,
        {
          method: request.method(),
          headers: request.headers(),
          ...(request.method() !== "GET"
            ? { body: request.postData() || undefined }
            : {}),
        },
        env,
      );
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (process.env.CONDUCT_BEFORE_URL) {
      await page.goto(`${process.env.CONDUCT_BEFORE_URL}/dashboard#admin`);
      await page
        .getByRole("heading", { name: "Command Center", exact: false })
        .waitFor({ timeout: 10000 })
        .catch(() => {});
      await page.addStyleTag({
        content: "astro-dev-toolbar { display: none !important; }",
      });
      await page.screenshot({
        path: `${out}/conduct-before-${width}.png`,
        fullPage: true,
      });
    }
    await page.goto(
      `${process.env.CONDUCT_UI_URL || "http://localhost:4321"}/dashboard#admin/conduct`,
    );
    await page.getByRole("heading", { name: "Record an evaluation" }).waitFor();
    const screenshot = () =>
      page.screenshot({
        path: `${out}/conduct-after-evaluate-${width}.png`,
        fullPage: true,
      });
    await screenshot();
    await page.getByLabel("Team", { exact: true }).selectOption(team);
    await page
      .getByLabel("Evaluation item", { exact: true })
      .selectOption(width === 390 ? "detailed-0" : "detailed-1");
    await page.getByLabel("Round", { exact: true }).selectOption("opening");
    const points = page.getByLabel("Points", { exact: true });
    await points.fill("999");
    if ((await points.inputValue()) !== "15")
      throw Error("Points input did not clamp to the criterion maximum");
    await points.fill("2");
    await page
      .getByLabel("Observation", { exact: true })
      .fill("Arrived after the announced opening time.");
    offline = true;
    await page
      .getByRole("button", { name: "Confirm evaluation", exact: true })
      .click();
    await page.getByText("1 pending evaluation(s)", { exact: true }).waitFor();
    await page.reload();
    await page.getByText("1 pending evaluation(s)", { exact: true }).waitFor();
    offline = false;
    await page
      .getByRole("button", { name: "Retry pending submissions" })
      .click();
    await page
      .getByText("Pending evaluations synced.", { exact: true })
      .waitFor();
    const recorded = (await db.conduct().state("2026")).marks.filter(
      (m) => m.team_id === team,
    );
    if (recorded.length !== (width === 390 ? 1 : 2))
      throw Error("Expected persisted evaluation after retry");
    await page
      .getByRole("tab", { name: "Team standings", exact: true })
      .click();
    await page
      .getByRole("row")
      .filter({ hasText: "Conduct Demo Builders" })
      .waitFor();
    if (
      !(await page
        .getByRole("row")
        .filter({ hasText: "Conduct Demo Builders" })
        .getByText(width === 390 ? "2.00" : "4.00", { exact: true })
        .count())
    )
      throw Error("Admin total did not reflect the clamped evaluation");
    await page.addStyleTag({
      content: "astro-dev-toolbar { display: none !important; }",
    });
    await page.screenshot({
      path: `${out}/conduct-after-standings-${width}.png`,
      fullPage: true,
    });
    for (const name of [
      "Recognition",
      "Rubric & rounds",
      "Mark history",
      "Combined preview",
    ]) {
      await page.getByRole("tab", { name, exact: true }).click();
      if ((await page.getByRole("tabpanel").count()) !== 1)
        throw Error("Invalid panel visibility");
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        )
      )
        throw Error(`Overflow at ${width} ${name}`);
    }
    await page.getByRole("tab", { name: "Mark history", exact: true }).click();
    await page.addStyleTag({
      content: "astro-dev-toolbar { display: none !important; }",
    });
    await page.screenshot({
      path: `${out}/conduct-after-history-${width}.png`,
      fullPage: true,
    });
    if (errors.length) throw Error(errors.join("; "));
    results.push({
      width,
      offlineReloadRetry: "pass",
      persistedMarks: recorded.length,
      adminTotal: "pass",
      tabs: "pass",
      overflow: "pass",
      pageErrors: errors,
    });
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  `${out}/conduct-verification.json`,
  JSON.stringify(results, null, 2),
);
console.log(JSON.stringify(results));
