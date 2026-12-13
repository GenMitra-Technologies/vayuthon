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




test('team roster recovery never enables edits from an incomplete read and preserves an open draft', async ({ page }) => {
  await page.clock.install();
  const team = { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed', teamEditsEnabled: true,
    captain: { isMe: true, email: 'staff@example.test' } };
  const member = { id: 'fixture-member', name: 'Fixture Teammate', email: 'member@example.test', confirmationStatus: 'confirmed' };
  let state = 'malformed';
  const writes = [];
  let rosterReads = 0;
  await dashboard(page, 'captain', 'team', (route, path) => {
    if (path === '/api/squad/overview') return ok(route, { team });
    if (path === '/api/squad/team') {
      rosterReads++;
      if (state === 'outage') return unavailable(route);
      return ok(route, { team: state === 'malformed' ? team : { ...team, participants: [member] } });
    }
    if (path === '/api/team-join') {
      const input = route.request().postDataJSON();
      if (!['changes', 'overview', 'notifications'].includes(input.action)) writes.push(input);
      return ok(route, { requests: [], notifications: [] });
    }
  });
  await expect(page.getByText(/Couldn’t load the team roster/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Teammate' })).toHaveCount(0);
  await expect(page.getByText('0 of 5 members')).toHaveCount(0);
  state = 'ready';
  await page.getByRole('button', { name: 'Retry team roster' }).click();
  await expect(page.getByText('Fixture Teammate', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit team name' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit team name' });
  await dialog.getByLabel('Team name').fill('My unsaved squad name');
  state = 'outage';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.clock.runFor(100);
  expect(rosterReads).toBe(2);
  await expect(dialog.getByLabel('Team name')).toHaveValue('My unsaved squad name');
  await page.clock.fastForward(31_000);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText(/Showing your last loaded roster/)).toBeVisible();
  await expect(page.getByText('Fixture Teammate', { exact: true })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add Teammate' })).toHaveCount(0);
  state = 'ready';
  await page.getByRole('button', { name: 'Retry team roster' }).click();
  await expect(dialog.getByLabel('Team name')).toHaveValue('My unsaved squad name');
  expect(writes).toEqual([]);
});

test('Squad Dashboard teammate badges show Confirmed until the configured start day in IST', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-21T18:28:50Z') });
  const team = { id: 'fixture-team', teamName: 'Arrival Fixture Squad', status: 'confirmed', teamEditsEnabled: false,
    captain: { isMe: true, email: 'staff@example.test' } };
  const participants = [
    { id: 'captain-fixture', name: 'Captain Fixture', email: 'staff@example.test', confirmationStatus: 'confirmed', isCaptain: true },
    { id: 'pending-fixture', name: 'Consent Fixture', email: 'consent@example.test', confirmationStatus: 'pending' },
    { id: 'scanned-fixture', name: 'Scanned Fixture', email: 'scanned@example.test', confirmationStatus: 'confirmed', checkedInAt: '2026-12-21T18:00:00Z' },
  ];
  let configReads = 0;
  await dashboard(page, 'captain', 'team', (route, path) => {
    if (path === '/api/config') {
      configReads++;
      return ok(route, { config: { status: 'REGISTRATION_OPEN', startAt: '2026-12-22T03:30:00Z' } });
    }
    if (path === '/api/squad/overview') return ok(route, { team });
    if (path === '/api/squad/team') return ok(route, { team: { ...team, participants } });
    if (path === '/api/team-join') return ok(route, { requests: [], notifications: [] });
  });
  await expect(page.getByRole('heading', { name: 'Your teammates' })).toBeVisible();
  const teammate = name => page.locator('.team-details-member').filter({ hasText: name });
  await expect(teammate('Captain Fixture').getByText('Confirmed', { exact: true })).toBeVisible();
  await expect(teammate('Consent Fixture').getByText('Consent pending', { exact: true })).toBeVisible();
  await expect(teammate('Scanned Fixture').getByText('✓ Checked In', { exact: true })).toBeVisible();
  const loadedConfigReads = configReads;
  expect(loadedConfigReads).toBeGreaterThan(0);
  await page.clock.fastForward(71_000);
  await expect(teammate('Captain Fixture').getByText('Pending Arrival', { exact: true })).toBeVisible();
  await expect(teammate('Consent Fixture').getByText('Consent pending', { exact: true })).toBeVisible();
  await expect(teammate('Scanned Fixture').getByText('✓ Checked In', { exact: true })).toBeVisible();
  expect(configReads).toBe(loadedConfigReads);
});
