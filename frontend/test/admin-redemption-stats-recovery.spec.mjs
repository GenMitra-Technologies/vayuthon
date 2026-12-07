import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Operations Fixture', role: 'super_admin', isSystemToken: true };
const item = { key: 'fixture_meal', label: 'Fixture Meal', category: 'meal', maxCount: 1, stationName: 'Fixture Desk', eligiblePlans: ['team_pass'], isActive: true };
const snapshot = { totalCheckedIn: 15, totalRedemptions: 9, redemptions: { [item.key]: 9 }, recentRedemptions: [] };

test('unavailable claims are not zero and a stats retry leaves the perk editor alone', async ({ page }) => {
  let configReads = 0;
  let statsAvailable = false;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/redemptions/config') {
      expect(route.request().method()).toBe('GET');
      configReads++;
      return route.fulfill({ json: { success: true, items: [item] } });
    }
    if (url.pathname === '/api/admin/redemptions/stats') {
      return statsAvailable ? route.fulfill({ json: { success: true, stats: snapshot } })
        : route.fulfill({ status: 503, json: { success: false } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/redemptions');
  const exportCSV = page.getByRole('button', { name: /Export CSV/ });
  const perk = page.getByRole('row').filter({ hasText: 'Fixture Meal' });
  await expect(page.getByRole('alert').filter({ hasText: /Couldn’t load redemption stats/ })).toBeVisible();
  await expect(exportCSV).toBeDisabled();
  await expect(perk.getByText('0 claimed')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Add Plan Perk/ })).toBeEnabled();
  statsAvailable = true;
  await page.getByRole('button', { name: 'Retry redemption stats' }).click();
  await expect(perk.getByText('9 claimed')).toBeVisible();
  await expect(exportCSV).toBeEnabled();
  expect(configReads).toBe(1);
});
