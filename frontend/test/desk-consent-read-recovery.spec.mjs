import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'fixture-staff', role: 'onboarder', profileComplete: true, fullName: 'Fixture Desk Staff' };
const adult = { id: 'fixture-adult', name: 'Fixture Adult', ageCategory: 'adult', confirmationStatus: 'pending' };

async function mockDesk(page, list, save = () => ({ success: true })) {
  await page.addInitScript((account) => {
    localStorage.setItem('vayuthon_token', 'fixture-desk-token');
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/consent/desk/members') return route.fulfill({ json: list() });
    if (url.pathname === '/api/consent/desk/fixture-adult') return route.fulfill({ json: save() });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('incomplete consent list is not shown as an empty desk', async ({ page }) => {
  let attempts = 0;
  await mockDesk(page, () => ++attempts === 1 ? { success: true } : { success: true, members: [] });
  await page.goto(origin + '/desk/consent/');
  await expect(page.getByRole('alert')).toContainText('Consent records could not be loaded');
  await expect(page.getByText('No pending adult members to confirm.')).toBeHidden();
  await page.getByRole('button', { name: 'Refresh list' }).press('Enter');
  await expect(page.getByText('No pending adult members to confirm.')).toBeVisible();
});

test('a failed consent refresh keeps the existing row but blocks recording until verified', async ({ page }) => {
  let attempts = 0;
  await mockDesk(page, () => ++attempts === 2 ? { success: false } : { success: true, members: [adult] });
  await page.goto(origin + '/desk/consent/');
  await expect(page.getByText('Fixture Adult', { exact: true })).toBeVisible();
  const refresh = page.getByRole('button', { name: 'Refresh list' });
  const record = page.getByRole('button', { name: /Record in-person consent/ });
  await expect(record).toBeEnabled();
  await refresh.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Showing the last confirmed list');
  await expect(page.getByText('Fixture Adult', { exact: true })).toBeVisible();
  await expect(record).toBeDisabled();
  await refresh.press('Enter');
  await expect(record).toBeEnabled();
});

test('the adult desk does not announce a save without confirmation', async ({ page }) => {
  let saved = false;
  let submissions = 0;
  await mockDesk(page, () => ({ success: true, members: saved ? [] : [adult] }), () => {
    if (++submissions === 1) return {};
    saved = true;
    return { success: true };
  });
  await page.goto(origin + '/desk/consent/');
  await page.getByRole('button', { name: 'Record in-person consent' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Record in-person consent' });
  const boxes = dialog.getByRole('checkbox');
  await boxes.first().check();
  await dialog.getByRole('checkbox', { name: /I am 18 or older/ }).check();
  const record = dialog.getByRole('button', { name: 'Record these choices' });
  await record.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('Could not confirm consent was recorded.');
  await expect(dialog.getByRole('checkbox', { name: /I am 18 or older/ })).toBeChecked();
  await record.press('Enter');
  await expect(page.getByText('In-person consent recorded for Fixture Adult.')).toBeVisible();
  expect(submissions).toBe(2);
});
