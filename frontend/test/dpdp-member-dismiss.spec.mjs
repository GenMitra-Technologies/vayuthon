import { test, expect } from '@playwright/test';

const base = 'http://127.0.0.1:4321';
const originalLink = `${base}/confirm/visual-member-token/`;
const message = 'No problem. You can still take part. Open your link again any time to confirm.';

test.use({ launchOptions: { channel: 'chrome' } });

for (const action of ['Not now', 'Escape']) {
  test(`${action} dismisses member consent without a write and leaves the original link usable`, async ({ page }) => {
    const viewport = action === 'Escape' ? { width: 360, height: 600 } : { width: 1280, height: 800 };
    await page.setViewportSize(viewport);
    const consentRequests = [];
    const mutations = [];
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.url() === originalLink && request.isNavigationRequest()) {
        return route.fulfill({ response: await route.fetch({ url: `${base}/confirm/member/` }) });
      }
      if (url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) mutations.push(request.url());
        if (url.pathname.startsWith('/api/consent/confirm/')) {
          consentRequests.push({ method: request.method(), path: url.pathname });
          return route.fulfill({ json: { firstName: 'Demo', college: 'Demo College', confirmationStatus: 'pending' } });
        }
        return route.fulfill({ json: { success: true, config: {}, items: [] } });
      }
      if (!['127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) return route.abort();
      return route.continue();
    });

    await page.goto(originalLink);
    const modal = page.getByRole('dialog');
    const notNow = modal.getByRole('button', { name: 'Not now', exact: true });
    await expect(notNow).toBeVisible();
    const box = await modal.boundingBox();
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2);
    await expect(notNow).toHaveClass(/btn-builder-white/);
    await expect(notNow).toBeEnabled();
    await expect(modal.getByRole('button', { name: 'I agree & continue' })).toBeDisabled();
    // Even a local optional-sharing selection must never be submitted on dismissal.
    await modal.getByRole('checkbox').check();
    if (action === 'Escape') await page.keyboard.press('Escape');
    else await notNow.click();
    await expect(modal).toHaveCount(0);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(mutations).toEqual([]);
    expect(consentRequests).toEqual([{ method: 'GET', path: '/api/consent/confirm/visual-member-token' }]);

    // Reopen the original URL, rather than the sanitized address, to reuse the same token.
    await page.goto(originalLink);
    await expect(modal).toBeVisible();
    await expect(modal.getByRole('checkbox')).not.toBeChecked();
    expect(mutations).toEqual([]);
    expect(consentRequests).toEqual([
      { method: 'GET', path: '/api/consent/confirm/visual-member-token' },
      { method: 'GET', path: '/api/consent/confirm/visual-member-token' },
    ]);
  });
}
