import { expect, test } from '@playwright/test';

test('registration referral lookup can recover without making the user remove the code', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'captain', email: 'captain@example.test', fullName: 'Test Captain', role: 'captain', isSystemToken: true };
  let checks = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/referrals/validate/SQ-ABC123') {
      if (++checks === 1) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, valid: true, name: 'Fixture Squad' } });
    }
    if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config: { status: 'REGISTRATION_OPEN' } } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user, team: null } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#register`);
  const field = page.getByLabel('REFERRAL CODE (OPTIONAL)');
  await field.fill('SQ-ABC123');
  await expect(page.getByText('Could not check this code right now. Your code is still entered.')).toBeVisible();
  await expect(page.getByText(/We could not find this code/)).toHaveCount(0);
  await expect(field).toHaveValue('SQ-ABC123');
  await page.getByRole('button', { name: 'Retry referral check' }).click();
  await expect(page.getByText(/Code recognized: Fixture Squad/)).toBeVisible();
  expect(checks).toBe(2);
});
