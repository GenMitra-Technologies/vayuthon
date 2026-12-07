import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const config = {
  status: 'DEVELOPMENT', eventDate: '2026-12-19', durationHours: 24,
  registrationCapacity: { limit: 100, confirmed: 12, remaining: 88, full: false },
};

test('confirmed event setting save stays acknowledged if the required settings refresh fails', async ({ page }) => {
  let writes = 0;
  let recover = false;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const ok = fields => route.fulfill({ json: { success: true, ...fields } });
    if (url.pathname === '/api/config') {
      if (writes > 0 && !recover) return route.fulfill({ status: 503, json: { success: false } });
      return ok({ config });
    }
    if (url.pathname === '/api/admin/config') {
      if (route.request().method() === 'PATCH') {
        writes++;
        return ok({});
      }
      return ok({ config: { wifi_ssid: '', wifi_password: '' } });
    }
    return ok({ user });
  });
  await page.goto(origin + '/dashboard/#admin/config');
  const save = page.getByRole('button', { name: /Save Configuration/ });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('Event configuration updated successfully.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: /Couldn’t load current event settings/ })).toBeVisible();
  await expect(save).toBeDisabled();
  recover = true;
  await page.getByRole('button', { name: 'Retry event settings' }).click();
  await expect(save).toBeEnabled();
  await expect(page.getByText('Event configuration updated successfully.', { exact: true })).toBeVisible();
  expect(writes).toBe(1);
});
