import { expect, test } from '@playwright/test';

test('public awards show published campuses after retrying a failed read', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  let reads = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/api/content/awards') return url.origin === origin ? route.continue() : route.abort();
    if (++reads === 1) return route.fulfill({ status: 500, json: { success: false } });
    return route.fulfill({ json: {
      success: true,
      categories: [
        { id: 'fixture-award', name: 'Fixture Campus Award', description: 'Fixture award description', rule_type: 'manual' },
        { id: 'fixture-pending', name: 'Fixture Pending Award', description: 'No award yet', rule_type: 'manual' },
      ],
      publishedAwards: [
        { id: 'fixture-published', categoryId: 'fixture-award', collegeName: 'Fixture Recognized Campus', note: 'Fixture citation' },
      ],
    } });
  });
  await page.goto(origin + '/awards/');
  await expect(page.getByRole('alert')).toContainText('Awards could not be loaded');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture Campus Award' })).toBeVisible();
  await expect(page.getByText('Fixture Recognized Campus', { exact: true })).toBeVisible();
  await expect(page.getByText('Fixture citation', { exact: true })).toBeVisible();
  await expect(page.getByText('Nominations and verifications in progress...')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
