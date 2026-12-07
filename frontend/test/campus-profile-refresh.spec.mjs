import { expect, test } from '@playwright/test';

test('a campus profile outage can retry without labeling a non-partner as an official partner', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const collegeId = 'fixture-campus';
  let available = false;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/leaderboard/college/' + collegeId) {
      if (!available) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, detail: {
        college: { id: collegeId, name: 'Fixture Campus', partner_status: 'non_partner' },
        ranks: { overall: null }, stats: { verifiedParticipants: 0, score: 0, nextRankPointsNeeded: 0 },
      } } });
    }
    if (url.pathname === '/api/leaderboard') return route.fulfill({ json: { success: true, rankings: [], total: 0 } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/leaderboard/?college=' + collegeId);
  await expect(page.getByText('Could not load the campus profile.', { exact: true })).toBeVisible();
  await expect(page.getByText('This campus profile was not found.', { exact: true })).toHaveCount(0);
  available = true;
  await page.getByRole('button', { name: 'Retry campus profile' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture Campus', exact: true })).toBeVisible();
  await expect(page.getByText('VAYUTHON 2026 Campus', { exact: true })).toBeVisible();
  await expect(page.getByText('Official Partner College of VAYUTHON 2026', { exact: true })).toHaveCount(0);
});
