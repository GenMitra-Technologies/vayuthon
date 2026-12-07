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


test('volunteer dashboard does not show a failed builder count as zero', async ({ page }) => {
  let ready = false;
  let rosterReads = 0;
  await dashboard(page, 'volunteer', 'volunteer', (route, path) => {
    if (path !== '/api/volunteer/roster') return;
    if (!new URL(route.request().url()).searchParams.has('summary')) rosterReads++;
    return ready ? ok(route, { totalParticipants: 14, checkedInCount: 5, pendingCount: 9, participants: [] }) : unavailable(route);
  });
  await expect(page.getByText('Couldn’t load the builder count.')).toBeVisible();
  await expect(page.getByText('REGISTERED BUILDERS', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open QR scanner' })).toBeEnabled();
  ready = true;
  await page.getByRole('button', { name: 'Retry builder count' }).click();
  await expect(page.getByText('REGISTERED BUILDERS', { exact: true })).toBeVisible();
  await expect(page.getByText('14', { exact: true })).toBeVisible();
  expect(rosterReads).toBe(0);
});

test('arrival roster distinguishes missing data from a truly empty roster', async ({ page }) => {
  let ready = false;
  await dashboard(page, 'volunteer', 'volunteerRoster', (route, path) => {
    if (path !== '/api/volunteer/roster') return;
    if (new URL(route.request().url()).searchParams.has('summary')) return ok(route, { totalParticipants: 0, checkedInCount: 0, pendingCount: 0 });
    return ok(route, ready ? { participants: [] } : {});
  });
  await expect(page.getByText('Couldn’t load the arrival roster.')).toBeVisible();
  await expect(page.getByText('No builders match this filter.')).toHaveCount(0);
  ready = true;
  await page.getByRole('button', { name: 'Retry arrival roster' }).click();
  await expect(page.getByText('No builders match this filter.')).toBeVisible();
});

test('mentor summary and assigned roster independently recover from an unavailable read', async ({ page }) => {
  let summaryReady = false;
  let rosterReady = false;
  const teams = [{ id: 'test-team', teamName: 'Recovered Mentor Team', problemStatement: 'Fixture project', medium: 'software',
    status: 'confirmed', captainName: 'Fixture Captain', captainEmail: 'captain@example.test', participantCount: 0, participants: [] }];
  await dashboard(page, 'mentor', 'mentor', (route, path) => {
    if (path === '/api/mentor/notes') return ok(route, { notes: [] });
    if (path !== '/api/mentor/teams') return;
    if (new URL(route.request().url()).searchParams.has('summary')) {
      return summaryReady ? ok(route, { totalTeams: 1, teams: [] }) : unavailable(route);
    }
    return rosterReady ? ok(route, { totalTeams: 1, teams }) : unavailable(route);
  });
  await expect(page.getByText('Couldn’t load the assigned squad count.')).toBeVisible();
  await expect(page.getByText('ASSIGNED SQUADS', { exact: true })).toHaveCount(0);
  summaryReady = true;
  await page.getByRole('button', { name: 'Retry squad count' }).click();
  await expect(page.getByText('ASSIGNED SQUADS', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View assigned squads' }).click();
  await expect(page.getByText('Couldn’t load your assigned squads.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open help requests' })).toBeVisible();
  rosterReady = true;
  await page.getByRole('button', { name: 'Retry assigned squads' }).click();
  await expect(page.getByText('Recovered Mentor Team', { exact: true })).toBeVisible();
});
