import test from "node:test";
import { hasTracks } from "../src/data/event.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("sitemap lists important canonical public pages once", async () => {
  let sitemap;
  try {
    const mod = await import("../src/pages/sitemap.xml.ts");
    sitemap = await (await mod.GET({})).text();
  } catch {
    sitemap = await readFile(new URL("../dist/sitemap.xml", import.meta.url), "utf8");
  }
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1],
  );

  assert.equal(new Set(urls).size, urls.length);
  for (const path of [
    "/",
    "/about-the-event/",
    "/awards/",
    "/coordinators/",
    "/leaderboard/",
    "/partner-colleges/",
    "/colleges/",
  ]) {
    assert.ok(
      urls.includes(`https://vayuthon.genmitra.com${path}`),
      `missing public sitemap URL: ${path}`,
    );
  }
  for (const path of [
    "/admin/",
    "/dashboard/",
    "/login/",
    "/parent-form/",
    "/register/",
    "/registration/status/",
    "/event-feedback/",
    "/verify/",
    "/college-portal/",
    "/email-preview/",
    "/feedback/",
    "/confirm/member/",
    "/desk/consent/",
    "/network/",
    "/connectivity/",
    ...(!hasTracks ? ["/tracks/"] : []),
  ]) {
    assert.ok(!urls.includes(`https://vayuthon.genmitra.com${path}`));
  }
});

test("public layout supplies page-level semantic and social metadata", async () => {
  const layout = await readFile(
    new URL("../src/layouts/Layout.astro", import.meta.url),
    "utf8",
  );

  assert.match(layout, /'@type': 'WebPage'/);
  assert.match(layout, /primaryImageOfPage:/);
  assert.match(layout, /property="og:image:width"/);
  assert.match(layout, /property="og:image:height"/);
  assert.match(layout, /property="og:image:type"/);
});
