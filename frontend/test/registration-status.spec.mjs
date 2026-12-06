import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('payment return title tracks a fresh result after rechecking', async ({ page }) => {
  let statusReads = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/payments/status/order_test_retry') {
      return route.fulfill({ json: {
        success: true,
        orderId: 'order_test_retry',
        provider: 'razorpay',
        status: ++statusReads === 1 ? 'processing' : 'failed',
      } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: false }, status: 404 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/registration/status/?order_id=order_test_retry`);
  await expect(page).toHaveTitle('Payment Pending Verification — VAYUTHON 2026');
  await page.getByRole('button', { name: 'Re-check Payment Status' }).click();
  await expect(page.getByText('PAYMENT NOT COMPLETED', { exact: true })).toBeVisible();
  await expect(page).toHaveTitle('Registration Payment Status — VAYUTHON 2026');
  expect(statusReads).toBe(2);
});
