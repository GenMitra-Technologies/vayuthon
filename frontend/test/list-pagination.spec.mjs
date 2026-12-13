import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const operator = { id: 'pagination-operator', email: 'ops@example.test', fullName: 'Ops Fixture', role: 'super_admin', isSystemToken: true };
const items = (size, render) => Array.from({ length: size }, (_, index) => render(index + 1));
const squad = n => ({
  id: 'squad-' + n, publicId: 'SQUAD-TEST-' + n, teamName: 'Fixture Squad ' + n,
  captain: { name: 'Test Captain ' + n, email: 'test' + n + '@example.test', phone: '' },
  medium: 'software', status: 'confirmed', participantCount: 1, participants: [],
});
const account = n => ({ id: 'account-' + n, fullName: 'Fixture Account ' + n,
  email: 'account' + n + '@example.test', role: 'participant' });

async function boot(page, path, fixtures) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'pagination-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, operator);
  await page.route('**/*', async route => {
    const { pathname, origin: source } = new URL(route.request().url());
    if (pathname.startsWith('/api/')) {
      const json = fixtures(pathname, route.request().method());
      return route.fulfill({ json: json || { success: true, user: operator, teams: [], users: [] } });
    }
    return source === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + path);
}

test('Squads paginate after filtering, and a later-page squad opens from its existing link', async ({ page }) => {
  const teams = items(43, squad);
  await boot(page, '/dashboard/#admin/squads', path => path === '/api/admin/registrations' ? { success: true, teams } : null);
  const pager = page.getByRole('navigation', { name: 'Squads pagination' });
  await expect(pager.getByRole('status')).toHaveText('Showing 1–20 of 43');
  await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await expect(page.getByText('Fixture Squad 43', { exact: true })).toHaveCount(0);
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(pager.getByRole('status')).toHaveText('Showing 21–40 of 43');
  await page.getByPlaceholder('Search Team ID, squad, name, email, phone, college...').fill('Fixture Squad 2');
  await expect(page.getByText('Fixture Squad 2', { exact: true })).toBeVisible();
  await expect(pager).toHaveCount(0);
  await page.getByPlaceholder('Search Team ID, squad, name, email, phone, college...').fill('');
  await expect(pager.getByRole('status')).toHaveText('Showing 1–20 of 43');
  await page.goto(origin + '/dashboard/#admin/squads?squad=squad-43');
  await expect(page.getByText('SQUAD-TEST-43', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Back to all squads/ })).toBeVisible();
  await expect(pager).toHaveCount(0);
});

test('Accounts retain squad grouping and identities across page boundaries', async ({ page }) => {
  const users = items(21, account);
  const team = { ...squad(1), participants: users.slice(19).map(user => ({ userId: user.id, email: user.email, name: user.fullName })) };
  await boot(page, '/dashboard/#admin/users', path => path === '/api/admin/users'
    ? { success: true, users } : path === '/api/admin/registrations' ? { success: true, teams: [team] } : null);
  const pager = page.getByRole('navigation', { name: 'Accounts pagination' });
  await expect(pager.getByRole('status')).toHaveText('Showing 1–20 of 21');
  await expect(page.getByText('Fixture Account 20', { exact: true })).toBeVisible();
  await expect(page.getByText('Fixture Account 21', { exact: true })).toHaveCount(0);
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('button', { name: /Fixture Squad 1.*2 accounts/ })).toBeVisible();
  await expect(page.getByText('Fixture Account 21', { exact: true })).toBeVisible();
  await expect(page.getByText('Fixture Account 20', { exact: true })).toHaveCount(0);
  await expect(pager.getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('follow-up selections persist across pages at phone width without sending email', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const writes = [];
  await boot(page, '/dashboard/#admin/registrationFollowUp', (path, method) => {
    if (method !== 'GET' && path.includes('/unpaid-registrations')) writes.push(path);
    if (path === '/api/admin/unpaid-registrations') return { success: true,
      counts: { confirmed: 0, unpaid: 0, pendingSquad: 22, waitlisted: 0 },
      pendingSquads: items(22, account), unpaid: [] };
    return null;
  });
  const pager = page.getByRole('navigation', { name: 'Pending squad accounts pagination' });
  await expect(pager.getByRole('status')).toHaveText('Showing 1–20 of 22');
  await page.getByRole('checkbox', { name: 'Select Fixture Account 1 for email', exact: true }).check();
  await pager.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('checkbox', { name: 'Select Fixture Account 21 for email', exact: true }).check();
  await expect(page.getByText('2 selected', { exact: true })).toBeVisible();
  await expect(pager.getByRole('status')).toHaveText('Showing 21–22 of 22');
  expect(await pager.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await pager.getByRole('button', { name: 'Previous' }).click();
  await expect(page.getByRole('checkbox', { name: 'Select Fixture Account 1 for email', exact: true })).toBeChecked();
  expect(writes).toEqual([]);
});

test('visitor list clamps to the last available page after refresh', async ({ page }) => {
  let count = 41;
  await boot(page, '/dashboard/#admin/visitors', path => path === '/api/admin/visitors' ? { success: true,
    visitors: items(count, n => ({ id: 'visit-' + n, fullName: 'Fixture Visitor ' + n,
      checkedInAt: '2026-12-11T00:00:00.000Z', paymentStatus: 'not_required', fee: 0 })) } : null);
  const pager = page.getByRole('navigation', { name: 'Visitors pagination' });
  await pager.getByRole('button', { name: 'Next' }).click();
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Fixture Visitor 41', { exact: true })).toBeVisible();
  count = 22;
  await page.getByRole('button', { name: 'Refresh', exact: true }).last().click();
  await expect(pager.getByRole('status')).toHaveText('Showing 21–22 of 22');
  await expect(page.getByText('Fixture Visitor 22', { exact: true })).toBeVisible();
  await expect(pager.getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('public showcase search scans all projects, not just the current page', async ({ page }) => {
  await boot(page, '/showcase/', path => path === '/api/content/showcase' ? { success: true, squads: items(15, n => ({
    id: 'project-' + n, name: 'Fixture Team ' + n, project_title: 'Fixture Project ' + n, project_description: 'Sample project', track: 'Software', votes: 0,
  })) } : null);
  const pager = page.getByRole('navigation', { name: 'Showcase projects pagination' });
  await expect(pager.getByRole('status')).toHaveText('Showing 1–12 of 15');
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture Project 15', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Search projects, squad names, or tags' }).fill('Fixture Project 7');
  await expect(page.getByRole('heading', { name: 'Fixture Project 7', exact: true })).toBeVisible();
  await expect(pager).toHaveCount(0);
});
