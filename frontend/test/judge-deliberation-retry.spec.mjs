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

test('deliberation distinguishes a status outage from no active voting and preserves the draft on retry', async ({ page }) => {
  const judge = { id: 'judge-test', email: 'judge@example.test', fullName: 'Test Judge', role: 'judge', profileComplete: true };
  const session = { id: 'session', title: 'Mock Deliberation', status: 'active', topSquads: [{ id: 'contender', name: 'Mock Contender' }] };
  let unavailable = true;
  let current = session;
  await mockDashboard(page, (route, url) => {
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user: judge });
    if (url.pathname === '/api/judge/deliberation/current') {
      if (url.searchParams.has('summary')) return reply({ session: current });
      if (unavailable) return route.fulfill({ status: 503, json: { success: false } });
      return reply({ session: current });
    }
    return reply({ teams: [] });
  }, judge);
  await page.goto(`${origin}/dashboard/#deliberation`);
  const outage = page.getByRole('alert').filter({ hasText: 'Couldn’t check deliberation status' });
  const refresh = page.getByRole('button', { name: /Refresh Status/ });
  const vote = page.getByRole('button', { name: 'Vote for Mock Contender' });
  const reason = page.getByPlaceholder(/Most robust live hardware/);
  await expect(outage).toBeVisible();
  await expect(page.getByText('Deliberation Voting Has Not Started')).toHaveCount(0);
  unavailable = false;
  await refresh.click();
  await expect(vote).toBeEnabled();
  await reason.fill('My review note');
  unavailable = true;
  await refresh.click();
  await expect(outage).toBeVisible();
  await expect(vote).toBeDisabled();
  await expect(reason).toHaveValue('My review note');
  unavailable = false;
  await refresh.click();
  await expect(vote).toBeEnabled();
  await expect(reason).toHaveValue('My review note');
  current = null;
  await refresh.click();
  await expect(page.getByText('Deliberation Voting Has Not Started')).toBeVisible();
});
