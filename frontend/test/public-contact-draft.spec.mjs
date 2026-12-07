import { expect, test } from '@playwright/test';

test('contact draft remains copyable without an email app', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, announcements: [], config: {} } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(text) { window.syntheticCopiedDraft = text; },
    } });
  });
  await page.goto(origin + '/contact/');
  await page.getByLabel('YOUR NAME').fill('Example Builder');
  await page.getByLabel('PHONE / WHATSAPP').fill('9876543210');
  await page.getByLabel('EMAIL ADDRESS').fill('builder@example.com');
  await page.getByLabel('MESSAGE', { exact: false }).fill('Please confirm the event entrance.');
  await page.getByRole('button', { name: 'Open email draft' }).press('Enter');
  await expect(page.getByText('Nothing has been sent yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Copy email draft' }).press('Enter');
  await expect(page.getByText('Draft copied.')).toBeVisible();
  const copied = await page.evaluate(() => window.syntheticCopiedDraft);
  expect(copied).toContain('To: vayuthon@genmitra.com');
  expect(copied).toContain('Subject: [VAYUTHON registration] Example Builder');
  expect(copied).toContain('Please confirm the event entrance.');
  await expect(page.getByLabel('YOUR NAME')).toHaveValue('Example Builder');
});
