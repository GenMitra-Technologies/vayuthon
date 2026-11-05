import { readFile, readdir } from 'node:fs/promises';

const origin = 'https://vayuthon.genmitra.com';
const dist = new URL('../dist/', import.meta.url);
const sitemap = await readFile(new URL('sitemap.xml', dist), 'utf8');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
const files = (await readdir(dist, { recursive: true })).filter(path => path.endsWith('.html'));
const excluded = [];
for (const file of files) {
  const html = await readFile(new URL(file, dist), 'utf8');
  if (/<meta\b[^>]*name="robots"[^>]*content="[^"]*\b(?:noindex|none)\b/i.test(html)) {
    excluded.push(file === '404.html' ? '/__seo-audit-page-not-found__/' : `/${file.replace(/index\.html$/, '')}`);
  }
}
const jobs = [...urls.map(url => ({ url, indexable: true })), ...excluded.map(path => ({ url: `${origin}${path}`, indexable: false }))];
const errors = [];
let next = 0;
let passed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < jobs.length) {
    const job = jobs[next++];
    try {
      const url = new URL(job.url);
      if (url.origin !== origin) throw new Error('Unexpected origin');
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
      const html = await response.text();
      const meta = html.match(/<meta\b[^>]*name="robots"[^>]*content="([^"]+)"/i)?.[1] || '';
      const blocked = /\b(?:noindex|none)\b/i.test(`${response.headers.get('x-robots-tag') || ''} ${meta}`);
      if (job.indexable) {
        if (response.status !== 200) throw new Error(`HTTP ${response.status}; expected 200 without redirects`);
        if (blocked) throw new Error('Public page is noindex');
        const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
        if (canonical !== job.url) throw new Error(`Canonical mismatch: ${canonical}`);
        if ([...html.matchAll(/<h1\b/gi)].length !== 1) throw new Error('Expected one main heading');
        const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
        if (!title) throw new Error('Missing title');
        if (title.length >= 70) throw new Error('Title reaches Bing’s 70-character warning threshold');
        if (!/<meta\b[^>]*name="description"[^>]*content="[^"]+"/i.test(html)) throw new Error('Missing description');
      } else if ([301, 302, 307, 308].includes(response.status)) {
        const target = new URL(response.headers.get('location'), job.url);
        if (target.origin !== origin || target.pathname !== '/dashboard/') throw new Error(`Unexpected utility redirect: ${target.pathname}`);
      } else if (!blocked || ![200, 404, 410].includes(response.status)) {
        throw new Error(`Excluded route must be noindex (HTTP ${response.status})`);
      }
      passed++;
    } catch (error) { errors.push(`${new URL(job.url).pathname}: ${error.message}`); }
  }
}));
for (const error of errors) console.error(error);
console.log(`Live SEO audit: ${passed}/${jobs.length} routes passed (${urls.length} public, ${excluded.length} excluded).`);
if (errors.length) process.exitCode = 1;
