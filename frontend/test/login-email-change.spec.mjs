import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = {
  id: 'builder-fixture', fullName: 'Builder Fixture', email: 'current@example.test', role: 'participant',
  canChangeLoginEmail: true, profileComplete: true,
};

async function setup(page, sessionUser, send) {
  await page.addInitScript(account => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
  }, sessionUser);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: sessionUser } });
    if (url.pathname === '/api/auth/login-email') return send(route);
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, team: null } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#profile');
}

test('a builder starts a confirmed login email change without replacing the displayed email', async ({ page }) => {
  const submissions = [];
  await setup(page, user, route => {
    submissions.push(route.request().postDataJSON());
    if (submissions.length === 1) return route.fulfill({ status: 403, json: { success: false, error: 'The current password could not be verified.' } });
    return route.fulfill({ status: 202, json: { success: true, status: 'pending_confirmation' } });
  });
  await page.getByRole('button', { name: 'Change login email', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Change login email', exact: true });
  const email = dialog.getByLabel('New login email', { exact: true });
  const password = dialog.getByLabel('Current password', { exact: true });
  const send = dialog.getByRole('button', { name: 'Send confirmation emails', exact: true });
  await email.fill('new@example.test');
  await password.fill('fixture-wrong-password');
  await send.click();
  await expect(page.getByRole('alert').filter({ hasText: 'The current password could not be verified.' })).toBeVisible();
  await expect(password).toHaveValue('');
  await expect(email).toHaveValue('new@example.test');

  await password.fill('fixture-mock-password');
  await send.click();
  await expect(page.getByText(/Check your current and new inboxes/)).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel('Email address', { exact: true })).toHaveText(user.email);
  expect(submissions).toEqual([
    { newEmail: 'new@example.test', password: 'fixture-wrong-password' },
    { newEmail: 'new@example.test', password: 'fixture-mock-password' },
  ]);
});

test('the login email option is hidden if the release is not enabled', async ({ page }) => {
  await setup(page, { ...user, canChangeLoginEmail: false }, () => { throw new Error('unexpected request'); });
  await expect(page.getByLabel('Email address', { exact: true })).toHaveText(user.email);
  await expect(page.getByRole('button', { name: 'Change login email', exact: true })).toHaveCount(0);
});
