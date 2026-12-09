import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'test-ops', fullName: 'Operations', email: 'ops@example.test', role: 'super_admin', isSystemToken: true };
const college = { id: 'fixture', name: 'Fixture Institute of Science and Technology', city: 'Fixture City', state: 'Fixture State', sizeCategory: 'large', status: 'approved' };

async function openDashboard(page, subview) {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'fixture-token');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/colleges') {
      return route.fulfill({ json: { success: true, colleges: [college] } });
    }
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: {
      success: true, teams: [{ id: 'team', teamName: 'LongFixtureSquadNameWithoutSpaces', medium: 'deeptech_other',
        status: 'pending_payment', participantCount: 2, captain: { name: 'Fixture Captain with a long name' } }],
      summary: { totalSquads: 1, totalBuilders: 2, hardwareHybridCount: 0, softwareCount: 0, confirmedCount: 0 },
    } });
    return route.fulfill({ json: { success: true, user, users: [], totalUsers: 0 } });
  });
  await page.goto(origin + '/dashboard/#admin/' + subview);
}

test('recent registration badges remain inside their card on a narrow phone', async ({ page }) => {
  await openDashboard(page, 'dashboard');
  await expect(page.getByRole('heading', { name: 'Recent Squad Registrations' })).toBeVisible();
  const card = page.locator('.admin-overview-recent-row').filter({ hasText: 'LongFixtureSquadNameWithoutSpaces' });
  await expect(card.getByText('Payment pending', { exact: true })).toBeVisible();
  const result = await card.evaluate(row => {
    const container = row.getBoundingClientRect();
    const name = row.querySelector('.admin-overview-recent-identity').getBoundingClientRect();
    const chips = [...row.querySelectorAll('.admin-overview-recent-badges > span')].map(chip => chip.getBoundingClientRect());
    return { withinCard: chips.every(chip => chip.left >= container.left && chip.right <= container.right && chip.top >= name.bottom), withinScreen: container.right <= innerWidth };
  });
  expect(result).toEqual({ withinCard: true, withinScreen: true });
});

test('college cards retain their names and compact accessible actions on a phone', async ({ page }) => {
  await openDashboard(page, 'colleges');
  const directory = page.getByRole('region', { name: 'College directory' });
  const edit = directory.getByRole('button', { name: 'Edit institution' });
  const remove = directory.getByRole('button', { name: 'Delete institution' });
  await expect(directory.getByText(college.name)).toBeVisible();
  await expect(directory.getByText('Fixture City, Fixture State')).toBeVisible();
  await expect(edit).toHaveText('');
  await expect(remove).toHaveText('');
  expect((await edit.boundingBox()).height).toBe((await remove.boundingBox()).height);
  expect(await directory.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Edit College: ' + college.name });
  await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeInViewport();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(edit).toBeFocused();
});
