import { expect, test } from '@playwright/test';

test('an acknowledged broadcast email requeue cannot be repeated from stale history', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  let historyUnavailable = false;
  let retryRequests = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/broadcasts/demo/retry' && route.request().method() === 'POST') {
      retryRequests++;
      historyUnavailable = true;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname === '/api/admin/broadcasts') {
      if (historyUnavailable) return route.fulfill({ status: 503, json: { error: 'Temporary test outage' } });
      return route.fulfill({ json: { roles: [], broadcasts: [{
        id: 'demo', title: 'Fixture broadcast', sender_id: 'ops', published_at: '2026-12-06T05:00:00Z',
        audience: { kind: 'confirmed' }, dashboard_count: 1, email_counts: retryRequests ? { pending: 1 } : { failed: 1 },
      }] } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(`${origin}/dashboard/#admin/announcements`);
  await page.getByText('Recent targeted broadcasts', { exact: true }).click();
  const requeue = page.getByRole('button', { name: 'Requeue failed emails' });
  await requeue.click();
  await expect(page.getByText('Failed emails requeued.', { exact: true })).toBeVisible();
  const error = page.getByText('Could not refresh broadcast history. Refresh history before running another email action.', { exact: true });
  await expect(error).toBeVisible();
  await expect(requeue).toHaveCount(0);
  expect(retryRequests).toBe(1);

  historyUnavailable = false;
  await page.getByRole('button', { name: 'Refresh history', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Process next email batch' })).toBeEnabled();
  await expect(error).toHaveCount(0);
  expect(retryRequests).toBe(1);
});
