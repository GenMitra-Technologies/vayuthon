import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

// Exercise the built page with real browser execution and controlled public APIs.
const dist = new URL('../dist/', import.meta.url);
const server = createServer(async (req, res) => {
  try {
    let path = new URL(req.url, 'http://localhost').pathname;
    if (path.endsWith('/')) path += 'index.html';
    const file = new URL(`.${path}`, dist);
    if (!file.href.startsWith(dist.href)) throw new Error('Invalid path');
    const body = await readFile(file);
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.html') ? 'text/html' : path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    const localApiRequests = [];
    let failed = false;
    let live = false;
    let announcements = [{ title: 'Welcome builders', message: 'Check in at the helpdesk.' }];
    const origin = `http://127.0.0.1:${server.address().port}`;
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (request.url().startsWith(`${origin}/api/`)) localApiRequests.push(request.url());
    });
    await page.addInitScript(() => { window.PUBLIC_API_URL = 'https://public-api.example.test///'; });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.pathname.startsWith('/api/')) {
        assert.equal(url.origin, 'https://public-api.example.test');
        if (failed) return route.fulfill({ status: 503, json: { success: false } });
        let data = { success: true };
        if (url.pathname === '/api/config') data.config = { liveStreamStatus: live ? 'live' : 'offline', liveStreamTitle: 'Official Broadcast', liveStreamUrl: 'https://youtu.be/abcdefghijk' };
        if (url.pathname === '/api/content/announcements') data.announcements = announcements;
        if (url.pathname === '/api/content/schedule') data.schedule = [{ title: 'Build begins', time_slot: '9 AM IST', badge_text: 'Day 1' }];
        return route.fulfill({ json: data });
      }
      return route.fulfill({ body: '' });
    });
    await page.goto(`${origin}/live/`);
    await page.locator('#liveScheduleFeed').getByText('Build begins').waitFor();
    await page.locator('#liveAnnouncementsFeed').getByText('Welcome builders').waitFor();
    await page.getByText('BROADCAST OFFLINE', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'horizontal overflow');
    assert.ok(await page.locator('#streamStandbyOverlay').evaluate((el) => el.scrollHeight <= el.clientHeight), 'standby content must fit on mobile');
    live = true;
    await page.locator('#retryStreamBtn').click();
    await page.getByText('LIVE ON AIR', { exact: true }).waitFor();
    assert.match(await page.locator('#liveStreamIframe').getAttribute('src'), /youtube-nocookie.com\/embed\/abcdefghijk/);
    assert.ok(await page.locator('#liveStreamIframe').isVisible());
    live = false;
    await page.reload();
    await page.getByText('BROADCAST OFFLINE', { exact: true }).waitFor();
    await page.locator('#liveAnnouncementsFeed').getByText('Welcome builders').waitFor();
    failed = true;
    await page.locator('#retryStreamBtn').click();
    await page.getByText('STATUS UNAVAILABLE', { exact: true }).waitFor();
    await page.getByText('● SAVED UPDATES', { exact: true }).waitFor();
    assert.ok(await page.locator('#liveAnnouncementsFeed').getByText('Welcome builders').isVisible());
    // Reload into a failed API: no feed may remain stuck loading.
    await page.reload();
    await page.getByText('STATUS UNAVAILABLE', { exact: true }).waitFor();
    await page.getByText('● UNAVAILABLE', { exact: true }).waitFor();
    assert.match(await page.locator('#liveAnnouncementsFeed').innerText(), /temporarily unavailable/);
    assert.doesNotMatch(await page.locator('#liveScheduleFeed').innerText(), /Loading/);
    failed = false;
    announcements = [];
    await page.locator('#retryStreamBtn').click();
    await page.getByText('BROADCAST OFFLINE', { exact: true }).waitFor();
    await page.getByText('No active announcements at this moment.', { exact: true }).waitFor();
    assert.deepEqual(localApiRequests, [], 'static website must not receive API requests');
    assert.deepEqual(errors, [], 'browser runtime errors');
    await page.screenshot({ path: `/tmp/vayuthon-live-${width}.png`, fullPage: true });
    await page.close();
  }
  console.log('Live page browser checks passed at 375px and 1280px: API routing, populated feeds, outage, retained updates, retry recovery, empty state, and no overflow.');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
