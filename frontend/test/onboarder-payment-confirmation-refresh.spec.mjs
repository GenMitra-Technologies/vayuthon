import { expect, test } from '@playwright/test';

test('onboarder payment desk does not offer collection again for a confirmed order with stale details', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  let reads = 0;
  let writes = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/onboarder/cash-payments/cash_test/confirm') {
      writes++;
      return route.fulfill({ json: { success: true, message: 'Payment collection confirmed.' } });
    }
    if (url.pathname === '/api/onboarder/payments/VAYU26-SQ-1001') {
      if (++reads === 2) return route.fulfill({ status: 503, json: { success: false, error: 'Temporary outage.' } });
      return route.fulfill({ json: { success: true, team: {
        id: 'squad-1', publicId: 'VAYU26-SQ-1001', teamName: 'Test Squad', registrationPlan: 'team_pass',
        payment: { order_id: 'cash_test', provider: 'cash_on_site', status: reads >= 4 ? 'success' : 'created', amount: 499 },
      } } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#onboarderPayments`);
  await page.getByLabel('Squad ID').fill('VAYU26-SQ-1001');
  const find = page.getByRole('button', { name: 'Find squad' });
  const confirm = page.getByRole('button', { name: 'Confirm collection' });
  await find.click();
  await confirm.click();
  await expect(page.getByText('Payment collection confirmed.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('squad details did not reload');
  await expect(confirm).toHaveCount(0);
  await find.click();
  await expect(page.getByRole('alert')).toContainText('do not collect again');
  await expect(confirm).toHaveCount(0);
  await find.click();
  await expect(page.getByText('Payment: ₹499 · success', { exact: true })).toBeVisible();
  await expect(page.getByText(/do not collect again/)).toHaveCount(0);
  expect(writes).toBe(1);
});
