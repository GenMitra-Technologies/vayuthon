import { expect, test } from '@playwright/test';

const origin = process.env.VALIDATION_TEST_URL ?? 'http://127.0.0.1:4321';
const link = `${origin}/confirm/layout-test-member/`;

for (const [width, height] of [[320, 360], [568, 240], [667, 300], [390, 844]]) {
  test(`member privacy notice can be read and dismissed at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const writes = [];
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.url() === link && request.isNavigationRequest()) {
        return route.fulfill({ response: await route.fetch({ url: `${origin}/confirm/member/` }) });
      }
      if (url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.method());
        if (url.pathname === '/api/consent/confirm/layout-test-member') {
          return route.fulfill({ json: { firstName: 'Synthetic Participant', college: 'Test College', confirmationStatus: 'pending' } });
        }
        return route.fulfill({ json: { success: true, config: {}, items: [] } });
      }
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(link);
    const modal = page.getByRole('dialog');
    const notice = modal.getByRole('region', { name: 'Privacy notice details' });
    const agree = modal.getByRole('button', { name: 'I agree & continue' });
    await expect(agree).toBeDisabled();
    await expect.poll(() => notice.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(55);
    await notice.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(agree).toBeEnabled();
    const dismiss = modal.getByRole('button', { name: 'Not now', exact: true });
    await dismiss.click();
    await expect(modal).toHaveCount(0);
    expect(writes).toEqual([]);
  });
}
