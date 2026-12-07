import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

for (const { title, suffix, endpoint, error, empty } of [
  { title: 'complaints queue', suffix: '', endpoint: 'complaints', error: 'Unable to load squad complaints. Try again.', empty: 'No complaints match the selected filters.' },
  { title: 'action history', suffix: '?tab=actions', endpoint: 'coordinator-actions', error: 'Unable to load coordinator action history. Try again.', empty: 'No disciplinary actions logged yet.' },
]) {
  test(`admin ${title} reports failed reads and recovers without pretending the list is empty`, async ({ page }) => {
    let unavailable = true;
    await page.addInitScript(user => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    }, user);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
      if (url.pathname === `/api/admin/${endpoint}` && unavailable) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, user, complaints: [], coordinators: [], actions: [] } });
    });
    await page.goto(`${origin}/dashboard/#admin/complaints${suffix}`);
    await expect(page.getByText(error, { exact: true })).toBeVisible();
    await expect(page.getByText(empty, { exact: true })).toHaveCount(0);
    const logAction = page.getByRole('button', { name: /log new action against coordinator/i });
    if (suffix) await expect(logAction).toBeDisabled();
    unavailable = false;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(page.getByText(empty, { exact: true })).toBeVisible();
    await expect(page.getByText(error, { exact: true })).toHaveCount(0);
    if (suffix) await expect(logAction).toBeEnabled();
  });
}

test('admin priority total counts critical and high complaints that are still unresolved', async ({ page }) => {
  const complaints = [
    ['critical-open', 'critical', 'open'],
    ['high-assigned', 'high', 'assigned'],
    ['critical-resolved', 'critical', 'resolved'],
    ['high-resolved', 'high', 'resolved'],
    ['medium-open', 'medium', 'open'],
  ].map(([id, severity, status]) => ({
    id, title: id, severity, status, category: 'other', description: 'Test complaint',
    created_at: '2026-12-07T10:00:00.000Z', team: { team_name: 'Test squad' },
  }));
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    return route.fulfill({ json: { success: true, user, complaints, coordinators: [], actions: [] } });
  });
  await page.goto(`${origin}/dashboard/#admin/complaints`);
  await expect(page.getByRole('heading', { name: 'high-assigned', exact: true })).toBeVisible();
  const metric = page.getByText('Critical / High Priority', { exact: true }).locator('..');
  await expect(metric.getByText('2', { exact: true })).toBeVisible();
});
