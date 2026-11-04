import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { eventData, hasTracks } from '../src/data/event.ts';

// Run after `pnpm build`: check what crawlers receive, rather than source strings.
const dist = new URL('../dist/', import.meta.url);
const sitemap = await readFile(new URL('sitemap.xml', dist), 'utf8');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert.ok(urls.length > 0, 'sitemap is empty');
assert.equal(new Set(urls).size, urls.length, 'duplicate sitemap URLs');
const titles = new Set();
let eventCount = 0;

for (const url of urls) {
  const { pathname } = new URL(url);
  assert.ok(pathname.endsWith('/'), `noncanonical sitemap URL: ${url}`);
  const html = await readFile(new URL(`.${pathname}index.html`, dist), 'utf8');
  const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/g) || [];
  assert.equal(canonical.length, 1, `canonical count: ${url}`);
  assert.ok(canonical[0].includes(`href="${url}"`), `canonical mismatch: ${url}`);
  assert.doesNotMatch(html, /<meta\b[^>]*name="robots"[^>]*content="[^"]*\b(?:noindex|none)\b/i, url);
  const title = html.match(/<title>(.*?)<\/title>/s)?.[1];
  assert.ok(title && !titles.has(title), `missing or duplicate title: ${url}`);
  titles.add(title);
  assert.match(html, /<meta\b[^>]*name="description"[^>]*content="[^"]+"/, url);
  assert.doesNotMatch(html, /8 AM|T08:00:00\+05:30/, `obsolete start time: ${url}`);
  const imageUrl = html.match(/<meta\b[^>]*property="og:image"[^>]*content="([^"]+)"/)?.[1];
  assert.ok(imageUrl, `missing OG image: ${url}`);
  const image = await readFile(new URL(`.${new URL(imageUrl).pathname}`, dist));
  assert.equal(image.subarray(1, 4).toString(), 'PNG', `OG format: ${url}`);
  assert.equal(image.readUInt32BE(16), 1200, `OG width: ${url}`);
  assert.equal(image.readUInt32BE(20), 630, `OG height: ${url}`);

  const schemas = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]));
  const nodes = schemas.flatMap((schema) => schema['@graph'] || [schema]);
  assert.equal(nodes.filter((node) => node['@type'] === 'WebPage').length, 1, url);
  for (const node of nodes.filter((node) => node['@type'] === 'Event')) {
    eventCount++;
    assert.equal(pathname, '/', `Event should be defined on homepage: ${url}`);
    assert.equal(node.startDate, eventData.dates.start);
    assert.equal(node.endDate, eventData.dates.end);
    assert.equal(Date.parse(node.endDate) - Date.parse(node.startDate), 24 * 60 * 60 * 1000);
    assert.equal(node.offers.price, eventData.squad.fee);
    assert.equal(node.offers.validThrough, eventData.registration.closesAt);
    assert.equal(node.offers.url, new URL('/dashboard/?action=register', url).href);
  }
}
assert.equal(eventCount, 1, 'expected one main Event definition');
const noindexRoutes = ['event-feedback', 'parent-form', 'login', 'dashboard', 'admin', ...(!hasTracks ? ['tracks'] : [])];
for (const path of noindexRoutes) {
  const html = await readFile(new URL(`${path}/index.html`, dist), 'utf8');
  assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="[^"]*\bnoindex\b/i, path);
  assert.doesNotMatch(html, /type="application\/ld\+json"/, path);
  assert.ok(!urls.some((url) => new URL(url).pathname === `/${path}/`), path);
}
console.log(`SEO checks passed: ${urls.length} sitemap pages, one Event, ${noindexRoutes.length} noindex routes (${fileURLToPath(dist)}).`);
