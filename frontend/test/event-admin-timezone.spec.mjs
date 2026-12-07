import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'America/Los_Angeles' });
const origin = 'http://127.0.0.1:4321';
const admin = { id: 'ops', email: 'ops@example.test', fullName: 'Fixture Operations', role: 'super_admin', isSystemToken: true };

async function dashboard(page, hash, respond) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, admin);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const json = fields => route.fulfill({ json: { success: true, ...fields } });
    return respond(route, url.pathname, json) || json({ user: admin });
  });
  await page.goto(`${origin}/dashboard/#${hash}`);
}

test('coupon expiry is saved in event time even from a browser overseas', async ({ page }) => {
  let submitted;
  await dashboard(page, 'admin/coupons', (route, path, json) => {
    if (path !== '/api/admin/coupons') return;
    if (route.request().method() !== 'POST') return json({ coupons: [] });
    submitted = route.request().postDataJSON();
    return json({ code: submitted.code, coupon: { ...submitted, id: 'fixture-coupon', is_active: true } });
  });
  await page.getByRole('button', { name: 'Issue coupon' }).click();
  await page.getByLabel('Coupon code').fill('TEST-DATE');
  await page.getByLabel(/Discount value/).fill('10');
  await page.getByLabel(/Expiration date/).fill('2026-12-15T23:45');
  await page.getByRole('button', { name: 'Create coupon' }).click();
  await expect.poll(() => submitted?.expires_at).toBe('2026-12-15T18:15:00.000Z');
  await page.getByRole('button', { name: 'Issue coupon' }).click();
  await expect(page.getByText('Expiration date (IST)', { exact: false })).toBeVisible();
});

test('admin coordinator shifts send explicit IST instants', async ({ page }) => {
  let submitted;
  await dashboard(page, 'admin/coordinatorOps', (route, path, json) => {
    if (path === '/api/admin/coordinator-operations') return json({ assignments: [], coordinators: [] });
    if (path !== '/api/admin/coordinator-assignments') return;
    submitted = route.request().postDataJSON();
    return json({ assignment: { id: 'fixture-shift' } });
  });
  await page.getByLabel(/Task instructions/).fill('Fixture opening shift');
  await page.getByLabel(/Shift starts/).fill('2026-12-19T09:00');
  await page.getByLabel(/Shift ends/).fill('2026-12-19T13:00');
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect.poll(() => [submitted?.shiftStart, submitted?.shiftEnd]).toEqual([
    '2026-12-19T03:30:00.000Z', '2026-12-19T07:30:00.000Z',
  ]);
});
