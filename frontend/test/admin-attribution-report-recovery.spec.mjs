import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Operations Fixture', role: 'super_admin', isSystemToken: true };

test('an attribution outage is not shown as zero views', async ({ page }) => {
  let available = false;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/attribution/summary') {
      return available ? route.fulfill({ json: {
        success: true,
        registrations: { total: 0, confirmed: 0, bySource: {}, byMedium: {}, byCampaign: {}, byReferralCode: {}, byReferrerDomain: {} },
        viewers: { totalViews: 0, liveStreamViews: 0, topPages: [], topSources: [] },
      } }) : route.fulfill({ status: 503, json: { success: false, error: 'Attribution report unavailable.' } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/attribution');
  const views = page.getByText('TOTAL WEBSITE PAGEVIEWS', { exact: true }).locator('..');
  await expect(page.getByRole('alert').filter({ hasText: 'Attribution report unavailable.' })).toBeVisible();
  await expect(views.getByText('—', { exact: true })).toBeVisible();
  await expect(views.getByText('0', { exact: true })).toHaveCount(0);
  available = true;
  await page.getByRole('button', { name: /refresh data/i }).click();
  await expect(views.getByText('0', { exact: true })).toBeVisible();
});
