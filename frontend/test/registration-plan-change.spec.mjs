import { expect, test } from '@playwright/test';

test('the captain can change a deferred plan and payment confirmation removes the option', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-captain', role: 'captain', fullName: 'Fixture Captain',
    email: 'captain@example.test', profileComplete: true };
  const team = { id: 'fixture-squad', teamName: 'Fixture Squad', status: 'pending_payment',
    registrationPlan: 'team_pass', originalPrice: 499, payment: null,
    planChangeOptions: [{ id: 'team_pass_meals', name: 'Team Pass + Meals', price: 1199 }] };
  let writes = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/squad/overview') return reply({ team: { id: team.id, teamName: team.teamName, status: team.status } });
    if (url.pathname === '/api/squad/payment') return reply({ team });
    if (url.pathname === '/api/squad/payment/plan') {
      expect(request.method()).toBe('PATCH');
      expect(request.postDataJSON()).toEqual({ plan: 'team_pass_meals', currentPlan: 'team_pass', expectedPrice: 1199 });
      writes++;
      team.registrationPlan = 'team_pass_meals';
      team.originalPrice = 1199;
      team.planChangeOptions = [{ id: 'team_pass', name: 'Team Pass', price: 499 }];
      return reply({});
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(origin + '/dashboard/#payment');
  const change = page.getByRole('button', { name: 'Change plan', exact: true });
  await change.click();
  await page.getByRole('radio', { name: /Team Pass \+ Meals/ }).check();
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Plan changed to Team Pass + Meals. No payment was taken.')).toBeVisible();
  await expect(page.getByText('₹1199', { exact: true })).toBeVisible();
  expect(writes).toBe(1);
  team.status = 'confirmed';
  team.payment = { provider: 'cashfree', status: 'success', amount: 1199 };
  // Even a stale options list cannot show the control after confirmation.
  await page.getByRole('button', { name: 'Check payment status' }).click();
  await expect(page.getByText('Paid & verified', { exact: true })).toBeVisible();
  await expect(change).toHaveCount(0);
  expect(writes).toBe(1);
});

test('Cashfree cancellation keeps the selection and old price until the gateway confirms', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-cash-captain', role: 'captain', fullName: 'Fixture Captain',
    email: 'captain@example.test', profileComplete: true };
  const team = { id: 'fixture-cash-squad', teamName: 'Fixture Cashfree Squad', status: 'pending_payment',
    registrationPlan: 'team_pass', originalPrice: 499,
    payment: { orderId: 'CF_fixture_123', provider: 'cashfree', status: 'created', amount: 499 },
    planChangeCancelsCheckout: true,
    planChangeOptions: [{ id: 'team_pass_meals', name: 'Team Pass + Meals', price: 1199 }] };
  let requests = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/squad/overview') return reply({ team: { id: team.id, teamName: team.teamName, status: team.status } });
    if (url.pathname === '/api/squad/payment') return reply({ team });
    if (url.pathname === '/api/squad/payment/plan') {
      expect(request.postDataJSON()).toEqual({ plan: 'team_pass_meals', currentPlan: 'team_pass', expectedPrice: 1199, cancelCheckout: true });
      if (++requests === 1) return route.fulfill({ status: 202, json: { success: false, cancellationPending: true } });
      team.registrationPlan = 'team_pass_meals';
      team.originalPrice = 1199;
      team.payment = null;
      team.planChangeCancelsCheckout = false;
      team.planChangeOptions = [{ id: 'team_pass', name: 'Team Pass', price: 499 }];
      return reply({});
    }
    if (url.pathname === '/api/squad/payment/retry') throw Error('Checkout must not open during a plan change');
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(origin + '/dashboard/#payment');
  await page.getByRole('button', { name: 'Cancel checkout & change plan', exact: true }).click();
  const picker = page.getByRole('region', { name: 'Choose a new plan' });
  await expect(picker).toBeVisible();
  expect(await picker.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await expect(page.getByRole('button', { name: 'Cancel checkout and save plan' })).toBeDisabled();
  const option = picker.getByRole('radio', { name: /Team Pass \+ Meals/ });
  await option.focus();
  await page.keyboard.press('Space');
  await expect(option).toBeChecked();
  await page.getByRole('button', { name: 'Cancel checkout and save plan' }).click();
  await expect(page.getByText('₹499', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue payment' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /Team Pass \+ Meals/ })).toBeChecked();
  await page.getByRole('button', { name: 'Check cancellation' }).click();
  await expect(page.getByText('Plan changed to Team Pass + Meals. No payment was taken.')).toBeVisible();
  await expect(page.getByText('₹1199', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose payment method' })).toBeVisible();
  expect(requests).toBe(2);
});
