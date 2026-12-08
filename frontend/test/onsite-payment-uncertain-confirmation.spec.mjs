import { expect, test } from '@playwright/test';

const origin = process.env.VALIDATION_TEST_URL ?? 'http://127.0.0.1:4321';
const user = { id: 'test-ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const id = 'VAYU26-SQ-1002';

for (const desk of ['onboarder', 'helpdesk']) {
  test(`${desk} verifies squad status before another attempt after an uncertain collection`, async ({ page }) => {
    const sessionUser = desk === 'helpdesk' ? { ...user, role: 'helpdesk' } : user;
    await page.addInitScript(sessionUser => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    }, sessionUser);
    let writes = 0;
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === `/api/${desk}/cash-payments/cash_test/confirm`) {
        writes++;
        return route.fulfill({ status: 503, json: { success: false, error: 'Payment confirmation service unavailable.' } });
      }
      const payment = { order_id: 'cash_test', provider: 'cash_on_site', status: writes ? 'success' : 'created', amount: 499, currency: 'INR' };
      if (url.pathname === `/api/onboarder/payments/${id}`) {
        return route.fulfill({ json: { success: true, team: { id: 'test-squad', publicId: id, teamName: 'Test Squad', registrationPlan: 'team_pass', payment } } });
      }
      if (url.pathname === '/api/helpdesk/squads/search') {
        return route.fulfill({ json: { success: true, squads: [{ id: 'test-squad', public_id: id, team_name: 'Test Squad', status: writes ? 'confirmed' : 'pending_payment', registration_plan: 'team_pass', payments: [payment] }] } });
      }
      if (url.pathname === '/api/helpdesk/payment-options') return route.fulfill({ json: { success: true, gateways: [] } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user: sessionUser } });
      return url.origin === origin ? route.continue() : route.abort();
    });

    const isHelpdesk = desk === 'helpdesk';
    await page.goto(`${origin}/dashboard/#${isHelpdesk ? 'helpdesk' : 'onboarderPayments'}`);
    await page.getByRole('textbox', { name: isHelpdesk ? 'Search squad accounts' : 'Squad ID' }).fill(id);
    const find = page.getByRole('button', { name: 'Find squad' });
    const record = page.getByRole('button', { name: isHelpdesk ? 'Record collection' : 'Confirm collection' });
    await find.click();
    await record.click();
    await expect(record).toHaveCount(0);
    await expect(page.getByText(/look up the squad again/i)).toBeVisible();
    await find.click();
    await expect(page.getByText('Test Squad', { exact: true }).first()).toBeVisible();
    await expect(record).toHaveCount(0);
    expect(writes).toBe(1);
  });
}

test('helpdesk does not offer to record a confirmed collection if the refreshed status is stale', async ({ page }) => {
  const sessionUser = { ...user, role: 'helpdesk' };
  await page.addInitScript(account => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, sessionUser);
  let reads = 0;
  let writes = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/helpdesk/cash-payments/cash_test/confirm') {
      writes++;
      return route.fulfill({ json: { success: true, message: 'Collection recorded.' } });
    }
    if (url.pathname === '/api/helpdesk/squads/search') {
      const status = ++reads > 2 ? 'success' : 'created';
      return route.fulfill({ json: { success: true, squads: [{
        id: 'test-squad', public_id: id, team_name: 'Test Squad', status: status === 'success' ? 'confirmed' : 'pending_payment',
        registration_plan: 'team_pass', payments: [{ order_id: 'cash_test', provider: 'cash_on_site', status, amount: 499, currency: 'INR' }],
      }] } });
    }
    if (url.pathname === '/api/helpdesk/payment-options') return route.fulfill({ json: { success: true, gateways: [] } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user: sessionUser } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#helpdesk');
  await page.getByRole('textbox', { name: 'Search squad accounts' }).fill(id);
  const find = page.getByRole('button', { name: 'Find squad' });
  const record = page.getByRole('button', { name: 'Record collection' });
  await find.click();
  await record.click();
  await expect.poll(() => reads).toBe(2);
  await expect(page.getByText(/Collection recorded/)).toBeVisible();
  await expect(record).toHaveCount(0);
  await expect(page.getByText(/do not collect again/)).toBeVisible();
  await find.click();
  await expect(page.getByText('success · cash_test')).toBeVisible();
  await expect(page.getByText(/do not collect again/)).toHaveCount(0);
  await expect(record).toHaveCount(0);
  expect(writes).toBe(1);
});
