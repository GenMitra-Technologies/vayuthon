import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { verifyOrderStatusOnServer } from '../src/utils/registration-status.ts';

test('verifyOrderStatusOnServer rejects missing or malformed order_id values', async () => {
  let fetched = false;
  const mockFetch = async () => {
    fetched = true;
    return new Response('{}', { status: 200 });
  };

  for (const invalidId of ['', '   ', 'bad', 'CF_bad!@#', 'x'.repeat(65)]) {
    const result = await verifyOrderStatusOnServer(invalidId, 'https://api.example.com', mockFetch);
    assert.equal(result.state, 'invalid');
    assert.equal(fetched, false);
  }
});

test('verifyOrderStatusOnServer returns confirmed when server status endpoint confirms success', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET' });
    return new Response(
      JSON.stringify({ success: true, orderId: 'CF_12345678_999', status: 'success', verified: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const result = await verifyOrderStatusOnServer('CF_12345678_999', 'https://api.example.com/', mockFetch);
  assert.equal(result.state, 'confirmed');
  assert.equal(result.orderId, 'CF_12345678_999');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.example.com/api/payments/status/CF_12345678_999');
});

test('verifyOrderStatusOnServer verifies live with POST /api/payments/verify when status is still pending/created', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || 'GET', body: init?.body });
    if (String(url).includes('/api/payments/status/')) {
      return new Response(
        JSON.stringify({ success: true, orderId: 'CF_pending_to_paid', status: 'created', provider: 'cashfree', verified: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (String(url).endsWith('/api/payments/verify')) {
      return new Response(
        JSON.stringify({ success: true, orderId: 'CF_pending_to_paid', status: 'confirmed', message: 'Payment verified successfully.' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await verifyOrderStatusOnServer('CF_pending_to_paid', 'https://api.example.com', mockFetch);
  assert.equal(result.state, 'confirmed');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].body), { provider: 'cashfree', orderId: 'CF_pending_to_paid' });
});

test('verifyOrderStatusOnServer keeps status pending when server verify rejects unpaid order', async () => {
  const mockFetch = async (url) => {
    if (String(url).includes('/api/payments/status/')) {
      return new Response(
        JSON.stringify({ success: true, orderId: 'CF_still_active', status: 'processing', provider: 'cashfree', verified: false }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({ success: false, error: 'Cashfree order status is ACTIVE, expected PAID' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const result = await verifyOrderStatusOnServer('CF_still_active', 'https://api.example.com', mockFetch);
  assert.equal(result.state, 'pending');
  assert.match(result.message, /ACTIVE, expected PAID/);
});

test('verifyOrderStatusOnServer handles not_found and refunded states accurately', async () => {
  const notFound = await verifyOrderStatusOnServer('CF_missing_order_1', 'https://api.example.com', async () =>
    new Response(JSON.stringify({ success: false, error: 'Order not found' }), { status: 404 })
  );
  assert.equal(notFound.state, 'not_found');

  const refunded = await verifyOrderStatusOnServer('CF_refunded_order_1', 'https://api.example.com', async () =>
    new Response(JSON.stringify({ success: true, orderId: 'CF_refunded_order_1', status: 'refunded', verified: false }), { status: 200 })
  );
  assert.equal(refunded.state, 'refunded');
});

test('Astro return page, redirects, and modal checkout configuration align with production return_url', async () => {
  const [pageSource, redirectsSource, regFormSource, payWsSource, providerSource] = await Promise.all([
    readFile(new URL('../src/pages/registration/status.astro', import.meta.url), 'utf8'),
    readFile(new URL('../public/_redirects', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/RegistrationForm.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/dashboard/sidebar/PaymentWorkspace.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../backend/src/services/providers/cashfree.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(pageSource, /noindex/);
  assert.match(pageSource, /privatePage/);
  assert.match(pageSource, /<RegistrationStatus client:load \/>/);
  assert.match(redirectsSource, /\/registration\/status\s+\/registration\/status\/\s+301/);

  // Existing modal checkout behavior remains intact
  assert.match(regFormSource, /redirectTarget:\s*'_modal'/);
  assert.match(payWsSource, /redirectTarget:\s*'_modal'/);

  // CashfreeProvider points returnUrl to /registration/status
  assert.match(providerSource, /\$\{siteUrl\}\/registration\/status\?order_id=\{order_id\}/);
});

test('a pending Razorpay order waits for confirmation without calling Cashfree verification', async () => {
  const calls = [];
  const result = await verifyOrderStatusOnServer('order_12345678', 'https://api.example.com', async (url) => {
    calls.push(String(url));
    return Response.json({ success: true, status: 'processing', provider: 'razorpay' });
  });
  assert.equal(result.state, 'pending');
  assert.equal(calls.length, 1);
});

test('dashboard registration keeps unpaid squads on payment and confirms only paid registrations', async () => {
  const source = await readFile(new URL('../src/components/DashboardApp.tsx', import.meta.url), 'utf8');
  assert.match(source, /const destination = newTeamData\.status === 'confirmed' \? 'squad' : 'payment';/);
  assert.match(source, /nextUrl\.hash = destination;[\s\S]*?window\.history\.replaceState\(null, '', nextUrl\);[\s\S]*?setActiveTab\(destination\)/);
  assert.match(source, /if \(newTeamData\.status === 'confirmed'\)\s*\{\s*setStatusMsg/);
});

test('the payment status request has a timeout and a retryable error', async () => {
  const result = await verifyOrderStatusOnServer('CF_test_status_timeout', 'https://api.example.com', async (_url, init) => {
    assert.ok(init.signal instanceof AbortSignal);
    throw new DOMException('Timed out', 'TimeoutError');
  });
  assert.equal(result.state, 'error');
  assert.match(result.message, /re-check before making another payment/);
});

test('a failing gateway verification is an error, not an unpaid result', async () => {
  for (const status of [429, 503]) {
    let calls = 0;
    const result = await verifyOrderStatusOnServer('CF_test_retry', 'https://api.example.com', async (_url, init) => {
      assert.ok(init.signal instanceof AbortSignal);
      calls += 1;
      return calls === 1
        ? Response.json({ success: true, orderId: 'CF_test_retry', status: 'processing', provider: 'cashfree' })
        : Response.json({ success: false, error: 'Gateway unavailable' }, { status });
    });
    assert.equal(calls, 2);
    assert.equal(result.state, 'error');
    assert.match(result.message, /re-check before making another payment/);
  }
});

test('registration status does not try a provider when the status response is incomplete', async () => {
  for (const response of [
    { success: false, error: 'Status lookup unavailable' },
    { success: true, status: 'processing' },
  ]) {
    let calls = 0;
    const result = await verifyOrderStatusOnServer('CF_test_contract', 'https://api.example.com', async () => {
      ++calls;
      return Response.json(response);
    });
    assert.equal(result.state, 'error');
    assert.equal(calls, 1);
  }
});

test('a refunded order does not assume the current squad registration was cancelled', async () => {
  const result = await verifyOrderStatusOnServer('CF_refund_contract', 'https://api.example.com', async () =>
    Response.json({ success: true, status: 'refunded', provider: 'cashfree' })
  );
  assert.equal(result.state, 'refunded');
  assert.match(result.message, /see your current squad registration status/);
});
