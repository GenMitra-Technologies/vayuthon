import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'America/Los_Angeles' });
const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Fixture Operations', role: 'super_admin', isSystemToken: true };
const original = {
  id: 'fixture-sponsor', name: 'Fixture Sponsor', tier: 'partner', display_order: 1, is_active: false,
  published_from: '2026-12-19T03:30:42.123Z', published_until: '2026-12-19T07:30:17.456Z',
};

async function openSponsor(page) {
  const submitted = [];
  let sponsor = original;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const json = fields => route.fulfill({ json: { success: true, ...fields } });
    if (url.pathname === '/api/admin/sponsors/fixture-sponsor' && route.request().method() === 'PUT') {
      const update = route.request().postDataJSON();
      submitted.push(update);
      sponsor = { ...sponsor, ...update };
      return json({ sponsor });
    }
    return json({ user, sponsors: [sponsor], inquiries: [], config: {} });
  });
  await page.goto(origin + '/dashboard/#admin/sponsors');
  const card = page.getByRole('article').filter({ hasText: original.name });
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  return submitted;
}

test('editing sponsor copy preserves both exact publication timestamps', async ({ page }) => {
  const submitted = await openSponsor(page);
  await page.getByLabel(/Sponsor name/).fill('Fixture Sponsor Renamed');
  await page.getByRole('button', { name: 'Save Sponsor', exact: true }).click();
  await expect.poll(() => submitted.length).toBe(1);
  expect(submitted[0].published_from).toBeUndefined();
  expect(submitted[0].published_until).toBeUndefined();
});

test('changing a sponsor publication time uses India time and keeps the other bound', async ({ page }) => {
  const submitted = await openSponsor(page);
  await page.getByLabel(/Publication end/).fill('2026-12-19T14:15');
  await page.getByRole('button', { name: 'Save Sponsor', exact: true }).click();
  await expect.poll(() => submitted.length).toBe(1);
  expect(submitted[0].published_until).toBe('2026-12-19T08:45:00.000Z');
  expect(submitted[0].published_from).toBeUndefined();
});
