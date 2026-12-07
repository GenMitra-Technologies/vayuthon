import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const register = '/dashboard?action=register';

test('registration guide follows the new-squad window without blocking team invites', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00Z'));
  let config = { status: 'REGISTRATION_OPEN', registrationCloseAt: '2026-12-07T09:30:00Z' };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/how-to-register/');
  const guide = page.locator('article').filter({ hasText: 'Initiate Squad Registration & Set Team Details' }).locator('..');
  const joins = guide.getByRole('link', { name: 'I have a team code', exact: true });
  await expect(joins).toHaveCount(2);
  await expect(guide.locator(`a[href="${register}"]`)).toHaveCount(0);
  await expect(guide.getByText('Registration is closed.', { exact: true })).toBeVisible();
  const refresh = async patch => {
    config = { ...config, ...patch };
    await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/config'),
      page.evaluate(() => window.dispatchEvent(new Event('focus'))),
    ]);
  };
  await refresh({ registrationCloseAt: '2026-12-15T12:30:00Z', registrationCapacity: { full: true } });
  await expect(guide.getByText(/Paid squad slots are full/)).toBeVisible();
  const waitlistLinks = guide.getByRole('link', { name: 'Check the waitlist', exact: true });
  await expect(waitlistLinks).toHaveCount(3);
  for (const link of await waitlistLinks.all()) await expect(link).toHaveAttribute('href', register);
  for (const join of await joins.all()) await expect(join).toHaveAttribute('href', '/dashboard/?action=join');

  await refresh({ registrationCapacity: null });
  const signup = guide.locator(`a[href="${register}"]`);
  await expect(signup).toHaveText(['Register a team', 'team registration', 'See available passes in the portal']);
  await expect(guide.getByText(/Registration closes 15 Dec 2026, 6:00\s*pm IST/i)).toBeVisible();
  for (const link of await signup.all()) {
    await expect(link).not.toHaveAttribute('aria-disabled');
    await expect(link).not.toHaveAttribute('tabindex');
  }
});
