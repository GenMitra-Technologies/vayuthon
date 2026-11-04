import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const dist = new URL('../dist/', import.meta.url);
const server = createServer(async (req, res) => {
  try {
    let path = new URL(req.url, 'http://localhost').pathname;
    if (path.endsWith('/')) path += 'index.html';
    const file = new URL(`.${path}`, dist);
    if (!file.href.startsWith(dist.href)) throw new Error('Invalid path');
    let body = await readFile(file);
    // Test the dashboard layout without inventing an authenticated account.
    // Protected React workflows require a separate authenticated E2E session.
    if (path === '/dashboard/index.html') body = Buffer.from(body.toString().replace(/<astro-island\b[^>]*>/g, '<div>').replace(/<\/astro-island>/g, '</div>'));
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.html') ? 'text/html' : path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.png') ? 'image/png' : path.endsWith('.webp') ? 'image/webp' : 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch();
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, config: { status: 'REGISTRATION_CLOSED' }, announcements: [], sponsors: [], schedule: [] } });
      return route.fulfill({ body: '' });
    });
    for (const path of ['/', '/schedule/', '/faq/', '/prizes/', '/venue/', '/how-to-register/', '/privacy/', '/live/', '/dashboard/']) {
      await page.goto(`${origin}${path}`);
      await page.locator('.skip-to-content').waitFor({ state: 'attached' });
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('.skip-to-content').evaluate((el) => el === document.activeElement), true, `skip link: ${path}`);
      const hashBeforeSkip = new URL(page.url()).hash;
      await page.keyboard.press('Enter');
      assert.equal(new URL(page.url()).hash, hashBeforeSkip, 'skip link must preserve dashboard tab hashes');
      assert.equal(await page.locator('#main-content').evaluate((el) => el === document.activeElement), true, `main focus: ${path}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `overflow: ${path}`);
      if (width === 390 && path === '/') {
        assert.equal(await page.locator('#mobileDrawer').evaluate((el) => el.inert), true);
        await page.locator('#mobileNavBtn').click();
        await page.waitForFunction(() => document.activeElement?.id === 'mobileDrawerClose');
        await page.keyboard.press('Shift+Tab');
        assert.ok(await page.locator('#mobileDrawer').evaluate((el) => el.contains(document.activeElement)));
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'mobileDrawerClose');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement?.id === 'mobileNavBtn');
        assert.equal(await page.locator('#mobileDrawer').evaluate((el) => el.inert), true);
      }
      if (path === '/dashboard/' && await page.locator('#appHeaderHamburgerBtn').isVisible()) {
        await page.locator('#appHeaderHamburgerBtn').click();
        await page.waitForFunction(() => document.getElementById('appHeaderDropdown')?.contains(document.activeElement));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement?.id === 'appHeaderHamburgerBtn');
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto');
      assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length), 0, 'infinite motion under reduced preference');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    await page.goto(`${origin}/`);
    const scrollToCard = () => page.locator('.domain-card').first().evaluate((el) => {
      window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * .55, behavior: 'instant' });
    });
    const waitForReveal = () => page.waitForFunction(() => document.querySelector('.domain-card')?.getAnimations().some((animation) => animation.id === 'scroll-reveal' && animation.playState === 'running'));
    await scrollToCard();
    await waitForReveal();
    const frames = await page.locator('.domain-card').first().evaluate((el) => el.getAnimations().find((a) => a.id === 'scroll-reveal').effect.getKeyframes());
    assert.equal(frames[0].translate, '0px 24px');
    assert.equal(frames.at(-1).opacity, '1');
    await page.screenshot({ path: `/tmp/vayuthon-scroll-motion-${width}.png` });
    // Oscillate around the observer boundary while the reveal is running.
    const card = page.locator('.domain-card').first();
    const animationCount = await card.evaluate((el) => el.getAnimations().filter((a) => a.id === 'scroll-reveal').length);
    assert.equal(animationCount, 1);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await card.evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished)); });
    assert.equal(await card.evaluate((el) => getComputedStyle(el).opacity), '1');
    await scrollToCard();
    await page.waitForTimeout(150);
    assert.equal(await card.evaluate((el) => el.getAnimations().filter((a) => a.id === 'scroll-reveal').length), 0, 'revealed cards must not replay or flash');
    assert.equal(await card.evaluate((el) => el.classList.contains('scroll-reveal-pending')), false);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => !document.querySelector('.scroll-reveal-pending'));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(100);
    assert.equal(await card.evaluate((el) => getComputedStyle(el).opacity), '1', 'preference changes must not hide a revealed card');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

    await page.locator('#mobileNavBtn').isVisible();
    await page.screenshot({ path: `/tmp/vayuthon-experience-${width}.png` });
    await page.route('**/faq/', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return route.continue();
    });
    let progressSeen = false;
    await page.exposeFunction('recordNavigationProgress', () => { progressSeen = true; });
    await page.evaluate(() => {
      new MutationObserver(() => {
        if (document.documentElement.classList.contains('is-navigating')) window.recordNavigationProgress();
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      const link = document.createElement('a');
      link.href = '/faq/';
      link.textContent = 'FAQ';
      document.body.append(link);
      link.click();
    });
    await page.waitForURL(`${origin}/faq/`);
    await page.waitForLoadState('domcontentloaded');
    assert.equal(progressSeen, true, 'delayed page navigation feedback');
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('is-navigating')), false);
    assert.deepEqual(errors, [], 'browser errors');
    await page.close();
  }
  const noJs = await browser.newPage({ javaScriptEnabled: false });
  await noJs.goto(`${origin}/`);
  assert.ok(await noJs.locator('h1').isVisible(), 'content without JavaScript');
  assert.ok(await noJs.locator('.night-highlights').isVisible(), 'highlights without JavaScript');
  await noJs.goto(`${origin}/dashboard/`);
  assert.ok(await noJs.locator('.workspace-loading').isVisible(), 'dashboard hydration fallback');
  await noJs.close();
  console.log('Shared UX checks passed: nine routes at 390/1280px, skip links, drawer focus trap and return, closed-drawer inertness, reduced motion, no overflow, and no-JS content. Authenticated role workflows were not exercised.');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
