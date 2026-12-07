import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const identity = role => ({ id: 'fixture-ops', email: 'ops@example.test', fullName: 'Fixture Operations', role, isSystemToken: true });
const settings = { visitorRegistrationEnabled: true, visitorPaymentRequired: true, visitorFee: 125, visitorPaymentMode: 'upi' };
const configFailure = route => route.fulfill({ status: 503, json: { success: false, error: 'Settings temporarily unavailable.' } });

async function dashboard(page, role, hash, reply) {
  const user = identity(role);
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.startsWith('/api/')) return reply(route, url) || route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
}

test('visitor desk retries its settings before showing the correct UPI-only form', async ({ page }) => {
  let settingsAvailable = false;
  const submitted = [];
  await dashboard(page, 'onboarder', 'onboarderVisitors', (route, url) => {
    if (url.pathname === '/api/config') return settingsAvailable ? route.fulfill({ json: { success: true, config: settings } }) : configFailure(route);
    if (url.pathname === '/api/onboarder/visitors' && route.request().method() === 'POST') {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: { success: true, visitor: { public_id: 'FIXTURE-VISITOR' } } });
    }
  });
  await expect(page.getByRole('heading', { name: 'Visitor settings unavailable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save visitor' })).toHaveCount(0);
  settingsAvailable = true;
  await page.getByRole('button', { name: 'Retry visitor settings' }).click();
  await expect(page.getByRole('combobox', { name: 'Payment method' })).toHaveValue('upi');
  await expect(page.getByText('ADMISSION FEE · ₹125')).toBeVisible();
  await page.getByLabel('Full name').fill('Fixture Visitor');
  await page.getByRole('button', { name: 'Save visitor' }).click();
  await expect(page.getByLabel(/UTR number/i)).toHaveAttribute('aria-invalid', 'true');
  expect(submitted).toHaveLength(0);
  await page.getByLabel(/UTR number/i).fill('123456789');
  await page.getByRole('button', { name: 'Save visitor' }).click();
  await expect(page.getByText('Visitor recorded: FIXTURE-VISITOR')).toBeVisible();
  expect(submitted).toHaveLength(1);
  expect(submitted[0]).toMatchObject({ paymentMethod: 'upi', paymentReference: '123456789' });
});

test('a free visitor admission does not send a payment method or reference', async ({ page }) => {
  const submitted = [];
  await dashboard(page, 'onboarder', 'onboarderVisitors', (route, url) => {
    if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config: { ...settings, visitorPaymentRequired: false } } });
    if (url.pathname === '/api/onboarder/visitors' && route.request().method() === 'POST') {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, json: { success: true, visitor: { public_id: 'FIXTURE-FREE' } } });
    }
  });
  await expect(page.getByRole('heading', { name: 'Register a visitor' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Payment method' })).toHaveCount(0);
  await page.getByLabel('Full name').fill('Fixture Visitor');
  await page.getByRole('button', { name: 'Save visitor' }).click();
  await expect(page.getByText('Visitor recorded: FIXTURE-FREE')).toBeVisible();
  expect(submitted).toHaveLength(1);
  expect(submitted[0]).not.toHaveProperty('paymentMethod');
  expect(submitted[0]).not.toHaveProperty('paymentReference');
});

test('admin cannot save default payment settings if the current settings failed to load', async ({ page }) => {
  let loads = 0;
  await dashboard(page, 'super_admin', 'admin/payments', (route, url) => {
    if (url.pathname !== '/api/admin/config') return;
    expect(route.request().method()).toBe('GET');
    if (++loads === 1) return configFailure(route);
    return route.fulfill({ json: { success: true, config: { public_checkout_enabled: true, enabled_payment_gateways: ['cashfree'] } } });
  });
  await expect(page.getByRole('heading', { name: 'Payment settings unavailable' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Enable public portal checkout' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry payment settings' }).click();
  await expect(page.getByRole('checkbox', { name: 'Enable public portal checkout' })).toBeChecked();
  expect(loads).toBe(2);
});

test('an unconfirmed visitor save preserves the draft and prevents a blind resubmit', async ({ page }) => {
  const submitted = [];
  await dashboard(page, 'onboarder', 'onboarderVisitors', (route, url) => {
    if (url.pathname === '/api/config') {
      return route.fulfill({ json: { success: true, config: { ...settings, visitorPaymentRequired: false } } });
    }
    if (url.pathname === '/api/onboarder/visitors' && route.request().method() === 'POST') {
      submitted.push(route.request().postDataJSON());
      const visitor = submitted.length === 1 ? {} : { public_id: 'FIXTURE-ISSUED' };
      return route.fulfill({ status: 201, json: { success: true, visitor } });
    }
  });
  await page.getByLabel('Full name').fill('Fixture Visitor');
  const save = page.getByRole('button', { name: 'Save visitor' });
  await save.press('Enter');
  await expect(page.getByText('The save could not be confirmed. Check the Visitor list before trying again.')).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveValue('Fixture Visitor');
  await expect(save).toBeDisabled();
  expect(submitted).toHaveLength(1);
  await page.getByRole('button', { name: 'I checked; allow another attempt' }).press('Enter');
  await expect(save).toBeEnabled();
  await save.press('Enter');
  await expect(page.getByText('Visitor recorded: FIXTURE-ISSUED')).toBeVisible();
  await expect(page.getByLabel('Full name')).toHaveValue('');
  expect(submitted).toHaveLength(2);
});
