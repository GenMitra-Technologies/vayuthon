import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const distDir = fileURLToPath(new URL('../dist/', import.meta.url));

async function htmlFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...await htmlFiles(path.join(dir, entry.name), relative));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(relative);
  }
  return files;
}

function meta(html, key, value) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tag = html.match(new RegExp(`<meta\\b(?=[^>]*\\b${escaped}=["']${value}["'])[^>]*>`, 'i'))?.[0];
  return tag?.match(/\bcontent=["']([^"']*)["']/i)?.[1]?.trim() || '';
}

function routeFor(file) {
  if (file === 'index.html') return '/';
  if (file.endsWith('/index.html')) return `/${file.slice(0, -'index.html'.length)}`;
  return `/${file}`;
}

function fail(route, message) {
  throw new Error(`[automatic SEO] ${route}: ${message}`);
}

const files = await htmlFiles(distDir);
if (!files.length) throw new Error(`[automatic SEO] No generated HTML pages found in ${distDir}`);

const pages = [];
const titleOwners = new Map();
const canonicalOwners = new Map();
let siteOrigin = '';

for (const file of files) {
  const route = routeFor(file);
  const html = await readFile(path.join(distDir, file), 'utf8');
  const robots = meta(html, 'name', 'robots');
  if (!robots) fail(route, 'missing robots indexing policy');

  const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() || '';
  const description = meta(html, 'name', 'description');
  if (/\b(?:noindex|none)\b/i.test(robots)) continue;
  if (!title) fail(route, 'missing title');
  if (!description) fail(route, 'missing meta description');

  const canonical = html.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\bhref=["']([^"']+)["'][^>]*>/i)?.[1];
  if (!canonical) fail(route, 'indexable page is missing its canonical URL');
  let canonicalUrl;
  try { canonicalUrl = new URL(canonical); }
  catch { fail(route, `invalid canonical URL: ${canonical}`); }
  if (!siteOrigin) siteOrigin = canonicalUrl.origin;
  if (canonicalUrl.origin !== siteOrigin || canonicalUrl.pathname !== route || canonicalUrl.search || canonicalUrl.hash) {
    fail(route, `canonical URL does not match generated route ${siteOrigin}${route}`);
  }
  if (title.length > 70) fail(route, `title exceeds 70 characters (${title.length})`);
  if (description.length > 200) fail(route, `description exceeds 200 characters (${description.length})`);
  if ((html.match(/<h1\b/gi) || []).length !== 1) fail(route, 'expected exactly one H1');

  const previousTitle = titleOwners.get(title);
  if (previousTitle) fail(route, `title duplicates ${previousTitle}`);
  titleOwners.set(title, route);
  const previousCanonical = canonicalOwners.get(canonical);
  if (previousCanonical) fail(route, `canonical duplicates ${previousCanonical}`);
  canonicalOwners.set(canonical, route);

  if (!meta(html, 'property', 'og:title')) fail(route, 'missing Open Graph title');
  if (!meta(html, 'property', 'og:description')) fail(route, 'missing Open Graph description');
  const ogImage = meta(html, 'property', 'og:image');
  if (!ogImage) fail(route, 'missing Open Graph image');
  if (!meta(html, 'name', 'twitter:image')) fail(route, 'missing Twitter image');

  const schemas = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if (!schemas.length) fail(route, 'missing JSON-LD structured data');
  let hasWebPage = false;
  for (const schema of schemas) {
    let data;
    try { data = JSON.parse(schema[1]); }
    catch (error) { fail(route, `invalid JSON-LD: ${error.message}`); }
    const nodes = data['@graph'] || [data];
    hasWebPage ||= nodes.some((node) => node['@type'] === 'WebPage' && node.url === canonical);
  }
  if (!hasWebPage) fail(route, 'JSON-LD must include a WebPage node for the canonical URL');

  pages.push({ route, canonical });
}

if (!pages.length) throw new Error('[automatic SEO] No indexable HTML pages found.');
if (!siteOrigin) throw new Error('[automatic SEO] Could not determine the public site origin from a canonical URL.');

const xmlEscape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
  .map(({ canonical }) => `  <url><loc>${xmlEscape(canonical)}</loc></url>`)
  .join('\n')}\n</urlset>\n`;

await writeFile(path.join(distDir, 'sitemap.xml'), xml);
console.log(`[automatic SEO] Generated sitemap with ${pages.length} indexable pages and checked metadata across ${files.length} routes.`);
