import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const ok = (route, fields = {}) => route.fulfill({ json: { success: true, ...fields } });
const unavailable = route => route.fulfill({ status: 503, json: { success: false, error: 'Temporary failure.' } });
const userId = 'fixture-staff';

async function dashboard(page, role, hash, reply) {
  const user = { id: userId, email: 'staff@example.test', fullName: 'Fixture Staff', role, profileComplete: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route, { user });
    if (url.pathname.startsWith('/api/')) return reply(route, url.pathname) || ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
}



test('judge overview distinguishes missing status from a confirmed closed round', async ({ page }) => {
  let valid = false;
  await dashboard(page, 'judge', 'judge', (route, path) => {
    if (path === '/api/judge/teams') {
      return valid ? ok(route, { stageOpen: false, totalTeams: 0, teams: [] }) : ok(route, { totalTeams: 0, teams: [] });
    }
  });
  await expect(page.getByText('Couldn’t load judging status or the assigned table count.')).toBeVisible();
  await expect(page.getByText('ASSIGNED TABLES', { exact: true })).toHaveCount(0);
  await expect(page.getByText('ACTIVE NOW', { exact: true })).toHaveCount(0);
  valid = true;
  await page.getByRole('button', { name: 'Retry judging overview' }).click();
  await expect(page.getByText('ASSIGNED TABLES', { exact: true })).toBeVisible();
  await expect(page.getByText('NOT OPEN YET', { exact: true })).toBeVisible();
});

test('a bad queue refresh disables scoring without deleting an existing draft', async ({ page }) => {
  let releaseSummary;
  let valid = true;
  const teams = [{ id: 'test-team', teamName: 'Fixture Evaluation Team', problemStatement: 'Fixture project', medium: 'software',
    tableNumber: 'A1', roundId: 'test-round', roundKind: 'floor', roundStatus: 'open', status: 'confirmed' }];
  let writes = 0;
  await dashboard(page, 'judge', 'judgeQueue', (route, path) => {
    if (path === '/api/judge/teams') {
      if (new URL(route.request().url()).searchParams.has('summary')) {
        return new Promise(resolve => { releaseSummary = resolve; }).then(() =>
          ok(route, { stageOpen: true, totalTeams: 1, teams: [] }).catch(() => {}));
      }
      return ok(route, valid ? { stageOpen: true, totalTeams: 1, round: { kind: 'floor' }, teams }
        : { totalTeams: 1, teams });
    }
    if (path === '/api/judge/evaluate') {
      writes++;
      return unavailable(route);
    }
  });
  await page.getByRole('button', { name: 'Open scorecard for Fixture Evaluation Team' }).click();
  const note = page.getByRole('textbox', { name: 'Private notes' });
  await note.fill('Unsaved fixture draft.');
  valid = false;
  await page.getByRole('button', { name: 'Refresh queue' }).click();
  await expect(page.getByText(/Could not load the judging queue/)).toBeVisible();
  await expect.poll(() => typeof releaseSummary).toBe('function');
  releaseSummary();
  await expect(note).toHaveValue('Unsaved fixture draft.');
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  await expect(page.getByRole('progressbar', { name: 'Evaluation progress' })).toHaveCount(0);
  valid = true;
  await page.getByRole('button', { name: 'Refresh queue' }).click();
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  await expect(note).toHaveValue('Unsaved fixture draft.');
  expect(writes).toBe(0);
});
