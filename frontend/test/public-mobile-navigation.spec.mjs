import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
test.use({ reducedMotion: 'reduce' });

async function openPage(page, viewport) {
  await page.setViewportSize(viewport);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { success: true, config: { status: 'REGISTRATION_CLOSED' }, announcements: [] },
    });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/schedule/');
}

test('mobile navigation keeps keyboard focus in visible controls and restores it', async ({ page }) => {
  await openPage(page, { width: 320, height: 568 });
  const toggle = page.getByRole('button', { name: 'Open Navigation Menu' });
  await toggle.focus();
  await page.locator('#mobileDrawerClose').evaluate(button => button.focus());
  await expect(toggle).toBeFocused();

  await page.keyboard.press('Enter');
  const drawer = page.getByRole('dialog', { name: 'Mobile Navigation' });
  const close = drawer.getByRole('button', { name: 'Close Navigation Menu' });
  const login = drawer.getByRole('link', { name: 'Portal Login' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(login).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();

  const partners = drawer.getByRole('button', { name: 'Partners & Recognition' });
  await expect(partners).toHaveAttribute('aria-expanded', 'false');
  await expect(drawer.getByRole('link', { name: 'Our Partner Colleges' })).toHaveCount(0);
  await partners.focus();
  await drawer.locator('#mobileCampusesAccordionPanel a').first().evaluate(link => link.focus());
  await expect(partners).toBeFocused();
  await partners.press('Enter');
  await expect(drawer.getByRole('link', { name: 'Our Partner Colleges' })).toBeVisible();
  await partners.press('Enter');
  await expect(drawer.getByRole('link', { name: 'Our Partner Colleges' })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('mobile navigation scrolls on short screens and unlocks the page on desktop resize', async ({ page }) => {
  await openPage(page, { width: 667, height: 375 });
  const toggle = page.getByRole('button', { name: 'Open Navigation Menu' });
  const drawer = page.getByRole('dialog', { name: 'Mobile Navigation' });
  await toggle.click();
  const login = drawer.getByRole('link', { name: 'Portal Login' });
  await login.scrollIntoViewIfNeeded();
  await expect(login).toBeInViewport();
  await expect(drawer.getByRole('button', { name: 'Close Navigation Menu' })).toBeInViewport();

  await page.setViewportSize({ width: 1280, height: 760 });
  await expect(toggle).toBeHidden();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  await page.locator('#main-content').evaluate(main => window.scrollBy(0, main.clientHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});
