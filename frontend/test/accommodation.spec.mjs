import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('squad accommodation form and admin review show the same request status', async ({ page }) => {
  const captain = { id: 'captain', email: 'captain@example.test', fullName: 'Captain', role: 'captain', profileComplete: true };
  const admin = { ...captain, id: 'ops', role: 'super_admin', isSystemToken: true };
  const team = { id: 'stay-team', teamName: 'Outstation Squad', status: 'confirmed', participants: [], captain: { isMe: true } };
  const roster = [
    { id: 'roster-captain', name: 'Captain', isCaptain: true },
    { id: 'roster-traveller', name: 'Travelling teammate', isCaptain: false },
  ];
  let user = captain;
  let eligible = false;
  let request = null;
  let invalidAdminResponse = true;
  await page.addInitScript((captain) => {
    localStorage.setItem('vayuthon_token', 'test-token');
    if (!localStorage.getItem('vayuthon_user')) localStorage.setItem('vayuthon_user', JSON.stringify(captain));
  }, captain);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const reply = (data) => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (['/api/squad/overview', '/api/squad/team'].includes(url.pathname)) return reply({ team });
    if (url.pathname === '/api/squad/accommodation') {
      if (route.request().method() === 'POST') {
        expect(route.request().postDataJSON()).toEqual({
          origin: 'Hyderabad', memberIds: ['roster-traveller'], contactId: 'roster-traveller',
          arrivalWindow: '09_12', needs: 'Step-free access',
        });
        request = {
          team_id: team.id, origin: 'Hyderabad', places: 1, status: 'pending', teams: { team_name: team.teamName },
          details: { members: [roster[1]], contactName: roster[1].name, arrivalWindow: '09_12', needs: 'Step-free access' },
        };
      }
      return reply({ eligible, roster, request });
    }
    if (url.pathname === '/api/admin/accommodation') return reply({ requests: invalidAdminResponse ? {} : [request] });
    if (url.pathname === '/api/admin/accommodation/stay-team') {
      const { status, expectedStatus } = route.request().postDataJSON();
      expect(expectedStatus).toBe(request.status);
      request.status = status;
      return reply({ request });
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#accommodation');
  const squad = page.getByRole('region', { name: 'Accommodation' });
  await expect(squad).toContainText('Complete your squad payment');
  await expect(squad.getByRole('button', { name: 'Request accommodation' })).toHaveCount(0);

  eligible = true;
  await page.reload();
  const rosterGroup = squad.getByRole('group', { name: 'Members needing accommodation' });
  const city = squad.getByLabel('City travelling from');
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await city.boundingBox()).x).toBeGreaterThan((await rosterGroup.boundingBox()).x);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileRoster = await rosterGroup.boundingBox();
  expect((await city.boundingBox()).y).toBeGreaterThan(mobileRoster.y + mobileRoster.height);
  expect(await squad.evaluate((panel) => panel.scrollWidth)).toBeLessThanOrEqual(await squad.evaluate((panel) => panel.clientWidth));
  await city.fill('Hyderabad');
  await squad.getByRole('checkbox', { name: 'Travelling teammate' }).check();
  await expect(squad.getByText('1 place requested')).toBeVisible();
  await expect(squad.getByLabel('On-site contact')).toHaveValue('roster-captain');
  await squad.getByLabel('On-site contact').selectOption('roster-traveller');
  await squad.getByLabel('Expected arrival time').selectOption('09_12');
  await squad.getByLabel('Accessibility or rooming needs').fill('Step-free access');
  await squad.getByRole('button', { name: 'Request accommodation' }).click();
  await expect(squad).toContainText('Awaiting review');

  user = admin;
  await page.evaluate((admin) => localStorage.setItem('vayuthon_user', JSON.stringify(admin)), admin);
  await page.goto(origin + '/dashboard/#admin/accommodation');
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Unable to load accommodation requests' })).toBeVisible();
  invalidAdminResponse = false;
  await page.getByRole('button', { name: 'Refresh requests' }).click();
  await expect(page.getByText('Step-free access')).toBeVisible();
  await page.getByRole('button', { name: 'Put on hold' }).click();
  await expect(page.getByText('On hold', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();

  user = captain;
  await page.evaluate((captain) => localStorage.setItem('vayuthon_user', JSON.stringify(captain)), captain);
  await page.goto(origin + '/dashboard/#accommodation');
  await page.reload();
  await expect(squad).toContainText('Approved');
});
