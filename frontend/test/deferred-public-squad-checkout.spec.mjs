import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

for (const granted of [false, true]) test(`${granted ? 'An approved waitlist captain' : 'A public captain'} saves a squad before choosing to pay`, async ({ page }) => {
  const user = {
    id: 'fixture-captain', email: 'captain@example.test', fullName: 'Test Captain', phone: '9876543210',
    role: 'captain', isSystemToken: true, profileComplete: true, participantStatus: 'independent',
  };
  const team = {
    id: 'fixture-squad', teamName: 'Deferred Fixture Squad', status: 'pending_payment',
    registrationPlan: 'team_pass', originalPrice: 499, payment: null, planChangeOptions: [],
  };
  let saved = false;
  let registrationAttempts = 0;
  let checkoutStarts = 0;
  let verified = false;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(sessionUser => {
    let launches = 0;
    window.Cashfree = () => ({ checkout: async () => ++launches === 1 ? {} : { paymentDetails: {} } });
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/config') return reply({
      config: { status: 'REGISTRATION_OPEN', publicCheckoutEnabled: true, enabledPaymentGateways: ['cashfree'],
        ...(granted && { registrationCapacity: { full: true, limit: 1, confirmed: 1, remaining: 0 } }) },
    });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/registrations/waitlist-access') {
      expect(granted).toBe(true);
      expect(request.headers().authorization).toBe('Bearer test-session');
      return reply({ allowed: true });
    }
    if (url.pathname === (granted ? '/api/registrations/waitlist-register' : '/api/registrations')) {
      expect(request.method()).toBe('POST');
      const requestBody = request.postDataJSON();
      expect(requestBody.expectedPrice).toBe(499);
      expect(requestBody.preferredProvider).toBeUndefined();
      registrationAttempts++;
      if (registrationAttempts === 1) {
        return route.fulfill({ status: 409, json: {
          success: false, error: 'Registration failed', code: 'SQUAD_NAME_TAKEN',
          message: 'This squad name is already taken. Choose a different name.',
        } });
      }
      expect(requestBody.teamName).toBe('Renamed Fixture Squad');
      saved = true;
      return reply({ teamId: team.id, teamName: team.teamName, status: team.status,
        payment: { required: true, deferred: true, fee: 499, plan: { name: 'Team Pass' } } });
    }
    if (url.pathname === '/api/squad/overview') return reply({ team: saved ? team : null });
    if (url.pathname === '/api/squad/payment') return reply({ team });
    if (url.pathname === '/api/squad/payment/gateways') return reply({ gateways: ['cashfree'] });
    if (url.pathname === '/api/squad/payment/retry') {
      expect(saved).toBe(true);
      expect(request.postDataJSON()).toEqual(checkoutStarts ? null : { provider: 'cashfree' });
      checkoutStarts++;
      team.payment = { orderId: 'cf_test_fixture', provider: 'cashfree', status: 'created', amount: 499 };
      return reply({ status: 'pending_payment', payment: { orderId: team.payment.orderId, provider: 'cashfree', amountSubunits: 49900, paymentSessionId: 'fixture_session' } });
    }
    if (url.pathname === '/api/payments/verify') {
      team.status = 'confirmed';
      team.payment = { orderId: 'cf_test_fixture', provider: 'cashfree', status: 'success', amount: 499 };
      verified = true;
      return reply({});
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(`${origin}/dashboard/?action=register`);
  if (granted) await expect(page.getByText(/You have approval to register one squad/)).toBeVisible();
  await page.getByRole('textbox', { name: /TEAM \/ SQUAD NAME/ }).fill(team.teamName);
  await page.getByRole('textbox', { name: /PROBLEM STATEMENT \/ PROJECT TITLE/ }).fill('Make public transport easier to navigate');
  await page.getByRole('button', { name: /Continue to Squad Roster/ }).click();
  await page.getByRole('button', { name: /Continue to Review/ }).click();
  await page.getByRole('button', { name: /Save squad/ }).click();
  const notice = page.getByRole('region', { name: 'Privacy notice details' });
  await notice.press('End');
  await page.getByRole('button', { name: /I agree & continue/i }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'This squad name is already taken.' })).toBeVisible();
  const squadName = page.getByRole('textbox', { name: /TEAM \/ SQUAD NAME/ });
  await expect(squadName).toHaveValue(team.teamName);
  await expect(page.getByRole('textbox', { name: /PROBLEM STATEMENT \/ PROJECT TITLE/ })).toHaveValue('Make public transport easier to navigate');
  expect(checkoutStarts).toBe(0);
  await squadName.fill('Renamed Fixture Squad');
  await page.getByRole('button', { name: /Continue to Squad Roster/ }).click();
  await page.getByRole('button', { name: /Continue to Review/ }).click();
  await page.getByRole('button', { name: /Save squad/ }).click();
  await notice.press('End');
  await page.getByRole('button', { name: /I agree & continue/i }).click();
  await expect(page.getByRole('heading', { name: 'Squad Created', exact: true })).toBeVisible();
  expect(registrationAttempts).toBe(2);
  await expect(page.getByText('No payment was started when you saved.')).toBeVisible();
  expect(checkoutStarts).toBe(0);
  await page.getByRole('button', { name: /Go to Payment/ }).click();
  await expect(page.getByRole('heading', { name: 'Payment status', exact: true })).toBeVisible();
  await expect(page.getByText('Squad Created', { exact: true })).toBeVisible();
  expect(checkoutStarts).toBe(0);
  await page.getByRole('button', { name: /Choose payment method|Pay now/ }).click();
  expect(checkoutStarts).toBe(0);
  await page.getByRole('button', { name: /Pay with Cashfree/ }).click();
  await expect(page.getByText('Payment Pending', { exact: true })).toBeVisible();
  expect(checkoutStarts).toBe(1);
  expect(verified).toBe(false);
  await page.getByRole('button', { name: /Continue payment/ }).click();
  await expect(page.getByText('Paid & verified', { exact: true })).toBeVisible();
  expect(checkoutStarts).toBe(2);
  expect(verified).toBe(true);
});
