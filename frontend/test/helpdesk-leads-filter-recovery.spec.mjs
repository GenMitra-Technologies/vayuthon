import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'fixture-helpdesk', email: 'helpdesk@example.test', fullName: 'Fixture Helpdesk', role: 'helpdesk', isSystemToken: true };
const lead = (id, name) => ({
  id, account_id: id, user_id: id, account_type: 'user', captain_name: name, team_name: 'No squad linked',
});

async function openLeads(page, respond) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/helpdesk/leads') return respond(route, url.searchParams);
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#helpdeskLeads');
}

const success = (route, leads, page = 1, total = leads.length) =>
  route.fulfill({ json: { success: true, leads, page, total } });
const unavailable = route => route.fulfill({
  status: 503, json: { success: false, error: 'Lead lookup temporarily unavailable.' },
});

test('a failed new Helpdesk filter hides previous results and retries the applied search', async ({ page }) => {
  let filteredReads = 0;
  const release = Promise.withResolvers();
  await openLeads(page, async (route, params) => {
    if (!params.has('q')) return success(route, [lead('alpha', 'Fixture Alpha')], 1, 20);
    expect(params.get('q')).toBe('Beta');
    expect(params.get('page')).toBe('1');
    if (++filteredReads === 1) {
      await release.promise;
      return unavailable(route);
    }
    return success(route, [lead('beta', 'Fixture Beta')]);
  });
  const alpha = page.getByRole('row', { name: /Fixture Alpha/ });
  await expect(alpha).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Lead list pages' })).toBeVisible();

  const input = page.getByRole('textbox', { name: 'Search leads' });
  await input.fill('Beta');
  try {
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(alpha).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Lead list pages' })).toHaveCount(0);
  } finally {
    release.resolve();
  }
  await expect(page.getByText('Lead lookup temporarily unavailable.')).toBeVisible();
  await input.fill('Not applied');
  await page.getByRole('button', { name: 'Retry loading leads' }).click();
  await expect(page.getByRole('row', { name: /Fixture Beta/ })).toBeVisible();
  await expect(page.getByText('Lead lookup temporarily unavailable.')).toHaveCount(0);
  expect(filteredReads).toBe(2);
});

test('retrying a failed Helpdesk pagination request keeps the requested page', async ({ page }) => {
  let pageTwoReads = 0;
  await openLeads(page, (route, params) => {
    if (params.get('page') === '1') return success(route, [lead('first', 'Fixture First Page')], 1, 20);
    expect(params.get('page')).toBe('2');
    if (++pageTwoReads === 1) return unavailable(route);
    return success(route, [lead('second', 'Fixture Second Page')], 2, 20);
  });
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Lead lookup temporarily unavailable.')).toBeVisible();
  await expect(page.getByRole('row', { name: /Fixture First Page/ })).toBeVisible();
  await page.getByRole('button', { name: 'Retry loading leads' }).click();
  await expect(page.getByRole('row', { name: /Fixture Second Page/ })).toBeVisible();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  expect(pageTwoReads).toBe(2);
});

test('registration stage filters follow-ups without changing the contact stage', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  const squad = (id, name, registration_stage) => ({
    id, account_id: id, account_type: 'squad', captain_name: name, team_name: id,
    status: 'pending_payment', registration_stage, lead: { stage: 'contacted' },
  });
  const rows = [squad('saved', 'Saved Captain', 'squad_created'), squad('started', 'Started Captain', 'payment_pending')];
  await openLeads(page, (route, params) => {
    const stage = params.get('registrationStage');
    expect(params.get('page')).toBe('1');
    return success(route, stage ? rows.filter(row => row.registration_stage === stage) : rows);
  });
  const saved = page.getByRole('row', { name: /Saved Captain.*Squad Created.*Contacted/ });
  const started = page.getByRole('row', { name: /Started Captain.*Payment Pending.*Contacted/ });
  await expect(saved).toBeVisible();
  await expect(started).toBeVisible();

  const filter = page.getByRole('combobox', { name: 'Registration stage' });
  await filter.selectOption('squad_created');
  await expect(saved).toBeVisible();
  await expect(started).toHaveCount(0);
  await saved.click();
  const details = page.getByRole('dialog', { name: 'Lead account details' });
  await expect(details.locator('.helpdesk-pending-badge')).toHaveText('Squad Created');
  await expect(details.getByRole('combobox', { name: 'Follow-up status' })).toHaveValue('contacted');
  await details.getByRole('button', { name: 'Close lead details' }).click();
  await filter.selectOption('payment_pending');
  await expect(started).toBeVisible();
  await expect(saved).toHaveCount(0);
});
