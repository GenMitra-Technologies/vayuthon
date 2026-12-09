import { expect, test } from '@playwright/test';

test('admin follow-up keeps a pending email action isolated when switching queues', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let emails = 0;
  let reminders = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 0, unpaid: 2, pendingSquad: 1, waitlisted: 0 },
      pendingSquads: [{ id: 'account', fullName: 'Test Account', email: 'account@example.test', role: 'participant' }],
      unpaid: [
        { id: 'squad', teamName: 'Test Squad', captainName: 'Test Captain', captainEmail: 'captain@example.test', status: 'pending_payment', registrationStage: 'payment_pending', remindersSentCount: 0 },
        { id: 'created', teamName: 'Saved Squad', captainName: 'Saved Captain', captainEmail: 'saved@example.test', status: 'pending_payment', registrationStage: 'squad_created', remindersSentCount: 0 },
      ],
    } });
    if (url.pathname.endsWith('/pending-squad/account/email')) {
      emails++;
      await gate;
      return route.fulfill({ json: { success: true, message: 'Fixture account email acknowledged.' } });
    }
    if (url.pathname.endsWith('/squad/remind')) {
      reminders++;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/registrationFollowUp`);
  await page.getByRole('button', { name: 'Email account' }).click();
  const reminder = page.getByRole('button', { name: 'Send reminder to Test Squad' });
  try {
    await expect.poll(() => emails).toBe(1);
    await page.getByRole('button', { name: /Squad Created/ }).click();
    await expect(page.getByText('Saved Squad', { exact: true })).toBeVisible();
    await expect(reminder).toHaveCount(0);
    await page.getByRole('button', { name: /Payment Pending/ }).click();
    await expect(page.getByText('Saved Squad', { exact: true })).toHaveCount(0);
    await expect(reminder).toBeDisabled();
  } finally { release(); }
  await expect(page.getByText('Fixture account email acknowledged.')).toBeVisible();
  await expect(reminder).toBeEnabled();
  expect(reminders).toBe(0);
});
