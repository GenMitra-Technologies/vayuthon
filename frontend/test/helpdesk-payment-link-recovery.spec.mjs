import { expect, test } from '@playwright/test';

test('helpdesk link restores status after an outage and keeps checkout failure visible', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  let reads = 0;
  let verifies = 0;
  await page.addInitScript(() => {
    window.Razorpay = class {
      on(_event, callback) { this.onFailure = callback; }
      open() { this.onFailure({ error: { description: 'Fixture checkout was declined.' } }); }
      close() {}
    };
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/payments/verify') {
      verifies++;
      return route.fulfill({ json: { success: false } });
    }
    if (url.pathname === '/api/helpdesk/payment-links/test-link') {
      if (++reads === 1) return route.fulfill({ status: 503, json: { success: false, error: 'Temporary outage.' } });
      return route.fulfill({ json: {
        success: true, status: 'pending', teamName: 'Test Squad', amount: 499, currency: 'INR',
        provider: 'razorpay', checkout: { checkoutKeyId: 'test', orderId: 'synthetic-order', amountSubunits: 49900, currency: 'INR' },
      } });
    }
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/pay/?token=test-link`);
  await expect(page.getByRole('heading', { name: 'Payment link unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Check payment status' }).click();
  await expect(page.getByRole('heading', { name: 'Complete your payment' })).toBeVisible();
  await page.getByRole('button', { name: /^Pay / }).click();
  await expect(page.getByRole('alert')).toHaveText('Fixture checkout was declined.');
  expect(reads).toBe(3);
  expect(verifies).toBe(0);
});
