import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Ops Test', role: 'super_admin', isSystemToken: true };

async function openDraft(page, key) {
  await page.addInitScript(account => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
  }, user);
  const writes = [];
  let items = [{
    key: 'existing_kit', label: 'Existing Kit', category: 'swag', maxCount: 1,
    stationName: 'Desk', eligiblePlans: ['team_pass_meals'], isActive: true,
  }];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = value => route.fulfill({ json: { success: true, ...value } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/redemptions/config') {
      if (route.request().method() === 'POST') {
        items = route.request().postDataJSON().items;
        writes.push(items);
      }
      return reply({ items });
    }
    if (url.pathname === '/api/admin/redemptions/stats') return reply({ stats: {
      totalCheckedIn: 0, totalRedemptions: 0, redemptions: {}, recentRedemptions: [],
    } });
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/redemptions');
  await page.getByRole('button', { name: 'Add Plan Perk' }).click();
  const dialog = page.getByRole('dialog', { name: 'Configure New Plan Perk' });
  await dialog.getByPlaceholder(/welcome_badge/).fill(key);
  await dialog.getByPlaceholder(/Midnight Pizza/).fill('New Kit');
  return { writes, dialog, save: dialog.getByRole('button', { name: 'Save & Publish Perk' }) };
}

test('a new perk does not silently join Team Pass after the last choice is removed', async ({ page }) => {
  const { writes, dialog, save } = await openDraft(page, 'new_kit');
  await dialog.getByRole('checkbox', { name: /^Team Pass \(/ }).uncheck();
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('Select at least one registration plan for this perk.', { timeout: 3000 });
  expect(writes).toHaveLength(0);
  await dialog.getByRole('checkbox', { name: /Team Pass \+ Meals/ }).check();
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].at(-1).eligiblePlans).toEqual(['team_pass_meals']);
});

test('the admin form will not publish a second station with the same normalized key', async ({ page }) => {
  const { writes, dialog, save } = await openDraft(page, 'EXISTING_KIT');
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('That perk key already exists. Choose a different key.', { timeout: 3000 });
  expect(writes).toHaveLength(0);
  await dialog.getByPlaceholder(/welcome_badge/).fill('another_kit');
  await save.click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].map(item => item.key)).toEqual(['existing_kit', 'another_kit']);
});
