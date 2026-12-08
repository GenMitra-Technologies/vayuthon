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

test('a participant can retry a certificate lookup without mistaking it for no issuance', async ({ page }) => {
  const participant = { id: 'builder', email: 'builder@example.test', fullName: 'Test Participant', role: 'participant', profileComplete: true };
  const team = { id: 'test-squad', teamName: 'Synthetic Squad', status: 'confirmed' };
  let outage = true;
  await mockDashboard(page, (route, url) => {
    const reply = value => route.fulfill({ json: { success: true, ...value } });
    if (url.pathname === '/api/auth/me') return reply({ user: participant });
    if (url.pathname === '/api/squad/overview') return reply({ team });
    if (url.pathname === '/api/squad/credentials') {
      if (outage) return route.fulfill({ status: 503, json: { success: false, error: 'Certificate service temporarily unavailable.' } });
      return reply({ credentials: [{ id: 'synthetic-credential', recipient_name: 'Test Participant', squad_name: 'Synthetic Squad', award_title: 'Participation' }] });
    }
    return reply({});
  }, participant);
  await page.goto(`${origin}/dashboard/#credentials`);
  const retry = page.getByRole('button', { name: 'Retry loading certificates' });
  await expect(page.getByRole('alert').filter({ hasText: 'Certificate service temporarily unavailable.' })).toBeVisible();
  await expect(page.getByText('Certificates Will Be Available Soon')).toHaveCount(0);
  outage = false;
  await retry.click();
  await expect(page.getByRole('link', { name: /Verify Certificate/ })).toHaveAttribute('href', '/verify?id=synthetic-credential');
  await expect(retry).toHaveCount(0);
});

test('the dashboard waits for the official certificate design and can retry its download', async ({ page }) => {
  const participant = { id: 'builder', email: 'builder@example.test', fullName: 'Test Participant', role: 'participant', profileComplete: true };
  const team = { id: 'test-squad', teamName: 'Synthetic Squad', status: 'confirmed' };
  let designAvailable = false;
  await mockDashboard(page, (route, url) => {
    const reply = value => route.fulfill({ json: { success: true, ...value } });
    if (url.pathname === '/api/auth/me') return reply({ user: participant });
    if (url.pathname === '/api/squad/overview') return reply({ team });
    if (url.pathname === '/api/squad/credentials') {
      return reply({ credentials: [{ id: 'synthetic-credential', recipient_name: 'Test Participant' }] });
    }
    if (url.pathname === '/api/config') {
      if (!designAvailable) return route.fulfill({ status: 503, json: { success: false } });
      return reply({ config: { certificateTemplate: null } });
    }
    return reply({});
  }, participant);
  await page.goto(`${origin}/dashboard/#credentials`);
  await expect(page.getByRole('link', { name: /Verify Certificate/ })).toHaveAttribute('href', '/verify?id=synthetic-credential');
  const download = page.getByRole('button', { name: /Download Certificate/ });
  await expect(download).toBeDisabled();
  designAvailable = true;
  await page.getByRole('button', { name: 'Retry certificate design' }).click();
  await expect(download).toBeEnabled();
  const saved = page.waitForEvent('download');
  await download.click();
  expect((await saved).suggestedFilename()).toBe('VAYUTHON-Certificate-synthetic-credential.svg');
});
