import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const origin = 'http://127.0.0.1:4321';
const paths = ['/terms/', '/privacy/', '/refunds/', '/shipping/', '/about-the-event/', '/hackathon-in-guntur/', '/colleges/'];

for (const width of [320, 1280]) {
  test(`policy, travel and college pages retain readable text at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 760 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { success: true, config: { status: 'REGISTRATION_CLOSED' }, colleges: [], announcements: [] },
      });
      return url.origin === origin ? route.continue() : route.abort();
    });
    for (const path of paths) {
      await test.step(path, async () => {
        await page.goto(origin + path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        if (path === '/colleges/') await expect(page.getByRole('heading', { name: 'Your campus belongs here.' })).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
        expect(violations.map(({ nodes }) => nodes.map(({ target, failureSummary }) => ({ target, failureSummary })))).toEqual([]);
      });
    }
  });
}
