import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Event structured data includes the real squad registration offer", async () => {
  const layout = await readFile(
    new URL("../src/layouts/Layout.astro", import.meta.url),
    "utf8",
  );

  assert.match(layout, /offers:\s*\{[\s\S]*?'@type': 'Offer'/);
  assert.match(layout, /url: `\$\{siteUrl\}\/dashboard\?action=register`/);
  assert.match(layout, /price: eventData\.squad\.fee/);
  assert.match(layout, /priceCurrency: 'INR'/);
  assert.doesNotMatch(layout, /offers:\s*\{[\s\S]*?availability:/);
  assert.match(layout, /startDate: eventData\.dates\.start/);
  assert.match(layout, /endDate: eventData\.dates\.end/);
  assert.match(layout, /\.\.\.\(isHomePage \? \[\{/);
  assert.match(layout, /!noindex && <script type="application\/ld\+json"/);
});
