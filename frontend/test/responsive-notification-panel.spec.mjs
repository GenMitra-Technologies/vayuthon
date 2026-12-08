import { expect, test } from '@playwright/test';

const origin = process.env.VALIDATION_TEST_URL ?? 'http://127.0.0.1:4321';
const user = { id: 'captain', email: 'captain@example.test', fullName: 'Test Captain', role: 'captain', profileComplete: true };
const announcements = Array.from({ length: 12 }, (_, i) => ({
  id: `notification-${i}`, title: `Notice ${i + 1}`,
  message: 'Synthetic announcement to exercise the notification list.',
  action_url: '/venue/', action_text: `Details for notice ${i + 1}`,
}));

for (const [width, height] of [[320, 360], [481, 340], [667, 375], [1024, 480], [1440, 900]]) {
  test(`the last dashboard notification stays in reach at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(sessionUser => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
    }, user);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/content/dashboard-announcements') return route.fulfill({ json: { announcements } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/dashboard/#profile`);
    await page.getByRole('button', { name: 'Event Announcements & Alerts', exact: true }).click();
    const panel = page.locator('#appHeaderNotifDropdown');
    const list = panel.locator('#appHeaderNotifList');
    const lastAction = list.getByRole('link', { name: 'Details for notice 12', exact: true });
    await expect(lastAction).toHaveAttribute('href', '/venue/');
    const box = await panel.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height - 4);
    await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => lastAction.evaluate(el => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    })).toBe(true);
    await panel.locator('#appHeaderNotifClose').click();
    await expect(panel).toBeHidden();
  });
}
