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

test.use({ timezoneId: 'America/Los_Angeles' });

test('referral prize cutoff shows and saves India time regardless of browser timezone', async ({ page }) => {
  let stored = '2026-12-15T12:30:17.000Z';
  const writes = [];
  await mockDashboard(page, (route, url) => {
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/referrals/overview') return reply({ config: { referrals_contest_end_at: stored }, needsFinalSnapshot: false });
    if (url.pathname === '/api/admin/referrals/ambassadors') return reply({ ambassadors: [] });
    if (url.pathname === '/api/admin/referrals/exclusions') return reply({ exclusions: [] });
    if (url.pathname === '/api/admin/referrals/config') {
      stored = route.request().postDataJSON().referrals_contest_end_at;
      writes.push(stored);
      return reply({ config: { referrals_contest_end_at: stored } });
    }
    return reply({});
  });
  await page.goto(`${origin}/dashboard/#admin/referrals`);
  const cutoff = page.getByLabel(/contest cutoff.*IST/i);
  const save = page.getByRole('button', { name: 'Update Settings' });
  await expect(cutoff).toHaveValue('2026-12-15T18:00');
  await expect(page.getByText('Active Contest Cutoff:', { exact: true }).locator('..')).toContainText('IST');
  await save.click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toBe('2026-12-15T12:30:17.000Z');
  await expect(save).toBeEnabled();
  await expect(cutoff).toHaveValue('2026-12-15T18:00');
  await cutoff.fill('2026-12-16T00:15');
  await expect(cutoff).toHaveValue('2026-12-16T00:15');
  await save.click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toBe('2026-12-15T18:45:00.000Z');
  await page.reload();
  await expect(cutoff).toHaveValue('2026-12-16T00:15');
});

test('public ambassador cutoff uses India time across the date boundary', async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/ambassadors/summary') {
      return route.fulfill({ json: { success: true, contestEndAt: '2026-12-15T18:45:00.000Z' } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/ambassadors/');
  await expect(page.getByText(/Contest Cutoff: 16 Dec 2026, 12:15\s*am IST/i)).toBeVisible();
});
