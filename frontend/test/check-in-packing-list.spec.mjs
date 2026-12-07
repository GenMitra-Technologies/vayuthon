import { expect, test } from '@playwright/test';

test('the packing checklist links to the printable permission form for under-18 participants', async ({ page, baseURL }) => {
  const origin = baseURL ?? 'http://127.0.0.1:4321';
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
  });
  await page.goto(origin + '/what-to-bring/');
  const form = page.getByRole('link', { name: 'parent or guardian permission form' });
  await expect(form.locator('..')).toContainText('Participants under 18: Bring a printed, signed');
  await expect(form).toHaveAttribute('href', '/parent-form/');
  const href = await form.getAttribute('href');
  const response = await page.goto(new URL(href, page.url()).href);
  expect(response.ok()).toBe(true);
  await expect(page.locator('#parent-title')).toContainText('permission form');
  await expect(page.getByRole('button', { name: 'Print / Save as PDF' })).toBeVisible();
});
