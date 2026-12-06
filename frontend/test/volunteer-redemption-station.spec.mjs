import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

async function mockDashboard(page, respond, sessionUser = user) {
  await page.addInitScript((user) => {
    if (sessionStorage.getItem('test-session-seeded')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    sessionStorage.setItem('test-session-seeded', 'true');
  }, sessionUser);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return respond(route, url);
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('the volunteer meal desk never guesses a station when more than one meal is active', async ({ page }) => {
  const volunteer = { id: 'volunteer', email: 'volunteer@example.test', fullName: 'Test Volunteer', role: 'volunteer', profileComplete: true };
  let unavailable = true;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: volunteer } });
    if (url.pathname === '/api/content/redemptions/items') {
      if (unavailable) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, items: [
        { key: 'meal_midnight_snack', label: 'Midnight Snack', category: 'snack' },
        { key: 'day_lunch', label: 'Lunch Counter', category: 'meal' },
        { key: 'day_dinner', label: 'Dinner Counter', category: 'meal' },
      ] } });
    }
    return route.fulfill({ json: { success: true } });
  }, volunteer);
  await page.goto(`${origin}/dashboard/#volunteerRedeem`);
  const open = page.getByRole('button', { name: /Open QR scanner/ });
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load the redemption stations' })).toBeVisible();
  await expect(open).toBeDisabled();

  unavailable = false;
  await page.getByRole('button', { name: 'Retry loading stations' }).click();
  const dinner = page.getByRole('button', { name: /Dinner Counter/ });
  await expect(dinner).toBeVisible();
  await expect(page.getByRole('button', { name: /Midnight Snack/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(open).toBeDisabled();
  await dinner.click();
  await expect(page.getByRole('button', { name: /Open QR scanner.*Dinner Counter/ })).toBeEnabled();
});
