import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('public homepage interest link works on mobile and saves only email and consent', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 });
  const submitted = [];
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/api/next-edition-interest') {
      expect(req.method()).toBe('POST');
      submitted.push(req.postDataJSON());
      return route.fulfill(submitted.length === 1
        ? { status: 503, headers: cors, json: { success: false } }
        : { status: 200, headers: cors, json: { success: true } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin);
  await page.getByRole('link', { name: 'Next-edition interest' }).click();
  await expect(page.getByRole('heading', { name: 'Interested in the next VAYUTHON?' })).toBeVisible();
  await expect(page.getByText(/doesn’t reserve a spot or join the current edition’s waitlist/)).toBeVisible();
  const email = page.getByLabel('Your email address');
  const submit = page.getByRole('button', { name: 'Register interest' });
  await email.fill('builder@example.test');
  await submit.click();
  expect(submitted).toEqual([]);
  await page.getByRole('checkbox', { name: /I agree that VAYUTHON/ }).check();
  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: 'We couldn’t save' })).toBeVisible();
  await expect(email).toHaveValue('builder@example.test');
  await submit.click();
  await expect(page.getByRole('status').filter({ hasText: 'Your interest is recorded' })).toBeVisible();
  expect(submitted).toEqual(Array(2).fill({ email: 'builder@example.test', consentToContact: true }));
});

test('administrator opens a separate paginated list without changing the current waitlist', async ({ page }) => {
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'admin', isSystemToken: true };
  const listReads = [];
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 0, unpaid: 0, waitlisted: 1, pendingSquad: 0 },
      pendingSquads: [], unpaid: [], waitlist: [],
    } });
    if (url.pathname === '/api/admin/next-edition-interest') {
      expect(route.request().headers().authorization).toBe('Bearer test-session');
      const current = url.searchParams.get('page');
      listReads.push(current);
      return route.fulfill({ json: { success: true,
        entries: [{ email: current === '1' ? 'interest@example.test' : 'second@example.test', joinedAt: '2026-12-14T17:00:00Z', afterEdition: '2026' }],
        hasMore: current === '1',
      } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/registrationFollowUp');
  await expect(page.getByRole('button', { name: /Waitlist.*1/ })).toBeVisible();
  expect(listReads).toEqual([]);
  const toggle = page.getByRole('button', { name: 'Next-edition interest' });
  await toggle.click();
  await expect(page.getByText('interest@example.test', { exact: true })).toBeVisible();
  await expect(page.getByText('Edition after 2026', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('second@example.test', { exact: true })).toBeVisible();
  expect(listReads).toEqual(['1', '2']);
  await toggle.click();
  await expect(page.getByRole('button', { name: /Waitlist.*1/ })).toBeVisible();
  await expect(page.getByText('second@example.test', { exact: true })).toHaveCount(0);
});
