import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const origin = 'http://127.0.0.1:4321';
test.use({ reducedMotion: 'reduce' });

for (const width of [390, 1280]) {
  test(`key public pages pass axe checks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, colleges: [], rankings: [] } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    for (const path of ['/', '/login/', '/schedule/', '/plans/', '/registration/status/', '/contact/', '/colleges/', '/leaderboard/', '/partner-colleges/', '/feedback/', '/verify/']) {
      await test.step(path, async () => {
        await page.goto(origin + path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const result = await new AxeBuilder({ page }).analyze();
        expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      });
    }
    await page.goto(origin + '/plans/');
    const comparison = page.getByRole('region', { name: 'Compare registration plans' });
    await comparison.focus();
    await expect(comparison).toBeFocused();
  });
}

for (const width of [320, 1280]) {
  test(`event-day public pages pass axe checks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 650 });
    let broadcasting = false;
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (url.pathname === '/api/config/stream') {
        return route.fulfill({ headers, json: { success: true, config: {
          live_stream_status: broadcasting ? 'live' : 'standby',
          live_stream_url: 'https://www.youtube.com/watch?v=abcdefghijk',
        } } });
      }
      if (url.pathname === '/api/content/announcements') {
        return route.fulfill({ headers, status: 503, json: { success: false } });
      }
      if (url.pathname.startsWith('/api/')) {
        return route.fulfill({ headers, json: { success: true, schedule: [], rankings: [] } });
      }
      if (url.hostname === 'www.youtube-nocookie.com') {
        return route.fulfill({ contentType: 'text/html', body: '<html lang="en"><title>Mock video</title><main>Mock video</main></html>' });
      }
      return url.origin === origin ? route.continue() : route.abort();
    });
    async function checkAccessibility() {
      const result = await new AxeBuilder({ page }).exclude('#liveStreamIframe').analyze();
      expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    }
    for (const path of ['/accommodation/', '/coordinators/']) {
      await test.step(path, async () => {
        await page.goto(origin + path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await checkAccessibility();
      });
    }
    await page.goto(origin + '/live/');
    await expect(page.getByText(/Announcements are temporarily unavailable/)).toBeVisible();
    await expect(page.locator('#liveStatusText')).toHaveText('BROADCAST STANDBY');
    await checkAccessibility();
    broadcasting = true;
    await page.reload();
    await expect(page.locator('#liveStatusText')).toHaveText('LIVE ON AIR');
    await checkAccessibility();
  });
}

test('utility page headers preserve feedback loading and credential lookup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/feedback/test-team') {
      return route.fulfill({ json: { success: true, project: { teamName: 'Example Squad', medium: 'Software' } } });
    }
    if (url.pathname === '/api/content/verify/EXAMPLE') {
      return route.fulfill({ status: 404, json: { success: false, error: 'Credential not found or invalid.' } });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/feedback/?team=test-team');
  await expect(page.getByRole('heading', { name: 'Example Squad', level: 1 })).toBeVisible();
  await expect(page.getByText('Software', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your feedback' })).toBeVisible();

  await page.goto(origin + '/verify/');
  await expect(page.getByRole('heading', { name: 'Certificate of Achievement & Participation', level: 1 })).toBeVisible();
  await page.getByRole('textbox', { name: 'Enter Credential Certificate ID to Verify' }).fill('EXAMPLE');
  const lookup = page.waitForResponse('**/api/content/verify/EXAMPLE');
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await lookup;
  await expect(page.getByRole('heading', { name: 'Credential Not Found' })).toBeVisible();
});

test('homepage consumers share a configuration request and highlights can be selected', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let requests = 0;
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config') {
      requests++;
      return route.fulfill({ json: { success: true, config: { status: 'REGISTRATION_CLOSED' } } });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin);
  await expect(page.locator('#registrationCountdownLabel')).toHaveText('Registration closed');
  expect(requests).toBe(1);
  await expect(page.getByRole('button', { name: 'Pause highlights' })).toHaveCount(0);
  const registrationBanner = page.getByRole('button', { name: 'Registration banner' });
  await registrationBanner.click();
  await expect(registrationBanner).toHaveAttribute('aria-pressed', 'true');
});

test('the sticky header shows page scroll progress', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin + '/plans/');
  const progress = page.locator('.site-header .header-scroll-progress');
  await expect(progress).toHaveCSS('background-image', 'linear-gradient(90deg, rgb(255, 85, 0), rgb(79, 70, 229))');
  expect(await page.locator('.site-header').evaluate((header) => getComputedStyle(header, '::after').content)).toBe('none');

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const fraction of [0, 0.5, 1, 0]) {
      await expect.poll(() => progress.evaluate(async (bar, position) => {
        const scroller = document.scrollingElement;
        window.scrollTo({ top: position * (scroller.scrollHeight - scroller.clientHeight), behavior: 'instant' });
        await new Promise(requestAnimationFrame);
        return new DOMMatrix(getComputedStyle(bar).transform).a;
      }, fraction)).toBeCloseTo(fraction, 2);
    }
  }
});

test('the branded loader appears during slow page loads and navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  const initialLoad = Promise.withResolvers();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/plans/' && route.request().isNavigationRequest()) {
      const response = await route.fetch();
      const body = (await response.text()).replace('</body>', '<script src="/slow-loader-test.js"></script></body>');
      return route.fulfill({ response, body });
    }
    if (url.pathname === '/slow-loader-test.js') {
      await initialLoad.promise;
      return route.fulfill({ contentType: 'application/javascript', body: '' });
    }
    if (url.pathname === '/schedule/' && route.request().isNavigationRequest()) {
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
    return route.continue();
  });
  const loader = page.locator('#page-loader');
  const backdrop = page.locator('.page-loader-backdrop');

  try {
    await page.goto(origin + '/plans/', { waitUntil: 'commit' });
    await expect(loader.getByRole('status')).toHaveText('Loading page…');
    await expect(loader).toHaveCSS('opacity', '1');
    await expect(backdrop).toHaveCSS('backdrop-filter', 'blur(6px)');
    await expect(backdrop).toBeVisible();
    const bounds = await loader.boundingBox();
    expect(bounds.x + bounds.width / 2).toBeCloseTo(195);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(425);
    initialLoad.resolve();
    await expect(loader).toHaveCSS('opacity', '0');
    await expect(backdrop).toBeHidden();

    await loader.evaluate((element) => {
      new MutationObserver(() => {
        if (element.classList.contains('is-active')) sessionStorage.setItem('outgoing-loader-shown', 'true');
      }).observe(element, { attributes: true, attributeFilter: ['class'] });
      document.querySelector('header a[href="/schedule/"]').click();
    });
    await expect(page).toHaveURL(origin + '/schedule/');
    await page.waitForLoadState('load');
    expect(await page.evaluate(() => sessionStorage.getItem('outgoing-loader-shown'))).toBe('true');
    await expect(loader).toHaveCSS('opacity', '0');
  } finally {
    initialLoad.resolve();
  }
});

test('the branded loader skips a ready page even while an image is loading', async ({ page }) => {
  const imageLoad = Promise.withResolvers();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/brand/vayuthon-logo.svg') await imageLoad.promise;
    return route.continue();
  });
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  try {
    await page.goto(origin + '/plans/', { waitUntil: 'domcontentloaded' });
    await page.clock.runFor(500);
    await expect(page.locator('#page-loader')).not.toHaveClass(/is-active/);
    await expect(page.locator('.page-loader-backdrop')).toBeHidden();
  } finally {
    imageLoad.resolve();
  }
});

test('custom announcement ticker slows down for long messages and respects reduced motion', async ({ page }) => {
  let announcements = [];
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/content/announcements') {
      return route.fulfill({ json: { success: true, announcements } });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin);
  const ticker = page.locator('.builder-strip-track');
  await expect(ticker).toHaveCSS('animation-duration', '24s');

  const message = 'Check in at the main registration desk before heading to your assigned table. '.repeat(4).trim();
  announcements = [{ is_active: true, category: 'ticker', message }];
  await page.reload();
  await expect(ticker.getByText(message, { exact: true }).first()).toBeVisible();
  await expect.poll(() => ticker.evaluate((track) => {
    const duration = parseFloat(getComputedStyle(track).animationDuration);
    return duration >= 32 && track.offsetWidth / 2 / duration <= 40.01;
  })).toBe(true);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(ticker).toHaveCSS('animation-name', 'none');
});

test('a public alert opens a dialog without taking over the website ticker', async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/content/announcements') {
      return route.fulfill({ json: { success: true, announcements: [{
        id: 'public-alert', is_active: true, type: 'modal_alert', severity: 'warning',
        message: 'Please use the east entrance.', action_url: '/venue/', action_text: 'See directions',
      }] } });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin);
  const dialog = page.getByRole('dialog', { name: 'Event alert' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'See directions' })).toHaveAttribute('href', '/venue/');
  await expect(page.locator('.builder-strip-track')).not.toContainText('Please use the east entrance.');
  await dialog.getByRole('button', { name: 'Dismiss alert' }).click();
  await page.reload();
  await expect(dialog).toBeHidden();
});

test('live playback accepts only a recognized YouTube source', async ({ page }) => {
  let streamUrl = 'https://youtube.com.example.test/watch?v=dQw4w9WgXcQ';
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config/stream') {
      return route.fulfill({ json: { success: true, config: {
        live_stream_status: 'live', live_stream_url: streamUrl, live_stream_title: 'Demo stream',
      } } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, announcements: [], schedule: [] } });
    if (url.hostname === 'www.youtube-nocookie.com') return route.fulfill({ body: '' });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/live/`);
  await expect(page.getByRole('heading', { name: 'Demo stream' }).first()).toBeVisible();
  const player = page.locator('#liveStreamIframe');
  await expect(player).not.toHaveAttribute('src', /example\.test/);
  streamUrl = 'https://youtu.be/dQw4w9WgXcQ';
  await page.reload();
  await expect(player).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
});

test('email templates render in a sandboxed preview', async ({ page }) => {
  await page.goto(`${origin}/email-preview/`);
  const frame = page.locator('#previewFrame');
  await expect(frame).toHaveAttribute('sandbox', '');
  await expect(frame).toHaveAttribute('srcdoc', /<html|<!DOCTYPE html/i);
});
