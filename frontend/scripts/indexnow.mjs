import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const origin = 'https://vayuthon.genmitra.com';
const dist = new URL('../dist/', import.meta.url);
const publicDir = new URL('../public/', import.meta.url);
const endpoint = 'https://api.indexnow.org/indexnow';

export function normalizeUrl(input) {
  const url = new URL(input, origin);
  if (url.origin !== origin || url.username || url.password || url.search || url.hash) {
    throw new Error(`Use a public production URL without query parameters or fragments: ${input}`);
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

export async function prepare(args) {
  const allowedFlags = new Set(['--submit', '--all', '--deleted', '--help']);
  for (const arg of args) if (arg.startsWith('--') && !allowedFlags.has(arg)) throw new Error(`Unknown option: ${arg}`);
  const inputs = args.filter(arg => !arg.startsWith('--'));
  if (args.includes('--all') && (inputs.length || args.includes('--deleted'))) throw new Error('--all cannot be combined with URLs or --deleted.');
  if (!inputs.length && !args.includes('--all')) throw new Error('Specify changed page paths, for example: pnpm indexnow /leaderboard/ /colleges/');
  const files = (await readdir(publicDir)).filter(name => /^[a-zA-Z0-9-]{8,128}\.txt$/.test(name));
  if (files.length !== 1) throw new Error('Expected exactly one IndexNow key .txt file in frontend/public/.');
  const key = files[0].slice(0, -4);
  if ((await readFile(new URL(files[0], publicDir), 'utf8')).trim() !== key) throw new Error('Key contents must match the filename.');
  if ((await readFile(new URL(files[0], dist), 'utf8')).trim() !== key) throw new Error('Built key is missing or outdated. Run pnpm build:frontend.');
  const sitemap = await readFile(new URL('sitemap.xml', dist), 'utf8');
  const publicUrls = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => normalizeUrl(match[1])));
  if (!publicUrls.size) throw new Error('Built sitemap has no public URLs.');
  const urls = [...new Set(args.includes('--all') ? [...publicUrls] : inputs.map(normalizeUrl))];
  const deleted = args.includes('--deleted');
  for (const url of urls) {
    const path = new URL(url).pathname;
    if (deleted) {
      if (publicUrls.has(url)) throw new Error(`Deleted URL is still in the sitemap: ${url}`);
    } else {
      if (!publicUrls.has(url)) throw new Error(`URL is not in the public sitemap: ${url}`);
      const html = await readFile(new URL(`.${path}index.html`, dist), 'utf8');
      if (/<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*\b(?:noindex|none)\b/i.test(html)) throw new Error(`Page is noindex: ${url}`);
      const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
      if (canonical !== url) throw new Error(`Canonical does not match ${url}`);
    }
    if (/^\/(?:api|admin|dashboard|login|confirm|guardian|parent-form)(?:\/|$)/i.test(path)) throw new Error(`Private or utility URL: ${url}`);
  }
  return { payload: { host: new URL(origin).host, key, keyLocation: `${origin}/${files[0]}`, urlList: urls }, deleted };
}

async function get(url, fetcher) {
  return fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
}

export async function submit({ payload, deleted }, fetcher = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  const keyResponse = await get(payload.keyLocation, fetcher);
  if (keyResponse.status !== 200 || (await keyResponse.text()).trim() !== payload.key) {
    throw new Error(`The key file is not live with matching contents (HTTP ${keyResponse.status}). Deploy frontend/public first, then retry.`);
  }
  // Check every URL before sending any notification. Never submit preview or redirected pages.
  for (const url of payload.urlList) {
    const response = await get(url, fetcher);
    if (deleted) {
      if (![404, 410].includes(response.status)) throw new Error(`Deleted URL must return 404 or 410: ${url} (HTTP ${response.status})`);
    } else {
      if (response.status !== 200) throw new Error(`Public page must return 200 without a redirect: ${url} (HTTP ${response.status})`);
      const html = await response.text();
      if (/noindex|\bnone\b/i.test(response.headers.get('x-robots-tag') || '') || /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*\b(?:noindex|none)\b/i.test(html)) throw new Error(`Live page is noindex: ${url}`);
      const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i)?.[1];
      if (canonical !== url) throw new Error(`Live canonical does not match ${url}`);
    }
  }
  const results = [];
  for (let i = 0; i < payload.urlList.length; i += 10000) {
    const batch = { ...payload, urlList: payload.urlList.slice(i, i + 10000) };
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetcher(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(batch), redirect: 'manual', signal: AbortSignal.timeout(20000) });
      if ([200, 202].includes(response.status)) {
        results.push({ count: batch.urlList.length, status: response.status });
        break;
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 2) {
        const retry = response.headers.get('retry-after');
        const wait = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : 1000 * 2 ** attempt;
        if (Number.isFinite(wait) && wait > 10000) throw new Error(`IndexNow HTTP ${response.status}; retry later (${retry}).`);
        await pause(Math.max(1000, Number.isFinite(wait) ? wait : 1000));
        continue;
      }
      const reasons = { 400: 'Invalid request', 403: 'Key verification failed', 422: 'Host or URL mismatch', 429: 'Rate limited; retry later' };
      throw new Error(`IndexNow HTTP ${response.status}: ${reasons[response.status] || 'Submission failed'}`);
    }
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Preview: pnpm indexnow /leaderboard/ /colleges/\nSubmit after deployment: pnpm indexnow --submit /leaderboard/ /colleges/\nAll public pages (only when all changed): pnpm indexnow --all [--submit]\nRemoved page: pnpm indexnow --deleted /old-page/ [--submit]');
    return;
  }
  const plan = await prepare(args);
  console.log(`${args.includes('--submit') ? 'Checking production before submission' : 'Preview only — nothing submitted'}: ${plan.payload.urlList.length} URL(s)`);
  for (const url of plan.payload.urlList) console.log(url);
  if (!args.includes('--submit')) return;
  for (const result of await submit(plan)) console.log(`HTTP ${result.status}: ${result.count} URL(s) ${result.status === 202 ? 'received; key validation pending' : 'received'}. This does not guarantee indexing.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(`IndexNow: ${error.message}`); process.exitCode = 1; });
}
