import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const destination = '/dashboard?action=register';
const links = [
  { path: '/', label: 'Register Your Squad', selector: '.build-anything-actions a.btn-builder-orange' },
  { path: '/hackathon-in-guntur/', label: 'Register Your Squad (₹499 or ₹1,199)' },
  { path: '/hardware-hackathon-india/', label: 'Register Your Squad' },
  { path: '/prizes/', label: 'Register Squad for VAYUTHON' },
  { path: '/tracks/', label: 'Register Squad' },
  { path: '/what-to-bring/', label: 'Register Squad Now' },
];

for (const { path, label, selector = 'main a.btn-builder-orange' } of links) {
  test(`signup link at ${path} follows the live signup window and waitlist`, async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-07T10:00:00Z'));
    let config = { status: 'REGISTRATION_OPEN', registrationCloseAt: '2026-12-07T09:30:00Z' };
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(origin + path);
    const cta = page.locator(selector);
    await expect(cta).toHaveCount(1);
    await expect(cta).toHaveAttribute('aria-disabled', 'true');
    await expect(cta).toHaveText('Registration Closed');
    await expect(cta).not.toHaveAttribute('href');

    const refresh = async patch => {
      config = { ...config, ...patch };
      await Promise.all([
        page.waitForResponse(response => new URL(response.url()).pathname === '/api/config'),
        page.evaluate(() => window.dispatchEvent(new Event('focus'))),
      ]);
    };
    await refresh({ registrationCloseAt: '2026-12-15T12:30:00Z', registrationCapacity: { full: true } });
    await expect(cta).toHaveText('Check the waitlist');
    await expect(cta).toHaveAttribute('href', destination);

    await refresh({ registrationCapacity: null });
    await expect(cta).toHaveText(label);
    await expect(cta).toHaveAttribute('href', destination);
    await expect(cta).not.toHaveAttribute('aria-disabled');
    await expect(cta).not.toHaveAttribute('tabindex');
  });
}
