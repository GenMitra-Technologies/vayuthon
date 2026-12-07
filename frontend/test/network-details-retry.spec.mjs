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



test('campus network details can retry an incomplete read and stay visible if clipboard fails', async ({ page }) => {
  let ready = false;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('Fixture denied')) } });
  });
  await dashboard(page, 'mentor', 'network', (route, path) => {
    if (path === '/api/mentor/teams') return ok(route, { totalTeams: 0, teams: [] });
    if (path === '/api/content/network-config') return ok(route, {
      network: ready ? { ssid: 'Fixture network', password: 'mock-key-not-for-use', zone: '' } : { ssid: 'Incomplete fixture' },
    });
  });
  await expect(page.getByText('Campus Wi-Fi details are temporarily unavailable.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy Key' })).toBeDisabled();
  ready = true;
  await page.getByRole('button', { name: 'Retry network details' }).click();
  await expect(page.getByText('Fixture network', { exact: true })).toBeVisible();
  await expect(page.getByText('Not specified', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Copy Key' }).click();
  await expect(page.getByText(/You can select and copy it manually/)).toBeVisible();
  await expect(page.getByText('mock-key-not-for-use', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry network details' })).toHaveCount(0);
});
