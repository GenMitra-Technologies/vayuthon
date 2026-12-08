import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const credential = (name) => ({
  success: true,
  credential: { valid: true, recipient_name: name, issued_at: '2026-12-20T00:00:00Z', role: 'participant' },
});

test.beforeEach(async ({ page }) => {
  await page.route('**/api/config', route => route.fulfill({ json: { success: true, config: {} } }));
});

async function lookup(page, id) {
  await page.getByLabel('Enter Credential Certificate ID to Verify').fill(id);
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
}

test('a late credential response cannot replace a newer lookup', async ({ page }) => {
  let release, finished, started;
  const wait = new Promise(resolve => { release = resolve; });
  const sent = new Promise(resolve => { finished = resolve; });
  const requested = new Promise(resolve => { started = resolve; });
  await page.route('**/api/content/verify/first-credential', async route => {
    started();
    await wait;
    try { await route.fulfill({ json: credential('First Example') }); }
    finally { finished(); }
  });
  await page.route('**/api/content/verify/second-credential', route => route.fulfill({ json: credential('Second Example') }));
  await page.goto(`${origin}/verify/`);
  await lookup(page, 'first-credential');
  await requested;
  await lookup(page, 'second-credential');
  await expect(page.locator('#cert-id')).toHaveText('second-credential');
  release();
  await sent;
  await expect(page.locator('#certificate-artwork')).toHaveAttribute('src', /^blob:/);
  // Let the earlier response reach both the lookup and artwork handlers.
  await page.waitForFunction(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return true;
  });
  await expect(page.locator('#cert-id')).toHaveText('second-credential');
  const svg = await page.locator('#certificate-artwork').evaluate(img => fetch(img.src).then(r => r.text()));
  expect(svg).toContain('Second Example');
  expect(svg).not.toContain('First Example');
});

test('an incomplete verification response is retryable, not a missing credential', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/content/verify/retry-credential', route => route.fulfill({
    json: ++attempts === 1 ? { success: true } : credential('Retry Example'),
  }));
  await page.goto(`${origin}/verify/?id=retry-credential`);
  await expect(page.getByRole('heading', { name: 'Verification Unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry verification' }).click();
  await expect(page.locator('#cert-id')).toHaveText('retry-credential');
  expect(attempts).toBe(2);
});

test('a confirmed missing credential is not shown as an outage', async ({ page }) => {
  await page.route('**/api/content/verify/missing-credential', route => route.fulfill({
    status: 404, json: { success: false, error: 'Credential not found or invalid.' },
  }));
  await page.goto(`${origin}/verify/?id=missing-credential`);
  await expect(page.getByRole('heading', { name: 'Credential Not Found' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry verification' })).toBeHidden();
});

test('a certificate design outage does not invalidate a verified credential or offer fallback artwork', async ({ page }) => {
  let lookups = 0;
  let designAvailable = false;
  await page.route('**/api/config', route => designAvailable
    ? route.fulfill({ json: { success: true, config: { certificateTemplate: {
      title: 'Official Event Design', primary: '#123456', accent: '#654321', paper: '#ffffff',
      elements: [
        { key: 'title', text: 'Official Event Design', x: 600, y: 300, size: 32, align: 'middle' },
        { key: 'name', text: '{{name}}', x: 600, y: 460, size: 32, align: 'middle' },
      ],
    } } } })
    : route.fulfill({ status: 503, json: { success: false } }));
  await page.route('**/api/content/verify/design-credential', route => {
    lookups++;
    return route.fulfill({ json: credential('Design Example') });
  });
  await page.goto(`${origin}/verify/?id=design-credential`);
  await expect(page.getByText('VERIFIED IN OFFICIAL LEDGER')).toBeVisible();
  const download = page.getByRole('button', { name: 'Download certificate SVG' });
  await expect(download).toBeDisabled();
  await expect(page.locator('#certificate-artwork')).not.toHaveAttribute('src', /^blob:/);
  designAvailable = true;
  await page.getByRole('button', { name: 'Retry certificate design' }).click();
  await expect(download).toBeEnabled();
  const svg = await page.locator('#certificate-artwork').evaluate(img => fetch(img.src).then(r => r.text()));
  expect(svg).toContain('Design Example');
  expect(svg).toContain('Official Event Design');
  expect(lookups).toBe(1);
});
