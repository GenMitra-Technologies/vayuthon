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
