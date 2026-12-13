import { expect, test } from '@playwright/test';

const origin = process.env.SHOWCASE_TEST_ORIGIN || 'http://127.0.0.1:4321';
const user = { id: 'super-admin-test', email: 'admin@showcase.invalid', fullName: 'Fixture Super Admin',
  role: 'super_admin', roles: ['super_admin'], profileComplete: true };
const registeredAt = '2026-12-10T08:30:00.000Z';
const plan = { id: 'team_pass_meals', name: 'Team Pass + Meals', price: 1199, mealsIncluded: true, spotSurcharge: 299 };
const live = { id: 'LIVE-A100', squadId: 'LIVE-A100', teamName: 'Genuine fixture', registeredAt,
  status: 'confirmed', institution: 'Live fixture institute', track: 'software', problemStatement: 'Genuine problem', teamSize: 3 };
const input = { squadId: 'SHOWCASE-TRIAL', teamName: 'Fictional squad', registeredAt, status: 'confirmed',
  institution: 'Sample institute', track: 'hybrid', problemStatement: 'Can we simulate campus accessibility?',
  projectTitle: 'Access Map', projectDescription: 'A sample project.', members: [{ name: 'Fictional Captain', role: 'captain', completed: true }],
  registrationKind: 'spot', planId: plan.id, paymentStatus: 'paid', paymentDate: registeredAt, accommodation: { status: 'not_applied' } };
function normalized(record) {
  return {
    ...record, members: record.members.map(member => ({ ...member, email: 'captain@showcase.invalid', mobile: '0000012345' })),
    accommodation: record.accommodation ?? { status: 'not_applied' },
    payment: { planName: plan.name, baseFee: plan.price, surcharge: record.registrationKind === 'spot' ? plan.spotSurcharge : 0,
      total: plan.price + (record.registrationKind === 'spot' ? plan.spotSurcharge : 0), currency: 'INR',
      status: record.paymentStatus, reference: record.paymentStatus === 'paid' ? 'SIM-PAY-SHOWCASE-TRIAL' : null,
      date: record.paymentDate ?? null, mealsEligible: record.paymentStatus === 'paid' },
    sampleInvoice: record.paymentStatus === 'paid' ? { label: 'Sample invoice — simulation only', reference: 'SIM-INVOICE-SHOWCASE-TRIAL',
      date: record.paymentDate, lines: [{ label: plan.name, amount: plan.price }, { label: 'Spot surcharge', amount: plan.spotSurcharge }],
      total: plan.price + plan.spotSurcharge, currency: 'INR' } : null,
    timeline: [{ label: 'Registration created', at: record.registeredAt }],
  };
}
const simulation = { id: input.squadId, squadId: input.squadId, teamName: input.teamName, registeredAt, status: input.status,
  institution: input.institution, track: input.track, problemStatement: input.problemStatement, teamSize: 1 };

async function boot(page, view, fixture) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'session-fixture');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  const requests = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    requests.push(url.pathname);
    if (await fixture(route, url)) return;
    return route.fulfill({ json: { success: true, user, teams: [], users: [], totalUsers: 0 } });
  });
  await page.goto(origin + '/dashboard/#admin/' + view);
  return requests;
}

test('Super Admin can create, preview, edit, import and delete isolated records on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 });
  let settings = { enabled: false, mode: 'live', audience: 'super_admin', revision: 0 };
  const records = [];
  const audit = [];
  const changes = [];
  const requests = await boot(page, 'showcaseManagement', async (route, url) => {
    if (url.pathname !== '/api/admin/showcase') return false;
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { settings, records, audit, plans: [plan], teamLimits: { min: 1, max: 5 },
        counts: { live: 35, liveConfirmed: 34, showcase: records.length, showcaseConfirmed: records.filter(entry => entry.record.status === 'confirmed').length } } });
      return true;
    }
    const command = route.request().postDataJSON();
    changes.push(command);
    const entry = records.find(row => row.id === command.payload.id);
    if (command.action === 'save') {
      if (entry) Object.assign(entry, { record: normalized(command.payload.record), revision: entry.revision + 1 });
      else records.push({ id: 'sample-1', revision: 1, record: normalized(command.payload.record) });
    }
    if (command.action === 'settings') {
      const { expectedRevision, ...values } = command.payload;
      settings = { ...values, revision: expectedRevision + 1 };
    }
    if (command.action === 'disable') settings = { ...settings, enabled: false, mode: 'live', revision: settings.revision + 1 };
    if (command.action === 'import') records.push(...command.payload.records.map(record => ({ id: record.squadId, revision: 1, record: normalized(record) })));
    if (command.action === 'delete') records.splice(records.indexOf(entry), 1);
    audit.unshift({ id: String(changes.length), actor: 'fixture actor', action: command.action, createdAt: registeredAt });
    await route.fulfill({ json: { success: true } });
    return true;
  });

  await expect(page.getByText('No showcase squads have been created.')).toBeVisible();
  await expect(page.getByText('Active mode:', { exact: false })).toContainText('Live Only');
  await page.getByLabel('Enable presentation mode').check();
  await page.getByLabel('Presentation access').selectOption('admin_staff');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Presentation settings saved.')).toBeVisible();
  expect(changes[0]).toEqual({ action: 'settings', payload: { enabled: true, mode: 'combined', audience: 'admin_staff', expectedRevision: 0 } });
  await page.getByRole('button', { name: 'Disable showcase now' }).click();
  await expect(page.getByText('Active mode:', { exact: false })).toContainText('Live Only');

  await page.getByRole('button', { name: 'Create showcase squad' }).click();
  let dialog = page.getByRole('dialog', { name: 'Create showcase squad' });
  await dialog.getByLabel('Squad name').fill('Fictional campus team');
  await dialog.getByLabel('Institution', { exact: true }).fill('Example institute');
  await dialog.getByLabel('Problem statement').fill('Test sustainable transport.');
  await dialog.getByLabel('Captain name').fill('Fictional Captain');
  await dialog.getByRole('button', { name: 'Save showcase squad' }).click();
  await expect(page.getByRole('button', { name: 'Preview Fictional campus team' })).toBeVisible();
  expect(changes.at(-1).payload.record.accommodation).toEqual({ status: 'not_applied' });

  await page.getByRole('button', { name: 'Preview Fictional campus team' }).click();
  dialog = page.getByRole('dialog', { name: 'Fictional campus team' });
  await expect(dialog.getByText('Not Applied', { exact: true })).toBeVisible();
  await expect(dialog.getByText('captain@showcase.invalid · 0000012345')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Edit Fictional campus team' }).click();
  dialog = page.getByRole('dialog', { name: 'Edit showcase squad' });
  await dialog.getByLabel('Squad name').fill('Fictional campus team edited');
  await dialog.getByRole('button', { name: 'Save showcase squad' }).click();
  await expect(page.getByRole('button', { name: 'Preview Fictional campus team edited' })).toBeVisible();
  expect(changes.at(-1).payload.expectedRevision).toBe(1);

  await page.getByRole('button', { name: 'Bulk import' }).click();
  dialog = page.getByRole('dialog', { name: 'Bulk import showcase squads' });
  await dialog.getByLabel('Squad records (JSON)').fill('{}');
  await dialog.getByRole('button', { name: 'Validate and import' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Supply an array');
  expect(changes.at(-1).action).toBe('save');
  await dialog.getByLabel('Squad records (JSON)').fill(JSON.stringify([input]));
  await dialog.getByRole('button', { name: 'Validate and import' }).click();
  await expect(page.getByRole('button', { name: 'Preview Fictional squad', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Preview Fictional squad', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Fictional squad', exact: true });
  await expect(dialog.getByRole('heading', { name: 'Sample invoice (simulation only)' })).toBeVisible();
  await expect(dialog.getByText('SIM-INVOICE-SHOWCASE-TRIAL')).toBeVisible();
  const overflows = await dialog.evaluate(element => element.scrollWidth > element.clientWidth + 2);
  expect(overflows).toBe(false);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();

  await page.getByRole('button', { name: 'Delete Fictional campus team edited' }).click();
  await page.getByRole('dialog', { name: 'Delete showcase squad?' }).getByRole('button', { name: 'Delete showcase squad' }).click();
  await expect(page.getByRole('button', { name: 'Preview Fictional campus team edited' })).toHaveCount(0);
  expect(changes.at(-1)).toEqual({ action: 'delete', payload: { id: 'sample-1', expectedRevision: 2 } });
  expect(requests).not.toContain('/api/admin/registrations');
});

test('directory discloses mixed sessions, respects filters and clears open details when disabled', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  let mode = 'combined';
  let revision = 5;
  const requests = await boot(page, 'showcasePresentation', async (route, url) => {
    const path = '/api/showcase/presentation';
    if (!url.pathname.startsWith(path)) return false;
    const session = { mode, revision, disclosure: mode === 'live' ? null : 'Example disclosure' };
    if (url.pathname === path + '/status') { await route.fulfill({ json: session }); return true; }
    if (url.pathname.startsWith(path + '/')) {
      const isLive = url.pathname.endsWith(live.id);
      await route.fulfill({ json: { ...session, record: isLive ? live : simulation, details: isLive ? undefined : normalized(input) } });
      return true;
    }
    const status = url.searchParams.get('status');
    const track = url.searchParams.get('track');
    const q = url.searchParams.get('q')?.toLowerCase();
    const source = mode === 'combined' ? [live, simulation] : mode === 'live' ? [live] : [simulation];
    const records = source.filter(row => (!status || row.status === status) && (!track || row.track === track) && (!q || row.teamName.toLowerCase().includes(q)));
    await route.fulfill({ json: { ...session, records, matched: records.length, total: source.length, page: 1, pageSize: 30 } });
    return true;
  });
  const list = page.getByRole('list', { name: 'Presentation squads' });
  await expect(list.getByText('Fictional squad')).toBeVisible();
  await expect(list.getByText('Genuine fixture')).toBeVisible();
  await expect(page.getByText('Demo · includes simulated data', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Track', exact: true }).selectOption('hybrid');
  await expect(list.getByText('Genuine fixture')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('searchbox', { name: 'Search squads' }).fill('genuine');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(list.getByText('Fictional squad')).toHaveCount(0);
  await page.getByRole('button', { name: 'View Genuine fixture' }).click();
  const genuine = page.getByRole('dialog', { name: 'Genuine fixture' });
  await expect(genuine.getByText('Personal and financial details', { exact: false })).toBeVisible();
  await genuine.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();

  mode = 'showcase'; revision++;
  await expect(list.getByText('Genuine fixture')).toHaveCount(0, { timeout: 8_000 });
  await expect(page.getByText('Showcase Only', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View Fictional squad' }).click();
  const dialog = page.getByRole('dialog', { name: 'Fictional squad' });
  await expect(dialog.getByText('Demo · includes simulated data', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Sample invoice (simulation only)' })).toBeVisible();
  mode = 'live'; revision++;
  await expect(dialog).toHaveCount(0, { timeout: 8_000 });
  await expect(list.getByText('Genuine fixture')).toBeVisible();
  await expect(list.getByText('Fictional squad')).toHaveCount(0);
  await expect(page.getByText('Demo · includes simulated data', { exact: true })).toHaveCount(0);
  expect(requests).not.toContain('/api/admin/registrations');
});

test('Super Admin retains the emergency off control if the workspace snapshot is unavailable', async ({ page }) => {
  let disabled = false;
  await boot(page, 'showcaseManagement', async (route, url) => {
    if (url.pathname !== '/api/admin/showcase') return false;
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ action: 'disable', payload: {} });
      disabled = true;
      await route.fulfill({ json: { success: true } });
    } else {
      await route.fulfill({ status: 503, json: { success: false, error: 'Unable to load showcase counts.' } });
    }
    return true;
  });
  await expect(page.getByRole('alert')).toContainText('Unable to load showcase counts.');
  await page.getByRole('button', { name: 'Disable showcase now' }).click();
  await expect(page.getByText('Showcase visibility disabled.', { exact: false })).toBeVisible();
  expect(disabled).toBe(true);
});

test('demo tabs share combined totals and read-only data, including on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const accounts = [
    { id: 'account-1', displayName: 'Captain registration', role: 'captain', createdAt: '2026-12-10' },
    { id: 'account-2', displayName: 'Fictional Cohort Builder', role: 'participant', createdAt: '2026-12-11' },
  ];
  const payments = [
    { id: 'payment-1', squadId: live.squadId, teamName: live.teamName, status: 'paid', amount: 499, currency: 'INR', paymentDate: '2026-12-10' },
    { id: 'payment-2', squadId: simulation.squadId, teamName: simulation.teamName, status: 'pending', amount: 1199, currency: 'INR', paymentDate: null },
  ];
  let allowed = true;
  const filters = [];
  const requests = await boot(page, 'showcasePresentation?tab=overview', async (route, url) => {
    const base = '/api/showcase/presentation';
    if (!url.pathname.startsWith(base)) return false;
    expect(route.request().method()).toBe('GET');
    if (!allowed) {
      await route.fulfill({ status: 403, json: { success: false, error: 'Presentation access was revoked.' } });
      return true;
    }
    const session = { mode: 'combined', disclosure: 'Demo', revision: 4 };
    const section = url.pathname.slice(base.length + 1);
    if (section === 'status') await route.fulfill({ json: session });
    else if (section === 'overview') await route.fulfill({
      json: { ...session, counts: { squads: 2, confirmed: 2, accounts: 2, payments: 2, paidPayments: 1, paidAmount: 499, currency: 'INR' } },
    });
    else {
      const source = section === 'accounts' ? accounts : section === 'payments' ? payments : [live, simulation];
      const role = url.searchParams.get('role');
      const status = url.searchParams.get('status');
      const records = source.filter(row => (!role || row.role === role) && (!status || row.status === status));
      filters.push({ section, role, status });
      await route.fulfill({ json: { ...session, records, page: 1, pageSize: 30, total: source.length, matched: records.length } });
    }
    return true;
  });

  const notice = page.getByText('Demo · includes simulated data', { exact: true });
  const nav = page.getByRole('navigation', { name: 'Presentation sections' });
  await expect(page.getByRole('heading', { name: 'Presentation overview' })).toBeVisible();
  await expect(page.getByText('Total squads', { exact: true })).toBeVisible();
  await expect(page.getByText('Not an official revenue total', { exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  await expect(notice).toBeVisible();

  await nav.getByRole('link', { name: 'Accounts' }).click();
  await expect(page).toHaveURL(/tab=accounts$/);
  const accountsList = page.getByRole('list', { name: 'Presentation accounts' });
  await expect(accountsList.getByText('Captain registration')).toBeVisible();
  await expect(accountsList.getByText('Fictional Cohort Builder')).toBeVisible();
  await expect(page.getByText('2 accounts in this view')).toBeVisible();
  await expect(notice).toBeVisible();
  await expect(accountsList.getByText(/IST|05:30/)).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Account role' }).selectOption('participant');
  await expect(accountsList.getByText('Captain registration')).toHaveCount(0);
  await expect(accountsList.getByText('Fictional Cohort Builder')).toBeVisible();
  expect(filters.at(-1)).toEqual({ section: 'accounts', role: 'participant', status: null });

  await nav.getByRole('link', { name: 'Payments' }).click();
  await expect(page).toHaveURL(/tab=payments$/);
  const paymentsList = page.getByRole('list', { name: 'Presentation payments' });
  await expect(paymentsList.getByText('Fictional squad', { exact: true })).toBeVisible();
  await expect(paymentsList.getByText('Genuine fixture', { exact: true })).toBeVisible();
  await expect(paymentsList.getByText(/IST|05:30/)).toHaveCount(0);
  await expect(page.getByText('2 payments in this view')).toBeVisible();
  await expect(notice).toBeVisible();
  await page.getByRole('combobox', { name: 'Payment status' }).selectOption('pending');
  await expect(paymentsList.getByText('Genuine fixture')).toHaveCount(0);
  await expect(paymentsList.getByText('Fictional squad')).toBeVisible();
  expect(filters.at(-1)).toEqual({ section: 'payments', role: null, status: 'pending' });
  expect(requests).not.toContain('/api/admin/registrations');
  expect(requests).not.toContain('/api/admin/showcase');

  await page.getByRole('link', { name: 'Back to live dashboard' }).click();
  await expect(page).toHaveURL(/#admin\/payments$/);
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Return to demo' })).toBeVisible();
  await page.goto(origin + '/dashboard/#admin/showcasePresentation?tab=payments');
  await expect(notice).toBeVisible();

  allowed = false;
  await expect(page.getByRole('alert').filter({ hasText: 'Presentation access was revoked.' })).toBeVisible({ timeout: 8_000 });
  await expect(paymentsList).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await nav.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Presentation access was revoked.' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to live dashboard' }).click();
  await expect(page).toHaveURL(/#admin$/);
  await expect.poll(() => requests.includes('/api/admin/registrations')).toBe(true);
  await expect(nav).toHaveCount(0);
});


const nativeSample = { ...simulation, plan: plan.id, paymentStatus: 'paid',
  simulatedAmountPaid: plan.price, members: [{ name: 'Fictional Captain', role: 'captain' }] };
const nativeGenuine = { ...live, publicId: live.squadId, createdAt: live.registeredAt, medium: live.track,
  plan: plan.id, participantCount: live.teamSize, captain: { name: 'Private fixture captain', email: 'private@example.invalid' } };

test('combined data keeps the original Overview cards and original Squads table', async ({ page }) => {
  let mode = 'combined';
  let revision = 8;
  const requests = await boot(page, 'squads', async (route, url) => {
    if (url.pathname === '/api/admin/registrations') {
      await route.fulfill({ json: { success: true, teams: [nativeGenuine], summary: {
        totalSquads: 41, totalBuilders: 123, hardwareHybridCount: 12, softwareCount: 29, confirmedCount: 38,
      } } });
      return true;
    }
    if (url.pathname !== '/api/showcase/presentation/dashboard-squads') return false;
    expect(route.request().method()).toBe('GET');
    await route.fulfill({ json: { mode, revision, disclosure: 'Demo', records: mode === 'live' ? [] : [nativeSample] } });
    return true;
  });
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  const notice = page.getByText('Demo · includes simulated data', { exact: true });
  const roster = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'ACTIONS' }) });
  await expect(roster.getByRole('row').filter({ hasText: 'Genuine fixture' })).toBeVisible();
  await expect(roster.getByRole('row').filter({ hasText: 'Fictional squad' })).toBeVisible();
  const planCounts = page.getByRole('region', { name: 'Registrations by plan' });
  await expect(planCounts.getByText('2 squads · 2 confirmed', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Presentation sections' })).toHaveCount(0);
  await expect(notice).toBeVisible();
  await expect(page.getByRole('button', { name: 'Squad actions' })).toHaveCount(0);

  await nav.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page).toHaveURL(/#admin$/);
  await expect(page.getByText('Needs attention', { exact: true })).toBeVisible();
  await expect(page.getByText('Recent Squad Registrations', { exact: true })).toBeVisible();
  await expect(page.getByText('42 squads registered (39 confirmed) →', { exact: true })).toBeVisible();
  await expect(page.getByText('Not an official revenue total')).toHaveCount(0);
  await expect(page.getByText('Private fixture captain')).toHaveCount(0);
  await expect(page.getByText('Fictional squad', { exact: true })).toBeVisible();

  await nav.getByRole('button', { name: 'Squads', exact: true }).click();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'View details for Fictional squad' }).click();
  await expect(page.getByText('Fictional Captain', { exact: true })).toBeVisible();
  await expect(page.getByText('Assign staff', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Manage seating' })).toHaveCount(0);
  mode = 'live'; revision++;
  await expect(notice).toHaveCount(0, { timeout: 8_000 });
  await expect(page.getByText('Fictional squad', { exact: true })).toHaveCount(0);
  await expect(roster.getByRole('row').filter({ hasText: 'Genuine fixture' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Squad actions' })).toBeVisible();
  await expect(planCounts.getByText('1 squad · 1 confirmed', { exact: true })).toBeVisible();
  expect(requests).not.toContain('/api/showcase/presentation/overview');
  expect(requests).not.toContain('/api/admin/showcase');
});

test('Showcase Only uses the original table without loading genuine records', async ({ page }) => {
  const requests = await boot(page, 'squads', async (route, url) => {
    if (url.pathname !== '/api/showcase/presentation/dashboard-squads') return false;
    await route.fulfill({ json: { mode: 'showcase', revision: 11, disclosure: 'Demo', records: [nativeSample] } });
    return true;
  });
  const notice = page.getByText('Demo · includes simulated data', { exact: true });
  await expect(notice).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Fictional squad' })).toBeVisible();
  const planCounts = page.getByRole('region', { name: 'Registrations by plan' });
  await expect(planCounts.getByText('0 squads · 0 confirmed', { exact: true })).toBeVisible();
  await expect(planCounts.getByText('1 squad · 1 confirmed', { exact: true })).toBeVisible();
  expect(requests).not.toContain('/api/admin/registrations');

  await page.getByRole('button', { name: 'Switch to live data' }).click();
  await expect(notice).toHaveCount(0);
  await expect.poll(() => requests.includes('/api/admin/registrations')).toBe(true);
  await page.getByRole('button', { name: 'Return to demo' }).click();
  await expect(notice).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Fictional squad' })).toBeVisible();
  expect(requests).not.toContain('/api/admin/showcase');
});
