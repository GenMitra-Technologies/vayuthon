import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Operations Fixture', role: 'super_admin', isSystemToken: true };
const registration = { id: 'fixture-team', teamName: 'Fixture Team', captainName: 'Fixture Captain', status: 'confirmed', plan: 'team_pass', amountPaid: 499 };
const pendingUpgrade = { balanceDue: 700, paymentOrderId: 'fixture-order' };

test('confirmed upgrade cancellation stays acknowledged during a failed refresh', async ({ page }) => {
  let writes = 0;
  let recover = false;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/registrations') {
      if (writes && !recover) return route.fulfill({ status: 503, json: { success: false, error: 'Registrations temporarily unavailable.' } });
      return route.fulfill({ json: { success: true, teams: [{ ...registration, pendingUpgrade: writes ? null : pendingUpgrade }] } });
    }
    if (url.pathname === '/api/admin/registrations/fixture-team/upgrade-meals/cancel') {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toEqual({ paymentOrderId: 'fixture-order' });
      writes++;
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/upgrades');
  const pending = page.getByRole('button', { name: 'Upgrade Requested', exact: true });
  await pending.click();
  const dialog = page.getByRole('dialog', { name: 'Upgrade Requested' });
  await dialog.getByRole('button', { name: 'Cancel request', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Fixture Team: upgrade request cancelled.' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Registrations temporarily unavailable.' })).toBeVisible();
  await expect(pending).toHaveCount(0);
  const upgrade = page.getByRole('button', { name: 'Upgrade · collect balance', exact: true });
  await expect(upgrade).toBeDisabled();
  recover = true;
  await page.getByRole('button', { name: 'Retry registrations' }).click();
  await expect(upgrade).toBeEnabled();
  expect(writes).toBe(1);
});
