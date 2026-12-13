import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('Accounts & Access searches all pages and reveals results inside collapsed squads', async ({ page }) => {
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Test Operator', role: 'super_admin', isSystemToken: true };
  const captain = { id: 'target', fullName: 'Captain Across Pages', email: 'across-pages@example.test',
    phone: '98765-43210', role: 'captain' };
  const users = [
    ...Array.from({ length: 25 }, (_, i) => ({
      id: `individual-${i}`, fullName: `Individual Builder ${i}`, email: `builder${i}@example.test`, role: 'participant',
    })),
    captain,
  ];
  const teams = [{ id: 'target-squad', publicId: 'VAYU-LOOKUP-26', teamName: 'Cross Page Squad',
    status: 'confirmed', captain: { userId: captain.id, email: captain.email }, participants: [] }];
  const accountReads = [];
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = fields => route.fulfill({ json: { success: true, ...fields } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/admin/users') {
      accountReads.push(url.search);
      return reply({ users, totalUsers: users.length });
    }
    if (url.pathname === '/api/admin/registrations') return reply({ teams });
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/dashboard/#admin/users');
  const navigation = page.getByRole('navigation', { name: 'Accounts pagination' });
  const target = page.getByRole('row', { name: /Captain Across Pages/ });
  await expect(target).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Next' }).click();
  await expect(target).toBeVisible();
  const group = page.getByRole('button', { name: /Cross Page Squad/ });
  await group.click();
  await expect(target).toHaveCount(0);
  await navigation.getByRole('button', { name: 'Previous' }).click();
  const search = page.getByRole('textbox', { name: 'Search all accounts' });
  for (const query of ['across-pages@example.test', '(+91) 98765 43210', 'VAYU-LOOKUP-26']) {
    await search.fill(query);
    await expect(target).toBeVisible();
    await expect(page.getByText('1 match across all account pages.')).toBeVisible();
    await expect(group).toHaveAttribute('aria-expanded', 'true');
  }
  const roles = page.getByRole('combobox', { name: 'Filter users by role' });
  await roles.selectOption('participant');
  await expect(target).toHaveCount(0);
  await roles.selectOption('all');
  await expect(target).toBeVisible();
  await search.clear();
  await navigation.getByRole('button', { name: 'Next' }).click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  expect(accountReads).toEqual(['']);
});
