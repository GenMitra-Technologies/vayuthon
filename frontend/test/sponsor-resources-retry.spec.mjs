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




test('loading sponsor resources does not reset the team code draft', async ({ page }) => {
  let ready = false;
  let reads = 0;
  await dashboard(page, 'participant', 'squad', (route, path) => {
    if (path === '/api/squad/overview') return ok(route, { team: null });
    if (path === '/api/team-join') return ok(route, { request: null, notifications: [] });
    if (path === '/api/content/sponsors') {
      reads++;
      return ready ? ok(route, { sponsors: [{ id: 'fixture-sponsor', name: 'Fixture Innovations', tier: 'community' }] })
        : ok(route, { sponsors: null });
    }
  });
  await expect(page.getByText('Partner resources couldn’t be loaded.')).toBeVisible();
  await page.getByText('I have a team code', { exact: true }).click();
  const entry = page.getByRole('textbox', { name: 'Team code' });
  await entry.fill('A1234567890ABCDE');
  ready = true;
  await page.getByRole('button', { name: 'Retry partner resources' }).click();
  await expect(page.getByRole('heading', { name: 'Innovation partner resources' })).toBeVisible();
  await expect(entry).toHaveValue('A1234567890ABCDE');
  expect(reads).toBe(2);
});

test('regenerating a code stays confirmed when invitation status fails to load', async ({ page }) => {
  const team = { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed', teamEditsEnabled: true,
    participants: [], captain: { isMe: true, email: 'staff@example.test' } };
  const previousCode = 'A1234567890ABCDE';
  const newCode = 'B1234567890ABCDE';
  let code = previousCode;
  let unavailable = false;
  let writes = 0;
  await dashboard(page, 'captain', 'team', (route, path) => {
    if (path === '/api/squad/overview' || path === '/api/squad/team') return ok(route, { team });
    if (path === '/api/team-join') {
      const { action } = route.request().postDataJSON();
      if (action === 'overview') return unavailable
        ? route.fulfill({ status: 503, json: { success: false } }) : ok(route, { code, requests: [] });
      if (action === 'rotate') {
        writes++;
        code = newCode;
        unavailable = true;
        return ok(route, { code, requests: [] });
      }
      return ok(route, { requests: [], notifications: [] });
    }
  });
  await page.getByText('Invite teammates', { exact: true }).click();
  await expect(page.getByText(previousCode, { exact: true })).toBeVisible();
  await page.getByText('Code options', { exact: true }).click();
  await page.getByRole('button', { name: 'Regenerate code' }).click();
  const notice = page.getByText('New code created. Previous code no longer works.');
  await expect(notice).toBeVisible();
  await expect(page.getByText('Could not load invitation status.')).toBeVisible();
  await expect(page.getByText(previousCode, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Generate code', exact: true })).toBeDisabled();
  unavailable = false;
  await page.getByRole('button', { name: 'Retry invitation status' }).click();
  await expect(page.getByText(newCode, { exact: true })).toBeVisible();
  await expect(notice).toBeVisible();
  expect(writes).toBe(1);
});
