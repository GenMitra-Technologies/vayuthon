import { expect, test } from '@playwright/test';

test('partner directory retries without labeling ranked non-partners as partner campuses', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  let directoryAvailable = false;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/colleges/partner-wall') {
      if (!directoryAvailable) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, colleges: [{ id: 'approved-partner', name: 'Approved Fixture Partner' }] } });
    }
    if (url.pathname === '/api/leaderboard') {
      return route.fulfill({ json: { success: true, rankings: [{ college_id: 'other-campus', college_name: 'Ranked Non-Partner' }] } });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/colleges/');
  await expect(page.getByRole('alert')).toContainText('Could not load partner colleges');
  await expect(page.getByText('Ranked Non-Partner', { exact: true })).toHaveCount(0);
  directoryAvailable = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Approved Fixture Partner' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
