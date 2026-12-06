import { expect, test } from '@playwright/test';

test('CRM draft cannot be accidentally edited or dismissed during an in-flight save', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  const lead = { id: 'pending-squad', account_id: 'pending-squad', account_type: 'squad',
    captain_name: 'Test Captain', team_name: 'Test Squad', status: 'pending_payment' };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const writes = [];
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/helpdesk/leads') return route.fulfill({ json: { success: true, leads: [lead], page: 1, total: 1 } });
    if (url.pathname === '/api/helpdesk/leads/pending-squad' && route.request().method() === 'PUT') {
      writes.push(route.request().postDataJSON());
      await gate;
      return route.fulfill({ status: 503, json: { success: false, error: 'Temporary test outage.' } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/leads`);
  await page.getByRole('row', { name: /Test Captain/ }).click();
  const editor = page.getByRole('dialog', { name: 'Lead account details' });
  const note = editor.getByRole('textbox', { name: 'Internal note' });
  const close = editor.getByRole('button', { name: 'Close lead details' });
  await note.fill('Original unsent draft');
  await editor.getByRole('button', { name: 'Save follow-up' }).click();
  try {
    await expect.poll(() => writes.length).toBe(1);
    await expect(note).toBeDisabled();
    await expect(close).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(editor).toBeVisible();
  } finally { release(); }
  await expect(editor.getByText('Temporary test outage.')).toBeVisible();
  await expect(note).toHaveValue('Original unsent draft');
  await expect(note).toBeEnabled();
  await expect(close).toBeEnabled();
  expect(writes).toHaveLength(1);
});
