import { expect, test } from '@playwright/test';

test('Admin CRM manager report loads on demand, retries an outage, and fits a narrow phone', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-admin', role: 'super_admin', fullName: 'Fixture Admin', email: 'admin@example.test', isSystemToken: true };
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(u => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(u));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  let reads = 0;
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/crm-manager-report') {
      reads++;
      if (reads === 1) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, report: {
        generatedAt: '2026-12-09T18:31:00Z',
        squads: { total: 4, onlineCheckout: 2, confirmed: 2, checkoutConfirmed: 1, paymentReview: 1 },
        stages: [{ stage: 'payment_pending', count: 2, medianAgeHours: 32, timedCount: 1 }],
        overdue: { total: 2, byOwner: [{ key: 'fixture-agent', label: 'Fixture Agent', count: 2 }] },
        referrals: [{ type: 'student_ambassador', squads: 2, confirmed: 1 }],
      } } });
    }
    if (url.pathname === '/api/helpdesk/leads') return route.fulfill({ json: { success: true, leads: [], page: 1, total: 0 } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/leads`);
  const summary = page.locator('summary').filter({ hasText: 'CRM manager report' });
  await expect(summary).toBeVisible();
  expect(reads).toBe(0);
  await summary.press('Enter');
  await expect(page.getByRole('alert').filter({ hasText: 'The CRM report couldn’t be loaded.' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry CRM report' }).click();
  await expect(page.getByRole('region', { name: 'Overdue callbacks by owner' }).getByText('Fixture Agent')).toBeVisible();
  await expect(page.getByText('Median age: 1d 8h (1 of 2 timed)')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Confirmed squads by referral' }).getByText('1 of 2 · 50%')).toBeVisible();
  expect(await page.locator('.crm-manager-report').evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  expect(reads).toBe(2);
});
