import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const ok = (route, fields = {}) => route.fulfill({ json: { success: true, ...fields } });
const unavailable = route => route.fulfill({ status: 503, json: { success: false, error: 'Temporary failure.' } });
const userId = 'fixture-staff';

async function dashboard(page, role, hash, reply) {
  const user = { id: userId, email: 'staff@example.test', fullName: 'Fixture Staff', role, profileComplete: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route, { user });
    if (url.pathname.startsWith('/api/')) return reply(route, url.pathname) || ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
}



test('a saved team change stays acknowledged if member requests cannot refresh', async ({ page }) => {
  const team = { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed', captainName: 'Fixture Captain',
    captainEmail: 'captain@example.test', participants: [], teamEditsEnabled: true };
  const request = { id: 'fixture-request', kind: 'transfer', status: 'awaiting_member', memberName: 'Fixture Member',
    sourceTeam: 'Fixture Squad', destinationTeam: 'Other Squad', canAccept: true };
  let read = 'malformed';
  const writes = [];
  await dashboard(page, 'participant', 'team', (route, path) => {
    if (path === '/api/squad/overview' || path === '/api/squad/team') return ok(route, { team });
    if (path === '/api/team-join') {
      const input = route.request().postDataJSON();
      if (input.action === 'changes') {
        if (read === 'malformed') return ok(route);
        if (read === 'outage') return unavailable(route);
        return ok(route, { requests: read === 'populated' ? [request] : [] });
      }
      if (input.action === 'reject_change') {
        writes.push(input);
        read = 'outage';
        return ok(route);
      }
      return ok(route, { request: null });
    }
  });
  await page.getByRole('heading', { name: 'Team management' }).click();
  await expect(page.getByText(/Could not load member requests/)).toBeVisible();
  await expect(page.getByText('No pending handovers or transfers.')).toHaveCount(0);
  read = 'populated';
  await page.getByRole('button', { name: 'Refresh changes' }).click();
  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByText('Request declined.')).toBeVisible();
  await expect(page.getByText(/Could not load member requests/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Decline' })).toHaveCount(0);
  read = 'empty';
  await page.getByRole('button', { name: 'Refresh changes' }).click();
  await expect(page.getByText('No pending handovers or transfers.')).toBeVisible();
  await expect(page.getByText('Request declined.')).toBeVisible();
  expect(writes).toEqual([{ action: 'reject_change', requestId: 'fixture-request' }]);
});
