import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

async function open(page, role, view, { impersonation, isSystemToken } = {}) {
  const user = { id: 'fixture-account', email: 'fixture@example.invalid', fullName: 'Fixture User',
    role, roles: [role], profileComplete: true, impersonation, isSystemToken, isAdminImpersonation: Boolean(impersonation) };
  const hits = [];
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'fixture-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    if (user.impersonation) localStorage.setItem('vayuthon_admin_identity', JSON.stringify({ token: 'admin-session', user: { ...user, impersonation: null } }));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    hits.push(url.pathname);
    if (url.pathname === '/api/admin/showcase') return route.fulfill({
      json: { success: true, settings: { enabled: false, mode: 'live', audience: 'super_admin', revision: 0 },
        records: [], audit: [], plans: [], counts: { live: 35, showcase: 0 } },
    });
    if (url.pathname.startsWith('/api/showcase/presentation')) return route.fulfill({
      status: 403, json: { success: false, error: 'You do not have access to this presentation.' },
    });
    if (url.pathname === '/api/admin/registrations') return route.fulfill({ json: {
      success: true, teams: [], summary: { totalSquads: 0, totalBuilders: 0, hardwareHybridCount: 0, softwareCount: 0, confirmedCount: 0 },
    } });
    return route.fulfill({ json: { success: true, user, teams: [], users: [], totalUsers: 0 } });
  });
  await page.goto(origin + '/dashboard/#admin/' + view);
  return hits;
}

test('only a signed-in Super Admin sees Showcase Management under Advanced Settings', async ({ page }) => {
  const hits = await open(page, 'super_admin', 'showcaseManagement');
  await expect(page.getByRole('heading', { name: 'Showcase Management', exact: true })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(nav.getByText('Advanced Settings', { exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Showcase Management', exact: true })).toBeVisible();
  await expect.poll(() => hits.includes('/api/admin/showcase')).toBe(true);
  expect(hits).not.toContain('/api/admin/registrations');
});

test('ordinary admin direct navigation cannot load management controls', async ({ page }) => {
  const hits = await open(page, 'admin', 'showcaseManagement');
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(nav.getByRole('button', { name: 'Overview', exact: true })).toBeVisible();
  await expect(nav.getByText('Advanced Settings', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Showcase Management', exact: true })).toHaveCount(0);
  await expect.poll(() => hits.includes('/api/admin/registrations')).toBe(true);
  expect(hits).not.toContain('/api/admin/showcase');
});

test('presentation-only navigation never opens the operations registration endpoint', async ({ page }) => {
  const hits = await open(page, 'admin', 'showcasePresentation');
  await expect(page.getByText('You do not have access to this presentation.')).toBeVisible();
  expect(hits).toContain('/api/showcase/presentation');
  expect(hits).not.toContain('/api/admin/registrations');
  expect(hits).not.toContain('/api/admin/showcase');
});

test('a system token cannot open Showcase Management from the dashboard', async ({ page }) => {
  const hits = await open(page, 'super_admin', 'showcaseManagement', { isSystemToken: true });
  await expect(page.getByRole('alert').filter({ hasText: 'requires a signed-in Super Admin' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspace navigation' }).getByText('Advanced Settings', { exact: true })).toHaveCount(0);
  expect(hits).not.toContain('/api/admin/showcase');
});


test('unavailable presentation access leaves live overview on its existing route', async ({ page }) => {
  const hits = await open(page, 'super_admin', 'dashboard');
  await expect.poll(() => hits.includes('/api/showcase/presentation/dashboard-squads')).toBe(true);
  await expect.poll(() => hits.includes('/api/admin/registrations')).toBe(true);
  await expect(page).toHaveURL(/#admin$/);
  await expect(page.getByRole('navigation', { name: 'Workspace navigation' })
    .getByRole('button', { name: 'Showcase Presentation', exact: true })).toHaveCount(0);
  expect(hits.filter(path => path.startsWith('/api/showcase/presentation'))).toEqual(['/api/showcase/presentation/dashboard-squads']);
  expect(hits).not.toContain('/api/admin/showcase');
});
