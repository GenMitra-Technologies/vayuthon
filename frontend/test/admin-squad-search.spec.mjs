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

test('roster phone search matches one contact and not digits inside text queries', async ({ page }) => {
  const teams = [
    { id: 'circuit', publicId: 'VAYU-120', teamName: 'Circuit Builders', status: 'confirmed', captain: { name: 'Casey', phone: '+91 98765-43210' }, participants: [{ name: 'Jordan', phone: '77777 55555' }] },
    { id: 'lab', publicId: 'VAYU-420', teamName: 'Robotics Lab', status: 'confirmed', captain: { name: 'Sam', phone: '98765-00000' }, participants: [{ name: 'Taylor', phone: '43210-00000' }] },
  ];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/squads`);
  const search = page.getByRole('textbox', { name: 'Search squads' });
  const circuit = page.getByRole('row', { name: /Circuit Builders/ });
  const robotics = page.getByRole('row', { name: /Robotics Lab/ });
  await expect(robotics).toBeVisible();
  for (const query of ['(+91) 98765 43210', '7777755555', 'VAYU-120']) {
    await search.fill(query);
    await expect(circuit).toBeVisible();
    await expect(robotics).toHaveCount(0);
  }
  for (const query of ['0000043210', 'missing-43210']) {
    await search.fill(query);
    await expect(page.getByText('No squad registrations match the specified criteria.')).toBeVisible();
  }
});

test('Squads shows whole-roster registration counts by plan, not just the current page or search', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const teams = [
    ...Array.from({ length: 21 }, (_, i) => ({
      id: `regular-${i}`, teamName: `Regular Squad ${i}`, plan: 'team_pass',
      status: i === 0 ? 'checked_in' : 'pending_payment',
    })),
    { id: 'meals', teamName: 'Meals Squad', plan: 'team_pass_meals', status: 'confirmed', payment: { plan: 'team_pass' } },
    { id: 'payment-plan', teamName: 'Payment Plan Squad', payment: { plan: 'team_pass_meals', status: 'success' }, status: 'pending_payment' },
    { id: 'legacy', teamName: 'Legacy Squad', originalPrice: 1199, status: 'pending_payment' },
    { id: 'unknown', teamName: 'Unknown Plan Squad', originalPrice: 1498, status: 'pending_payment' },
  ];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin/squads`);
  const summary = page.getByRole('region', { name: 'Registrations by plan' });
  await expect(summary).toBeVisible();
  const count = (plan) => summary.locator('dl > div').filter({ has: page.getByText(plan, { exact: true }) });
  await expect(count('Team Pass')).toHaveText(/21 squads · 1 confirmed/);
  await expect(count('Team Pass + Meals')).toHaveText(/3 squads · 2 confirmed/);
  await expect(count('Other / not recorded')).toHaveText(/1 squad · 0 confirmed/);
  const { x, width } = await summary.boundingBox();
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(320);
  await expect(page.getByRole('row', { name: /Legacy Squad/ })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Search squads' }).fill('Legacy Squad');
  await expect(page.getByRole('row', { name: /Legacy Squad/ }).getByText('Team Pass + Meals')).toBeVisible();
  await expect(count('Team Pass')).toHaveText(/21 squads · 1 confirmed/);
  await page.goto(`${origin}/dashboard/#admin/seating`);
  await expect(page.getByRole('textbox', { name: 'Search squads' })).toBeVisible();
  await expect(summary).toHaveCount(0);
});


test('squad details keep long roster text inside narrow phone cards', async ({ page }) => {
  const name = 'Builder' + 'X'.repeat(42);
  const email = 'a-long-student-address-for-the-roster@example.test';
  const team = { id: 'long-roster', publicId: 'VAYU-220', teamName: 'Long Roster Squad',
    status: 'confirmed', plan: 'team_pass', problemStatement: 'Fixture project description',
    participants: [{ name, email, phone: '9876500000', isCaptain: true }] };
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: { success: true, teams: [team] } });
    return route.fulfill({ json: { success: true } });
  });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(origin + '/dashboard/#admin/squads');
  await page.getByRole('button', { name: 'View details for Long Roster Squad' }).click();
  const details = page.locator('.admin-squad-table-card.is-detail-view');
  await expect(details.getByText(name, { exact: true })).toBeVisible();

  for (const width of [320, 280]) {
    await page.setViewportSize({ width, height: 568 });
    await expect.poll(() => details.evaluate(card => card.scrollWidth - card.clientWidth)).toBeLessThanOrEqual(1);
    const card = await details.boundingBox();
    for (const text of [details.getByText(name, { exact: true }), details.getByText(email, { exact: false })]) {
      const box = await text.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
    }
  }
  await details.getByRole('button', { name: 'Assign', exact: true }).scrollIntoViewIfNeeded();
  await expect(details.getByRole('button', { name: 'Assign', exact: true })).toBeInViewport();
});

test('Squads switches from Confirmed to arrival status at midnight IST on the configured start date', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-21T18:28:50Z') });
  const teams = [
    { id: 'not-arrived', teamName: 'Not Arrived Squad', status: 'confirmed', participantCount: 2, checkedInCount: 0 },
    { id: 'one-arrived', teamName: 'Partial Arrival Squad', status: 'confirmed', participantCount: 2, checkedInCount: 1 },
    { id: 'all-arrived', teamName: 'All Arrived Squad', status: 'confirmed', participantCount: 2, checkedInCount: 2 },
    { id: 'unpaid', teamName: 'Unpaid Squad', status: 'pending_payment', participantCount: 1, checkedInCount: 0 },
    { id: 'cancelled', teamName: 'Cancelled Squad', status: 'cancelled', payment: { status: 'captured' }, checkedInCount: 0 },
  ];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({
      json: { success: true, teams, eventStartDay: '2026-12-22' },
    });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(origin + '/dashboard/#admin/squads');
  const status = (name) => page.getByRole('row', { name: new RegExp(name) }).locator('td').nth(5);
  await expect(status('Not Arrived Squad')).toHaveText('Confirmed');
  await expect(status('Partial Arrival Squad')).toHaveText('Confirmed');
  await page.clock.fastForward(71_000);
  await expect(status('Not Arrived Squad')).toHaveText('Pending arrival');
  await expect(status('Partial Arrival Squad')).toHaveText('Partially checked in');
  await expect(status('All Arrived Squad')).toHaveText('Checked in');
  await expect(status('Unpaid Squad')).toHaveText('pending_payment');
  await expect(status('Cancelled Squad')).toHaveText('cancelled');
});
