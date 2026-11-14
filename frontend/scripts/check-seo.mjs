import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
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
  assert.ok(title.length < 70, `title must stay below Bing's 70-character warning threshold: ${url}`);
  titles.add(title);
  assert.match(html, /<meta\b[^>]*name="description"[^>]*content="[^"]+"/, url);
  assert.equal([...html.matchAll(/<h1\b/gi)].length, 1, `expected one main heading: ${url}`);
  assert.equal([...html.matchAll(/<main\b/gi)].length, 1, `expected one main landmark: ${url}`);
  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)];
  for (const heading of headings) assert.ok(heading[2].replace(/<[^>]*>/g, '').trim(), `empty heading: ${url}`);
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
    const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
    assert.deepEqual(offers.map(({ name, price, priceCurrency }) => ({ name, price, priceCurrency })),
      eventData.squad.plans.map(({ name, price }) => ({ name, price, priceCurrency: 'INR' })));
    for (const offer of offers) {
      assert.equal(offer.validThrough, eventData.registration.closesAt);
      assert.equal(offer.url, new URL('/dashboard/?action=register', url).href);
    }
  }
}
assert.equal(eventCount, 1, 'expected one main Event definition');
const noindexRoutes = ['event-feedback', 'parent-form', 'login', 'dashboard', 'admin', 'college-portal', 'email-preview', 'feedback', 'verify', 'confirm/member', 'desk/consent', 'register', 'network', 'connectivity', 'ambassadors/rules', 'ambassadors/login', 'ambassadors/me', 'ambassadors/set-password', ...(!hasTracks ? ['tracks'] : [])];
for (const path of noindexRoutes) {
  const html = await readFile(new URL(`${path}/index.html`, dist), 'utf8');
  assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="[^"]*\bnoindex\b/i, path);
  assert.doesNotMatch(html, /type="application\/ld\+json"/, path);
  assert.ok(!urls.some((url) => new URL(url).pathname === `/${path}/`), path);
}
// Every generated HTML route must have an explicit indexing policy. An indexable
// route missing from the sitemap is a release error, including future new pages.
const generatedPages = (await readdir(dist, { recursive: true })).filter(path => path.endsWith('.html'));
for (const path of generatedPages) {
  const html = await readFile(new URL(path, dist), 'utf8');
  assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="[^"]+"/i, `missing indexing policy: ${path}`);
  const pageTitle = html.match(/<title>(.*?)<\/title>/s)?.[1];
  assert.ok(pageTitle && pageTitle.length < 70, `missing title or title reaches Bing's 70-character warning threshold: ${path}`);
  const excluded = /<meta\b[^>]*name="robots"[^>]*content="[^"]*\b(?:noindex|none)\b/i.test(html);
  if (!excluded) {
    const route = path === 'index.html' ? '/' : `/${path.replace(/index\.html$/, '')}`;
    assert.ok(urls.some(url => new URL(url).pathname === route), `indexable route missing from sitemap: ${path}`);
  }
}
console.log(`SEO checks passed: ${urls.length} sitemap pages, one Event, ${noindexRoutes.length} noindex routes (${fileURLToPath(dist)}).`);
