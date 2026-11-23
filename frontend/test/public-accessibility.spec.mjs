import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const origin = 'http://127.0.0.1:4321';
test.use({ reducedMotion: 'reduce' });

for (const width of [390, 1280]) {
  test(`key public pages pass axe checks at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    for (const path of ['/', '/login/', '/schedule/', '/plans/', '/registration/status/']) {
      await page.goto(origin + path);
      const result = await new AxeBuilder({ page }).analyze();
      expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), path).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(width);
    }
    await page.goto(origin + '/plans/');
    const comparison = page.getByRole('region', { name: 'Compare registration plans' });
    await comparison.focus();
    await expect(comparison).toBeFocused();
  });
}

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
