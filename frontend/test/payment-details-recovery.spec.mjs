import { expect, test } from '@playwright/test';

test('payment details wait for the squad and recover from a failed read without opening checkout', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-captain', role: 'captain', fullName: 'Fixture Captain',
    email: 'captain@example.test', profileComplete: true };
  const team = { id: 'fixture-squad', teamName: 'Fixture Squad', status: 'pending_payment' };
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  let reads = 0;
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
    if (url.pathname === '/api/squad/overview') {
      started.resolve();
      await release.promise;
      return reply({ team });
    }
    if (url.pathname === '/api/squad/payment') {
      expect(request.method()).toBe('GET');
      if (++reads === 1) return route.fulfill({ status: 503, json: { success: false } });
      return reply({ team: { ...team, payment: { orderId: 'fixture-order', provider: 'cashfree', amount: 499, status: 'created' } } });
    }
    if (['/api/squad/payment/retry', '/api/squad/payment/reconcile', '/api/payments/verify'].includes(url.pathname)) {
      writes++;
      return route.abort();
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/dashboard/#payment');
  try {
    await started.promise;
    expect(reads).toBe(0);
  } finally {
    release.resolve();
  }
  await expect(page.getByRole('heading', { name: 'Couldn’t load payment status' })).toBeVisible();
  const resume = page.getByRole('button', { name: 'Continue payment' });
  await expect(resume).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry loading payment status' }).click();
  await expect(page.getByRole('heading', { name: 'Payment status', exact: true })).toBeVisible();
  await expect(resume).toBeEnabled();
  expect(reads).toBe(2);
  expect(writes).toBe(0);
});

test('checking an on-site collection does not call the online checkout retry route', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-captain', role: 'captain', fullName: 'Fixture Captain',
    email: 'captain@example.test', profileComplete: true };
  const team = { id: 'fixture-squad', teamName: 'Fixture Squad', status: 'pending_payment' };
  let reads = 0;
  let writes = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/squad/overview') return reply({ team });
    if (url.pathname === '/api/squad/payment') {
      expect(route.request().method()).toBe('GET');
      const confirmed = ++reads > 1;
      return reply({ team: { ...team, status: confirmed ? 'confirmed' : 'pending_payment',
        payment: { orderId: 'fixture-cash-order', provider: 'cash_on_site', amount: 499, status: confirmed ? 'success' : 'created' } } });
    }
    if (['/api/squad/payment/retry', '/api/squad/payment/reconcile', '/api/payments/verify'].includes(url.pathname)) {
      writes++;
      return route.abort();
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#payment');
  await page.getByRole('button', { name: 'Check payment status' }).click();
  await expect(page.getByText('Your team registration is confirmed.', { exact: true })).toBeVisible();
  expect(reads).toBe(2);
  expect(writes).toBe(0);
});

test('online status confirms a settled order without going through checkout retry', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-captain', role: 'captain', fullName: 'Fixture Captain',
    email: 'captain@example.test', profileComplete: true };
  const team = { id: 'fixture-squad', teamName: 'Fixture Squad', status: 'pending_payment' };
  let reconcileCalls = 0;
  let checkoutCalls = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/squad/overview') return reply({ team });
    if (url.pathname === '/api/squad/payment') {
      // Exercise the stale read immediately after a successful reconciliation.
      return reply({ team: { ...team, payment: { orderId: 'fixture-online-order', provider: 'cashfree', amount: 499, status: 'processing' } } });
    }
    if (url.pathname === '/api/squad/payment/reconcile') {
      reconcileCalls++;
      expect(request.method()).toBe('POST');
      expect(request.postData()).toBeNull();
      return reply({ status: 'confirmed' });
    }
    if (url.pathname === '/api/squad/payment/retry') {
      checkoutCalls++;
      return route.abort();
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#payment');
  const resume = page.getByRole('button', { name: 'Continue payment' });
  await expect(resume).toBeVisible();
  await page.getByRole('button', { name: 'Check payment status' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your team registration is confirmed.' })).toBeVisible();
  await expect(resume).toHaveCount(0);
  expect(reconcileCalls).toBe(1);
  expect(checkoutCalls).toBe(0);
});
