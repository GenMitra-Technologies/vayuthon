import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Event structured data includes both per-team registration offers", async () => {
  const layout = await readFile(
    new URL("../src/layouts/Layout.astro", import.meta.url),
    "utf8",
  );

  assert.match(layout, /offers: eventData\.squad\.plans\.map/);
  assert.match(layout, /url: `\$\{siteUrl\}\/dashboard\/\?action=register`/);
  assert.match(layout, /price: plan\.price/);
  assert.match(layout, /priceCurrency: 'INR'/);
  assert.match(layout, /priceCurrency: 'INR'[\s\S]*?availability:/);
  assert.match(layout, /startDate: eventData\.dates\.start/);
  assert.match(layout, /endDate: eventData\.dates\.end/);
  assert.match(layout, /\.\.\.\(isHomePage \? \[\{/);
  assert.match(layout, /isIndexable && <script type="application\/ld\+json"/);
});
