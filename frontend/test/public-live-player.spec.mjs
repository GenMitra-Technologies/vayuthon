import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const headers = { 'Access-Control-Allow-Origin': '*' };
const broadcastUrl = 'https://www.youtube.com/watch?v=abcdefghijk';
const config = (status) => ({ live_stream_status: status, live_stream_url: broadcastUrl });

async function mockPublicPage(page, getConfig = () => config('live')) {
  const reads = { full: 0, stream: 0 };
  await page.route('**/*', route => {
    const { origin: requestOrigin, pathname } = new URL(route.request().url());
    if (pathname === '/api/config') {
      reads.full++;
      return route.fulfill({ headers, json: { success: true, config: { status: 'REGISTRATION_CLOSED' } } });
    }
    if (pathname === '/api/config/stream') {
      reads.stream++;
      const payload = getConfig();
      return payload
        ? route.fulfill({ headers, json: { success: true, config: payload } })
        : route.fulfill({ headers, status: 503, json: { success: false } });
    }
    if (pathname.startsWith('/api/')) return route.fulfill({ headers, json: { success: true, schedule: [], announcements: [] } });
    if (requestOrigin === 'https://www.youtube-nocookie.com') {
      return route.fulfill({ contentType: 'text/html', body: '<p>Test video player</p>' });
    }
    return requestOrigin === origin ? route.continue() : route.abort();
  });
  return reads;
}

for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
  test(`live standby and status recovery remain usable at ${viewport.width}×${viewport.height} with larger text`, async ({ page }) => {
    await page.setViewportSize(viewport);
    let state = 'standby';
    const reads = await mockPublicPage(page, () => state === 'error' ? null : config(state));
    await page.goto(origin + '/live/');
    await expect(page.locator('#liveFeedTitle')).toHaveText('Grand Finale & Main Dais Live Stream');
    await page.addStyleTag({ content: `
      #standbyHeading { font-size: 52px !important; }
      #standbyMessage { font-size: 28px !important; }
      #streamStandbyOverlay :is(a, button) { font-size: 26px !important; }
    ` });
    const standby = page.locator('#streamStandbyOverlay');
    const refresh = standby.getByRole('button', { name: 'Refresh Status' });
    const schedule = standby.getByRole('link', { name: 'Event Schedule' });

    async function verifyControls(heading) {
      await expect(standby.getByRole('heading', { name: heading })).toBeVisible();
      for (const control of [refresh, schedule]) {
        // Bounding box alone isn't enough: overflow clipping can hide a visible DOM node.
        expect(await control.evaluate(el => {
          const frame = el.closest('#videoPlayerContainer').getBoundingClientRect();
          const { left, right, top, bottom } = el.getBoundingClientRect();
          return left >= frame.left && right <= frame.right && top >= frame.top && bottom <= frame.bottom;
        })).toBe(true);
        await control.click({ trial: true });
      }
    }

    await verifyControls('Live Stream on Standby');
    state = 'error';
    await refresh.click();
    await verifyControls('Unable to Check Broadcast Status');
    state = 'offline';
    await refresh.click();
    await verifyControls('No Active Broadcast');
    expect(reads.full).toBe(1);
    expect(reads.stream).toBeGreaterThanOrEqual(3);
    await schedule.click();
    await expect(page).toHaveURL(origin + '/schedule/');
  });
}

test('a phone without container fullscreen can still use the embedded player and theater mode', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: false });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { value: undefined });
  });
  await mockPublicPage(page);
  await page.goto(origin + '/live/');
  const player = page.locator('#liveStreamIframe');
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute('allowfullscreen', '');
  await expect(page.locator('#fullscreenBtn')).toBeHidden();
  await page.getByRole('button', { name: 'Theater Mode' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Default View' })).toHaveAttribute('aria-pressed', 'true');
  await expect(player).toBeVisible();
  expect(errors).toEqual([]);
});

test('a rejected fullscreen request reports an alternative and keeps the player open', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperties(document, {
      fullscreenEnabled: { value: true },
      exitFullscreen: { value: async () => {} },
    });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
    });
  });
  await mockPublicPage(page);
  await page.goto(origin + '/live/');
  const fullscreen = page.getByRole('button', { name: 'Fullscreen', exact: false });
  await expect(fullscreen).toBeVisible();
  await fullscreen.press('Enter');
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#fullscreenStatus')).toContainText('Try the fullscreen button inside the video');
  await expect(page.locator('#liveStreamIframe')).toBeVisible();
});

test('supported fullscreen follows browser enter and exit events', async ({ page }) => {
  // Simulate the platform state and events without needing a real feed or an OS window.
  await page.addInitScript(() => {
    let active = null;
    Object.defineProperties(document, {
      fullscreenEnabled: { value: true },
      fullscreenElement: { get: () => active },
      exitFullscreen: { value: async () => {
        active = null;
        document.dispatchEvent(new Event('fullscreenchange'));
      } },
    });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: async function () {
        active = this;
        document.dispatchEvent(new Event('fullscreenchange'));
      },
    });
  });
  await mockPublicPage(page);
  await page.goto(origin + '/live/');
  const fullscreen = page.locator('#fullscreenBtn');
  await expect(fullscreen).toBeVisible();
  await fullscreen.press('Enter');
  const exit = page.getByRole('button', { name: 'Exit Fullscreen', exact: true });
  await expect(exit).toBeFocused();
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'true');
  await exit.press('Enter');
  await expect(exit).toBeHidden();
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'false');
  await expect(fullscreen).toBeFocused();
});

test('an unsuccessful status refresh does not reload the current broadcast', async ({ page }) => {
  await page.clock.install();
  let state = 'live';
  await mockPublicPage(page, () => state === 'error' ? null : config(state));
  await page.goto(origin + '/live/');
  const player = page.locator('#liveStreamIframe');
  await expect(player).toBeVisible();
  const videoFrame = page.frameLocator('#liveStreamIframe');
  const embed = videoFrame.getByText('Test video player');
  await expect(embed).toBeVisible();
  await embed.evaluate(el => { el.dataset.playing = 'true'; });

  state = 'error';
  await page.clock.fastForward(20_000);
  await expect(page.locator('#liveConnectionStatus')).toContainText('The last confirmed feed is still open');
  await expect(embed).toHaveAttribute('data-playing', 'true');

  state = 'live';
  await page.clock.fastForward(20_000);
  await expect(page.locator('#liveConnectionStatus')).toBeEmpty();
  await expect(embed).toHaveAttribute('data-playing', 'true');

  state = 'offline';
  await page.clock.fastForward(20_000);
  await expect(page.getByRole('heading', { name: 'No Active Broadcast' })).toBeVisible();
  await expect(player).toBeHidden();
});

test('the public accommodation packing list asks attendees to bring college ID', async ({ page }) => {
  await mockPublicPage(page);
  await page.goto(origin + '/accommodation/');
  await expect(page.getByRole('region', { name: 'What to bring' }).getByText('College ID for check-in verification', { exact: true })).toBeVisible();
});
