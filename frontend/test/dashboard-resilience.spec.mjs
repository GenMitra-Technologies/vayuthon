import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

async function mockDashboard(page, respond) {
  await page.addInitScript((user) => {
    if (sessionStorage.getItem('test-session-seeded')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    sessionStorage.setItem('test-session-seeded', 'true');
  }, user);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return respond(route, url);
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('temporary auth failure preserves the session and pending conduct work', async ({ page }) => {
  let attempts = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me' && ++attempts === 1) return route.fulfill({ status: 503, json: {} });
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#profile`);
  await expect(page.getByRole('heading', { name: 'Couldn’t connect to your workspace' })).toBeVisible();
  expect(await page.evaluate(() => ({
    token: localStorage.getItem('vayuthon_token'),
    pending: sessionStorage.getItem('vayuthon_conduct_pending:test'),
  }))).toEqual({ token: 'test-session', pending: 'pending' });
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(page.getByRole('heading', { name: 'Couldn’t connect to your workspace' })).toHaveCount(0);
});

test('admin overview retries a failed summary and keeps full lists off the initial load', async ({ page }) => {
  const requests = [];
  let attempts = 0;
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.startsWith('/api/admin/')) requests.push(url.pathname + url.search);
    if (url.pathname === '/api/admin/registrations') {
      if (++attempts === 1) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: {
        success: true,
        teams: [{ id: 'squad', teamName: 'Circuit Builders', medium: 'hardware', status: 'confirmed', participantCount: 3 }],
        summary: { totalSquads: 98, totalBuilders: 302, hardwareHybridCount: 53, softwareCount: 45, confirmedCount: 91 },
      } });
    }
    if (url.pathname === '/api/admin/users') return route.fulfill({ json: { success: true, users: [], totalUsers: 400 } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/dashboard/#admin`);
  await expect(page.getByRole('alert')).toContainText('Couldn’t load admin records.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Circuit Builders', { exact: true })).toBeVisible();
  await expect(page.getByText('View All (98)', { exact: false })).toBeVisible();
  expect(requests.every((request) => request.endsWith('?view=overview'))).toBe(true);
});
