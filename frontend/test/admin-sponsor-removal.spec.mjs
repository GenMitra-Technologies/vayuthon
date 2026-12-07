import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const sponsor = { id: 'fixture-sponsor', name: 'Fixture Sponsor', tier: 'partner', display_order: 1, is_active: false };

test('admin only removes a sponsor card after the server confirms deletion', async ({ page }) => {
  let confirmed = false;
  let deletionAttempts = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/sponsors/fixture-sponsor') {
      expect(route.request().method()).toBe('DELETE');
      deletionAttempts++;
      await gate;
      return route.fulfill({ json: { success: confirmed } });
    }
    return route.fulfill({ json: { success: true, user, sponsors: [sponsor], inquiries: [], config: {} } });
  });
  await page.goto(origin + '/dashboard/#admin/sponsors');
  const card = page.getByRole('article').filter({ hasText: sponsor.name });
  const remove = card.getByRole('button', { name: 'Delete', exact: true });
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  try {
    await expect(remove).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t confirm sponsor removal.' })).toBeVisible();
  await expect(page.getByText('Sponsor removed.', { exact: true })).toHaveCount(0);
  await expect(card).toBeVisible();
  confirmed = true;
  await page.reload();
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  await expect(page.getByText('Sponsor removed.', { exact: true })).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(deletionAttempts).toBe(2);
});
