import { expect, test } from '@playwright/test';

const origin = process.env.VALIDATION_TEST_URL ?? 'http://127.0.0.1:4321';
const user = { id: 'event-volunteer', email: 'volunteer@example.test', fullName: 'Test Volunteer', role: 'volunteer', profileComplete: true };

test.use({
  permissions: ['camera'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

for (const [width, height, route, openName] of [
  [320, 568, 'volunteerScan', /Open QR scanner/],
  [320, 568, 'eventBadges', 'Scan badge'],
  [667, 375, 'eventBadges', 'Scan badge'],
  [768, 1024, 'volunteerScan', /Open QR scanner/],
]) {
  test(`camera alignment guide fits the ${route} view at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(sessionUser => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
    }, user);
    const writes = [];
    await page.route('**/*', request => {
      const req = request.request();
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(url.pathname);
      if (url.pathname === '/api/content/redemptions/items') return request.fulfill({ json: { success: true, items: [] } });
      if (url.pathname.startsWith('/api/')) return request.fulfill({ json: { success: true, user } });
      return url.origin === origin ? request.continue() : request.abort();
    });
    await page.goto(`${origin}/dashboard/#${route}`);
    await page.getByRole('button', { name: openName, exact: typeof openName === 'string' }).click();
    const surface = page.locator('.dashboard-qr-camera');
    const video = surface.locator('video');
    await expect(video).toBeVisible();
    const guide = surface.locator('#qr-shaded-region');
    await expect(guide).toBeVisible();
    const margins = await guide.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.borderTopWidth, style.borderLeftWidth].map(Number.parseFloat);
    });
    expect(Math.min(...margins)).toBeGreaterThanOrEqual(6);
    const closeName = route === 'eventBadges' ? 'Close camera' : 'Close scanner';
    await page.getByRole('button', { name: closeName, exact: true }).click();
    await expect(surface).toHaveCount(0);
    expect(writes.filter(path => /checkin|redeem|badges\//.test(path))).toEqual([]);
  });
}
