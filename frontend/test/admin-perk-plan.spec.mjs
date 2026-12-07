import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('perk plan edits preserve eligibility and existing descriptions', async ({ page }) => {
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Ops Test', role: 'super_admin', isSystemToken: true };
  await page.addInitScript(account => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
  }, user);
  let items = [{ key: 'test_meal', label: 'Test Meal', category: 'meal', maxCount: 1,
    stationName: 'Desk', eligiblePlans: ['team_pass_meals'], isActive: true,
    description: 'Collect at the dining desk.' },
  { key: 'test_kit', label: 'Fixture Kit', category: 'swag', maxCount: 1,
    stationName: 'Kit desk', eligiblePlans: ['team_pass'], isActive: true,
    description: 'Bring your builder pass.' }];
  const writes = [];
  const savedDescriptions = [];
  let failConfig = true;
  let publicCatalogReads = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = value => route.fulfill({ json: { success: true, ...value } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/content/redemptions/items') { publicCatalogReads++; return reply({ items }); }
    if (url.pathname === '/api/admin/redemptions/config') {
      if (route.request().method() === 'GET' && failConfig) return route.fulfill({ status: 503, json: { success: false } });
      if (route.request().method() === 'POST') {
        items = route.request().postDataJSON().items;
        writes.push(items[0].eligiblePlans);
        savedDescriptions.push(items.map(item => item.description));
      }
      return reply({ items });
    }
    if (url.pathname === '/api/admin/redemptions/stats') return reply({ stats: { totalCheckedIn: 0, totalRedemptions: 0, redemptions: {}, recentRedemptions: [] } });
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/redemptions');
  const addPerk = page.getByRole('button', { name: 'Add Plan Perk' });
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t load perk settings' })).toBeVisible();
  await expect(addPerk).toBeDisabled();
  expect(publicCatalogReads).toBe(0);
  expect(writes).toHaveLength(0);
  failConfig = false;
  await page.getByRole('button', { name: 'Retry perk settings' }).click();
  await expect(addPerk).toBeEnabled();
  const perk = page.getByRole('row').filter({ hasText: 'Test Meal' });
  await perk.getByRole('button', { name: /^✓ Team Pass \+ Meals$/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Keep at least one plan assigned' })).toBeVisible();
  expect(writes).toHaveLength(0);
  await expect(perk.getByRole('button', { name: /^✓ Team Pass \+ Meals$/ })).toBeVisible();

  await perk.getByRole('button', { name: /^✕ Team Pass$/ }).click();
  await expect(perk.getByRole('button', { name: /^✓ Team Pass$/ })).toBeVisible();
  await perk.getByRole('button', { name: /^✓ Team Pass \+ Meals$/ }).click();
  await expect(perk.getByRole('button', { name: /^✕ Team Pass \+ Meals$/ })).toBeVisible();
  expect(writes).toEqual([['team_pass_meals', 'team_pass'], ['team_pass']]);
  expect(savedDescriptions).toEqual([
    ['Collect at the dining desk.', 'Bring your builder pass.'],
    ['Collect at the dining desk.', 'Bring your builder pass.'],
  ]);
});

test('a failed perk save leaves the draft intact and can be retried', async ({ page }) => {
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Ops Test', role: 'super_admin', isSystemToken: true };
  await page.addInitScript(account => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
  }, user);
  const writes = [];
  const gate = Promise.withResolvers();
  let items = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const reply = value => route.fulfill({ json: { success: true, ...value } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/redemptions/config') {
      if (route.request().method() === 'POST') {
        const submitted = route.request().postDataJSON().items;
        writes.push(submitted);
        if (writes.length === 1) {
          await gate.promise;
          return route.fulfill({ status: 503, json: { success: false, error: 'Perk save temporarily unavailable.' } });
        }
        items = submitted;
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
  const key = dialog.getByPlaceholder(/welcome_badge/);
  const label = dialog.getByPlaceholder(/Midnight Pizza/);
  await key.fill('fixture_kit');
  await label.fill('Fixture Kit');
  await dialog.getByRole('button', { name: 'Save & Publish Perk' }).click();
  try {
    await expect.poll(() => writes.length).toBe(1);
    await expect(dialog).toBeVisible({ timeout: 2000 });
    await expect(key).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
  } finally {
    gate.resolve();
  }
  await expect(dialog.getByRole('alert')).toHaveText('Perk save temporarily unavailable.');
  await expect(key).toHaveValue('fixture_kit');
  await expect(label).toHaveValue('Fixture Kit');
  await dialog.getByRole('button', { name: 'Save & Publish Perk' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Plan perks and counter allowances saved successfully!')).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
});
