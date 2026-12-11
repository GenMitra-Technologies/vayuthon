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

test('referral totals and responsive details stay usable when one request fails', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  let overviewFails = true;
  let latestFails = false;
  const squad = { id: 'fixture-squad', publicId: 'VAYU-FIXTURE', teamName: 'Circuit Fixture', referralCode: 'AMB-TEST',
    referrerType: 'student_ambassador', paidAt: '2026-12-11T18:45:00Z' };
  const ambassador = { id: 'fixture-amb', name: 'Test Ambassador', email: 'amb@example.invalid', status: 'approved',
    type: 'student_ambassador', referral_code: squad.referralCode, paidCount: 1,
    referredSquads: [{ ...squad, status: 'confirmed', captainName: 'Test Captain' }] };
  await mockDashboard(page, (route, url) => {
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/referrals/overview') return overviewFails || latestFails
      ? route.fulfill({ status: 500, json: { success: false } })
      : reply({ config: {}, stats: { totalPaidSquadsReferred: 1, totalAmbassadorReferrals: 1, totalSquadReferrals: 0 }, paidReferrals: [squad] });
    if (url.pathname === '/api/admin/referrals/ambassadors') return reply({ ambassadors: [ambassador] });
    if (url.pathname === '/api/admin/referrals/exclusions') return reply({ exclusions: [] });
    return reply({});
  });
  await page.goto(`${origin}/dashboard/#admin/referrals`);
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load referral overview' })).toBeVisible();
  const summary = page.getByRole('button', { name: /Paid Squad Referrals/ });
  await expect(summary).toContainText('—');
  await page.getByRole('tab', { name: /Ambassadors & Pipeline/ }).click();
  await page.getByRole('button', { name: 'View paid referrals for Test Ambassador: 1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Referred Squads: Test Ambassador' });
  await expect(dialog.getByText('Circuit Fixture')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();

  overviewFails = false;
  await page.getByRole('button', { name: 'Retry referral data' }).click();
  await page.getByRole('tab', { name: /Referrals & Rules/ }).click();
  const details = page.getByRole('region', { name: 'Paid referral details' });
  await expect(summary).toContainText('1 via Ambassadors');
  const item = details.getByRole('listitem');
  await expect(item.getByText('Circuit Fixture')).toBeVisible();
  await expect(item.getByText('VAYU-FIXTURE')).toBeVisible();
  await expect(item.getByText('AMB-TEST')).toBeVisible();
  await expect(item).toContainText(/12 Dec 2026.*12:15\s*am IST/i);
  const { x, width } = await details.boundingBox();
  expect(x + width).toBeLessThanOrEqual(320);
  const search = details.getByRole('searchbox');
  await search.fill('missing');
  await expect(details.getByText('No paid referrals match your search.')).toBeVisible();
  await search.fill('amb-test');
  await expect(item.getByText('Circuit Fixture')).toBeVisible();

  latestFails = true;
  await page.getByRole('tab', { name: /Ambassadors & Pipeline/ }).click();
  await page.getByRole('tabpanel', { name: /Ambassadors & Pipeline/ }).getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load referral overview' })).toBeVisible();
  await page.getByRole('tab', { name: /Referrals & Rules/ }).click();
  await expect(item.getByText('Circuit Fixture')).toBeVisible();
  await expect(summary).toContainText('1 via Ambassadors');
});
