import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('closed registration replaces the homepage button and requires and saves a mobile number with consent', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 680 });
  const submitted = [];
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/api/config') return route.fulfill({ json: {
      success: true, config: { status: 'REGISTRATION_OPEN', registrationCloseAt: '2000-12-15T18:29:00Z' },
    } });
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
  const currentRegistrationButton = page.locator('[data-cfg="reg-cta"]');
  await expect(currentRegistrationButton).toHaveText(/Register interest for the next edition/);
  await expect(currentRegistrationButton).toHaveAttribute('href', '/next-edition/');
  await currentRegistrationButton.click();
  await expect(page.getByRole('heading', { name: 'Interested in the next VAYUTHON?' })).toBeVisible();
  await expect(page.getByText(/doesn’t reserve a spot or join the current edition’s waitlist/)).toBeVisible();
  const email = page.getByLabel('Your email address');
  const mobile = page.getByLabel('Your mobile number');
  const submit = page.getByRole('button', { name: 'Register interest' });
  await email.fill('builder@example.test');
  await submit.click();
  expect(submitted).toEqual([]);
  await page.getByRole('checkbox', { name: /I agree that VAYUTHON/ }).check();
  await submit.click();
  expect(submitted).toEqual([]);
  await expect(mobile).toBeFocused();
  await mobile.fill('not-a-number');
  await submit.click();
  await expect(mobile).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(/Enter a valid phone number with 7/)).toBeVisible();
  expect(submitted).toEqual([]);
  await mobile.fill('1234567890');
  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a valid mobile number' })).toBeVisible();
  expect(submitted).toEqual([]);
  await mobile.fill('98765 43210');
  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: 'We couldn’t save' })).toBeVisible();
  await expect(email).toHaveValue('builder@example.test');
  await expect(mobile).toHaveValue('98765 43210');
  await submit.click();
  await expect(page.getByRole('status').filter({ hasText: 'Your interest is recorded' })).toBeVisible();
  expect(submitted).toEqual(Array(2).fill({ email: 'builder@example.test', mobileNumber: '+919876543210', consentToContact: true }));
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
        entries: [{ email: current === '1' ? 'interest@example.test' : 'second@example.test', mobileNumber: current === '1' ? '+919876543210' : null, joinedAt: '2026-12-14T17:00:00Z', afterEdition: '2026' }],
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
  await expect(page.getByText('Mobile: +919876543210', { exact: true })).toBeVisible();
  await expect(page.getByText('Edition after 2026', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('second@example.test', { exact: true })).toBeVisible();
  await expect(page.getByText('Mobile: Not provided', { exact: true })).toBeVisible();
  expect(listReads).toEqual(['1', '2']);
  await toggle.click();
  await expect(page.getByRole('button', { name: /Waitlist.*1/ })).toBeVisible();
  await expect(page.getByText('second@example.test', { exact: true })).toHaveCount(0);
});

for (const full of [false, true]) {
  test(`2026 ${full ? 'waitlist' : 'registration'} stays in place until the signup window closes`, async ({ page }) => {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/config') return route.fulfill({ json: {
        success: true, config: {
          status: 'REGISTRATION_OPEN', registrationCloseAt: '2099-12-15T18:29:00Z',
          registrationCapacity: { full, limit: 120, confirmed: full ? 120 : 60, remaining: full ? 0 : 60 },
        },
      } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(origin);
    const cta = page.locator('[data-cfg="reg-cta"]');
    await expect(cta).toHaveText(full ? /Join the waitlist/ : /Register Squad/);
    await expect(cta).toHaveAttribute('href', '/dashboard?action=register');
    await expect(page.locator('a[href="/next-edition/"]')).toHaveCount(0);
    await page.goto(origin + '/next-edition/');
    await expect(page.getByText(/signup becomes available after registration/)).toBeVisible();
    await expect(page.getByLabel('Your email address')).toBeHidden();
  });
}
