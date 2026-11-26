import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('opening the reset link leaves it unused until the form is submitted', async ({ page }) => {
  const attempts = [];
  await page.route('**/api/auth/recover-password', async (route) => {
    attempts.push(route.request().postDataJSON());
    await route.fulfill({ json: { success: true } });
  });
  await page.goto(`${origin}/reset-password/#token_hash=recovery-test-token&type=recovery`);
  await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
  await expect(page).toHaveURL(`${origin}/reset-password/`);
  expect(attempts).toEqual([]);
  await page.getByLabel('New Password (min 8 characters)', { exact: true }).fill('NewPassword123');
  await page.getByLabel('Confirm New Password', { exact: true }).fill('NewPassword123');
  await page.getByRole('button', { name: /Save Password/ }).click();
  await expect(page.getByText('Password updated. Sign in with your new password.')).toBeVisible();
  expect(attempts).toEqual([{ tokenHash: 'recovery-test-token', password: 'NewPassword123' }]);
});

test('a legacy portal recovery link asks for a fresh link', async ({ page }) => {
  await page.goto(`${origin}/login/#access_token=legacy-token&type=recovery`);
  await expect(page.getByRole('heading', { name: 'Reset Password' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Request a new reset link' })).toBeVisible();
  await expect(page.getByLabel('New Password (min 8 characters)', { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(`${origin}/reset-password/`);
});
