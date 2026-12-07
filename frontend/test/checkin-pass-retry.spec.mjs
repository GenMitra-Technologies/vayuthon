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

test('a check-in pass outage offers retry instead of saying the pass is unavailable', async ({ page }) => {
  const participant = { id: 'builder', email: 'builder@example.test', fullName: 'Test Builder', role: 'participant', profileComplete: true };
  let mode = 'outage';
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: participant } });
    if (url.pathname === '/api/squad/overview') return route.fulfill({ json: {
      success: true, team: { id: 'confirmed-test-squad', teamName: 'Confirmed Test Squad', status: 'confirmed', participants: [] },
    } });
    if (url.pathname === '/api/squad/checkin-pass') {
      if (mode === 'outage') return route.fulfill({ status: 503, json: { success: false } });
      if (mode === 'unavailable') return route.fulfill({ status: 403, json: { success: false, code: 'PAYMENT_PENDING' } });
      return route.fulfill({ json: { success: true, pass: { token: 'fake-pass-for-browser-test', name: 'Test Builder', plan: 'team_pass' } } });
    }
    return route.fulfill({ json: { success: true } });
  }, participant);
  const checkin = `${origin}/dashboard/#checkinPass`;
  await page.goto(checkin);
  await expect(page.getByRole('heading', { name: 'Couldn’t load your event pass' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your event pass is not available yet' })).toHaveCount(0);
  mode = 'ready';
  await page.getByRole('button', { name: 'Retry loading pass' }).click();
  await expect(page.getByRole('img', { name: 'Personal event check-in QR code' })).toBeVisible();

  mode = 'unavailable';
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your event pass is not available yet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry loading pass' })).toHaveCount(0);
});

test('the event pass distinguishes an outage from unclaimed perks and honors configured plan eligibility', async ({ page }) => {
  const participant = { id: 'builder', email: 'builder@example.test', fullName: 'Test Builder', role: 'participant', profileComplete: true };
  const items = [
    { key: 'kit', label: 'Welcome kit', category: 'swag', eligiblePlans: ['team_pass'], maxCount: 1 },
    { key: 'addon', label: 'Meal-plan badge', category: 'swag', eligiblePlans: ['team_pass_meals'] },
    { key: 'shared', label: 'Shared light meal', category: 'meal', eligiblePlans: ['all'], maxCount: 2 },
    { key: 'lunch', label: 'Legacy meal-only lunch', category: 'meal' },
    { key: 'inactive', label: 'Inactive perk', category: 'swag', eligiblePlans: ['all'], isActive: false },
  ];
  let historyAvailable = false;
  let catalogAvailable = true;
  await mockDashboard(page, (route, url) => {
    const reply = fields => route.fulfill({ json: { success: true, ...fields } });
    const unavailable = () => route.fulfill({ status: 503, json: { success: false } });
    if (url.pathname === '/api/auth/me') return reply({ user: participant });
    if (url.pathname === '/api/squad/overview') return reply({
      team: { id: 'confirmed-test-squad', teamName: 'Confirmed Test Squad', status: 'confirmed', participants: [] },
    });
    if (url.pathname === '/api/squad/checkin-pass') return reply({
      pass: { token: 'fake-perk-pass', name: 'Test Builder', plan: 'team_pass' },
    });
    if (url.pathname === '/api/content/redemptions/items') return catalogAvailable ? reply({ items }) : unavailable();
    if (url.pathname === '/api/squad/redemptions') return historyAvailable
      ? reply({ redemptions: [{ item_type: 'kit' }, { item_type: 'shared' }] })
      : unavailable();
    return reply({});
  }, participant);

  await page.goto(origin + '/dashboard/#checkinPass');
  const qr = page.getByRole('img', { name: 'Personal event check-in QR code' });
  const retry = page.getByRole('button', { name: 'Retry perk status' });
  await expect(qr).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Couldn’t load your meal and swag status.');
  await expect(page.getByText('0/1 Claimed', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Welcome kit', { exact: true })).toHaveCount(0);
  historyAvailable = true;
  await retry.click();
  await expect(page.getByText(/Welcome kit.*\(Claimed\)/)).toBeVisible();
  await expect(page.getByText(/Shared light meal.*\(1\/2 Claimed\)/)).toBeVisible();
  for (const label of ['Meal-plan badge', 'Legacy meal-only lunch', 'Inactive perk']) {
    await expect(page.getByText(label, { exact: true })).toHaveCount(0);
  }

  catalogAvailable = false;
  await page.reload();
  await expect(qr).toBeVisible();
  await expect(retry).toBeVisible();
  await expect(page.getByText('Welcome kit', { exact: true })).toHaveCount(0);
});
