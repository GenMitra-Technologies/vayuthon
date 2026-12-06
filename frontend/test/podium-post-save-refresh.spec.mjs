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

test('a saved publishing decision cannot be repeated when the follow-up refresh fails', async ({ page }) => {
  let published = false;
  let refreshUnavailable = false;
  const writes = [];
  const standings = { leaderboard: [], readinessForPodiumLock: { blockers: [] } };
  await mockDashboard(page, (route, url) => {
    const reply = value => route.fulfill({ json: { success: true, ...value } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/jury-workflow/action') {
      writes.push(route.request().postDataJSON());
      published = true;
      refreshUnavailable = true;
      return reply({});
    }
    if (url.pathname === '/api/admin/jury-workflow') {
      if (refreshUnavailable) return route.fulfill({ status: 503, json: { success: false, error: 'Synthetic refresh outage' } });
      return reply({
        rounds: [{ kind: 'floor', status: 'closed' }, { kind: 'final', status: 'closed' }],
        judges: [], prizes: [], finalistIds: [], events: [],
        floor: standings, final: standings, legacy: standings,
        podiumLock: { is_published: published, prize_mappings: [] },
      });
    }
    if (url.pathname === '/api/admin/deliberation/current') return reply({ session: null });
    return reply({});
  });
  await page.goto(`${origin}/dashboard/#admin/deliberation?tab=winners`);
  await page.getByLabel(/Decision reason/).fill('Scores and results reviewed.');
  const publish = page.getByRole('button', { name: 'Publish official results' });
  await publish.click();
  await expect(page.getByRole('alert').filter({ hasText: 'The decision was saved, but the workflow could not refresh' })).toBeVisible();
  await expect(publish).toBeDisabled();
  expect(writes).toHaveLength(1);
  refreshUnavailable = false;
  await page.getByRole('button', { name: 'Refresh workflow' }).click();
  await expect(page.getByRole('link', { name: 'Open Certificates' })).toBeVisible();
  await expect(publish).toHaveCount(0);
  expect(writes).toHaveLength(1);
});
