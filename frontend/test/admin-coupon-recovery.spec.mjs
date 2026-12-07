import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const coupon = {
  id: 'fixture-row', code: 'FIXTURE-ONLY-CODE', discount_type: 'fixed', discount_value: 100,
  eligibility: 'anyone', is_active: true,
  discount_coupon_redemptions: [{ status: 'redeemed' }, { status: 'reserved' }],
};

test('coupon controls require current data and retain a confirmed change through a failed refresh', async ({ page }) => {
  let available = false;
  let toggles = 0;
  let refetched = false;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const ok = fields => route.fulfill({ json: { success: true, ...fields } });
    if (url.pathname === '/api/admin/coupons') {
      if (!available) return ok({ coupons: null });
      if (toggles && !refetched) return route.fulfill({ status: 503, json: { success: false, error: 'Coupon list unavailable.' } });
      return ok({ coupons: [{ ...coupon, is_active: !toggles }] });
    }
    if (url.pathname === '/api/admin/coupons/fixture-row') {
      toggles++;
      expect(route.request().method()).toBe('PATCH');
      expect(route.request().postDataJSON()).toEqual({ is_active: false });
      await gate;
      const { discount_coupon_redemptions, ...row } = coupon;
      return ok({ coupon: { ...row, is_active: false } });
    }
    return ok({ user });
  });
  await page.goto(origin + '/dashboard/#admin/coupons');
  const issue = page.getByRole('button', { name: 'Issue coupon' });
  const card = page.getByRole('article').filter({ hasText: coupon.code });
  await expect(page.getByRole('alert').filter({ hasText: /coupons/i })).toBeVisible();
  await expect(page.getByText('No coupons have been issued yet.')).toHaveCount(0);
  await expect(issue).toBeDisabled();
  available = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await card.getByRole('button', { name: 'Disable coupon' }).click();
  try {
    await expect(issue).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByText(`Coupon ${coupon.code} disabled.`, { exact: true })).toBeVisible();
  await expect(card.getByText('Disabled', { exact: true })).toBeVisible();
  await expect(card.getByText('1 redeemed')).toBeVisible();
  await expect(card.getByText('1 reserved')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Enable coupon' })).toBeDisabled();
  refetched = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(card.getByRole('button', { name: 'Enable coupon' })).toBeEnabled();
  expect(toggles).toBe(1);
});
