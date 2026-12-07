import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'participant', role: 'participant', fullName: 'Fixture Participant',
  email: 'participant@example.test', profileComplete: true };
const team = { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed' };

async function openDashboard(page, hash, subsequentTeam) {
  let reads = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/squad/overview') {
      if (++reads === 1) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, team: subsequentTeam } });
    }
    if (url.pathname === '/api/squad/team' && subsequentTeam) {
      return route.fulfill({ json: { success: true, team: { ...subsequentTeam, teamEditsEnabled: true, participants: [] } } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
  return () => reads;
}

test('a squad overview outage is not shown as an invitation to start another squad', async ({ page }) => {
  const reads = await openDashboard(page, 'team', team);
  const retry = page.getByRole('button', { name: 'Retry squad lookup' });
  await expect(retry).toBeVisible();
  await expect(page.getByText('Start a team', { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/#team$/);
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(page).toHaveURL(/#team$/);
  expect(reads()).toBe(2);
});

test('registration does not proceed until there is a successful squad lookup', async ({ page }) => {
  await openDashboard(page, 'register', null);
  const retry = page.getByRole('button', { name: 'Retry squad lookup' });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('heading', { name: '1. Choose Pass & Name Your Squad' })).toHaveCount(0);
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1. Choose Pass & Name Your Squad' })).toBeVisible();
});

test('an incomplete admin overview stays recoverable instead of crashing the dashboard', async ({ page }) => {
  const admin = { ...user, role: 'super_admin', isSystemToken: true };
  let reads = 0;
  await page.addInitScript(admin => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(admin));
  }, admin);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: admin } });
    if (url.pathname === '/api/admin/registrations') {
      const data = ++reads === 1 ? {} : { teams: [{ id: 'team', teamName: 'Fixture Admin Squad', medium: 'hardware', status: 'confirmed' }],
        summary: { totalSquads: 1, totalBuilders: 2, hardwareHybridCount: 1, softwareCount: 0, confirmedCount: 1 } };
      return route.fulfill({ json: { success: true, ...data } });
    }
    if (url.pathname === '/api/admin/users') return route.fulfill({ json: { success: true, users: [], totalUsers: 1 } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin');
  await expect(page.getByRole('alert')).toContainText('Couldn’t load admin records.');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Fixture Admin Squad', { exact: true })).toBeVisible();
});
