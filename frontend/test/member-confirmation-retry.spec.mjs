import { expect, test } from '@playwright/test';

test('member confirmation retries a temporary outage without putting its link back in the address bar', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const fixture = 'synthetic-member-link';
  let reads = 0;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === `/api/consent/confirm/${fixture}`) {
      if (++reads === 1) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: { firstName: 'Test Member', college: 'Test College' } });
    }
    if (url.origin === origin && url.pathname === `/confirm/${fixture}/`) {
      // Preview CI does not run the Pages redirect rules; serve the static shell at the original URL.
      return route.fulfill({ response: await route.fetch({ url: `${origin}/confirm/member/` }) });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/confirm/${fixture}/`);
  await expect(page.getByText('Could not load your registration right now. Try again.')).toBeVisible();
  await expect(page).toHaveURL(`${origin}/confirm/member/`);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('Hello Test Member, Test College. Choose for yourself.')).toBeVisible();
  await expect(page).toHaveURL(`${origin}/confirm/member/`);
  expect(reads).toBe(2);
});
