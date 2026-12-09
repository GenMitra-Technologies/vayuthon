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
  await expect(guide.getByRole('link', { name: 'Dashboard → Payment', exact: true })).toHaveAttribute('href', '/dashboard/#payment');
  await expect(guide.getByText(/Saving a squad does not reserve a spot/)).toBeVisible();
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

test('guide payment link returns a signed-out captain to the saved squad without starting checkout', async ({ page }) => {
  const user = { id: 'copy-captain', email: 'copy-captain@example.test', fullName: 'Test Captain',
    role: 'captain', isSystemToken: true, profileComplete: true };
  const team = { id: 'copy-squad', teamName: 'Saved Test Squad', status: 'pending_payment',
    registrationPlan: 'team_pass', originalPrice: 499, payment: null, planChangeOptions: [] };
  let attempts = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/login') return reply({ user, session: { handle: 'cookie:00000000-0000-4000-8000-000000000022' } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (['/api/squad/overview', '/api/squad/payment'].includes(url.pathname)) return reply({ team });
    if (url.pathname === '/api/squad/payment/retry') { attempts++; return route.abort(); }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/how-to-register/');
  await page.getByRole('link', { name: 'Dashboard → Payment', exact: true }).press('Enter');
  await expect(page).toHaveURL(/login\/\?redirect=/);
  await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel(/^password$/i).fill('test-password');
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
  await expect(page).toHaveURL(/dashboard\/#payment$/);
  await expect(page.getByText('Squad Created', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Choose payment method/ })).toBeVisible();
  expect(attempts).toBe(0);
});
