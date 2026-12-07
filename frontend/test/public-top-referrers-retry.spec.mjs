import { expect, test } from '@playwright/test';

test('public squad recognition retries independently of ambassador standings', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  let topReads = 0;
  let boardReads = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/referrals/top-squads') {
      if (++topReads === 1) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, enabled: true, squads: [{ teamName: 'Fixture Opt-In Squad', paidCount: 3 }] } });
    }
    if (url.pathname === '/api/ambassadors/leaderboard') {
      boardReads++;
      return route.fulfill({ json: { success: true, finalized: false, studentAmbassadors: [], influencers: [] } });
    }
    if (url.pathname === '/api/ambassadors/summary') return route.fulfill({ json: { success: true } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/ambassadors/');
  await expect(page.getByText('Top referring squads are temporarily unavailable.')).toBeVisible();
  await expect(page.getByText('No squads have reached the public recognition threshold yet.')).toHaveCount(0);
  await expect.poll(() => boardReads).toBe(1);
  await page.getByRole('button', { name: 'Retry squad recognition' }).click();
  await expect(page.getByText('Fixture Opt-In Squad', { exact: true })).toBeVisible();
  await expect(page.getByText('Top referring squads are temporarily unavailable.')).toHaveCount(0);
  expect(boardReads).toBe(1);
  expect(topReads).toBe(2);
});
