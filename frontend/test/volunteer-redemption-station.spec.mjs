import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

async function mockDashboard(page, respond, sessionUser = user) {
  await page.addInitScript((user) => {
    if (sessionStorage.getItem('test-session-seeded')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    sessionStorage.setItem('test-session-seeded', 'true');
  }, sessionUser);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return respond(route, url);
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('the volunteer meal desk never guesses a station when more than one meal is active', async ({ page }) => {
  const volunteer = { id: 'volunteer', email: 'volunteer@example.test', fullName: 'Test Volunteer', role: 'volunteer', profileComplete: true };
  let unavailable = true;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: volunteer } });
    if (url.pathname === '/api/content/redemptions/items') {
      if (unavailable) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, items: [
        { key: 'meal_midnight_snack', label: 'Midnight Snack', category: 'snack' },
        { key: 'day_lunch', label: 'Lunch Counter', category: 'meal' },
        { key: 'day_dinner', label: 'Dinner Counter', category: 'meal' },
      ] } });
    }
    return route.fulfill({ json: { success: true } });
  }, volunteer);
  await page.goto(`${origin}/dashboard/#volunteerRedeem`);
  const open = page.getByRole('button', { name: /Open QR scanner/ });
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load the redemption stations' })).toBeVisible();
  await expect(open).toBeDisabled();

  unavailable = false;
  await page.getByRole('button', { name: 'Retry loading stations' }).click();
  const dinner = page.getByRole('button', { name: /Dinner Counter/ });
  await expect(dinner).toBeVisible();
  await expect(page.getByRole('button', { name: /Midnight Snack/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(open).toBeDisabled();
  await dinner.click();
  await expect(page.getByRole('button', { name: /Open QR scanner.*Dinner Counter/ })).toBeEnabled();
});

test('the volunteer desk waits for a perk result before switching stations or scanning again', async ({ page }) => {
  const volunteer = { id: 'volunteer', email: 'volunteer@example.test', fullName: 'Test Volunteer', role: 'volunteer', profileComplete: true };
  const firstRelease = Promise.withResolvers();
  const requestStarted = Promise.withResolvers();
  const claims = [];
  await mockDashboard(page, async (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: volunteer } });
    if (url.pathname === '/api/content/redemptions/items') {
      return route.fulfill({ json: { success: true, items: [
        { key: 'day_lunch', label: 'Lunch Counter', category: 'meal' },
        { key: 'swag_kit', label: 'Swag Counter', category: 'swag' },
      ] } });
    }
    if (url.pathname === '/api/volunteer/redeem') {
      const claim = route.request().postDataJSON();
      claims.push(claim);
      if (claims.length === 1) {
        requestStarted.resolve();
        await firstRelease.promise;
        return route.fulfill({ status: 503, json: { success: false, error: 'Station unavailable' } });
      }
      return route.fulfill({ json: { success: true, participantName: 'Test Builder', squadName: 'Test Squad', itemType: claim.itemType } });
    }
    return route.fulfill({ json: { success: true } });
  }, volunteer);
  await page.route('**/*html5-qrcode*.js*', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `export class Html5Qrcode {
      async start(a, b, success) { queueMicrotask(() => success('11111111-1111-4111-8111-111111111111')); }
      async stop() {}
      clear() {}
    }`,
  }));
  await page.goto(`${origin}/dashboard/#volunteerRedeem`);
  const lunch = page.getByRole('button', { name: /Lunch Counter/, exact: false }).and(page.getByRole('button', { pressed: true }));
  const open = page.getByRole('button', { name: /Open QR scanner/ });
  const swag = page.getByRole('button', { name: /Swag Counter/ });
  await expect(lunch).toBeVisible();
  await open.click();
  await requestStarted.promise;
  try {
    await expect(open).toBeDisabled({ timeout: 3000 });
    await expect(swag).toBeDisabled();
    await expect(page.getByText('Checking redemption…')).toBeVisible();
    expect(claims.map((claim) => claim.itemType)).toEqual(['day_lunch']);
  } finally {
    firstRelease.resolve();
  }
  await expect(page.getByRole('alert').filter({ hasText: 'Station unavailable' })).toBeVisible();
  await expect(swag).toBeEnabled();
  await swag.click();
  await open.click();
  await expect(page.getByText(/Redemption Approved: Test Builder/)).toBeVisible();
  expect(claims.map((claim) => claim.itemType)).toEqual(['day_lunch', 'swag_kit']);
});
