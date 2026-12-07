import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const identity = role => ({ id: 'fixture-user', email: 'ops@example.test', fullName: 'Fixture Operations', role, isSystemToken: role === 'super_admin', profileComplete: true });
const ok = (route, fields = {}) => route.fulfill({ json: { success: true, ...fields } });
const unavailable = route => route.fulfill({ status: 503, json: { success: false, error: 'Temporary outage.' } });
const overview = { enabled: false, published: false, config: { mode: 'single', scaleMax: 10 }, confirmedTeams: [] };

async function dashboard(page, role, hash, reply) {
  const user = identity(role);
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route, { user });
    if (url.pathname.startsWith('/api/')) return reply(route, url) || ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
}

test('polling does not overwrite an unsaved presentation scoring draft', async ({ page }) => {
  await page.clock.install();
  let reads = 0;
  const saves = [];
  await dashboard(page, 'super_admin', 'admin/presentation', (route, url) => {
    if (url.pathname === '/api/admin/presentation') { reads++; return ok(route, overview); }
    if (url.pathname === '/api/admin/stages') return ok(route, { stages: [] });
    if (url.pathname === '/api/admin/presentation/master-scoresheet') return ok(route, { masterSheet: [] });
    if (url.pathname === '/api/admin/presentation/config') {
      saves.push(route.request().postDataJSON());
      return unavailable(route);
    }
  });
  await page.getByRole('tab', { name: /Live Presenter & Audience Voting/ }).click();
  const enabled = page.getByRole('checkbox', { name: 'Enable Live Presentation Ranking' });
  const max = page.getByRole('spinbutton', { name: 'Rating scale maximum' });
  await enabled.check();
  await page.getByRole('button', { name: '1 to 20', exact: true }).click();
  await page.clock.runFor(6500);
  await expect.poll(() => reads).toBeGreaterThan(1);
  await expect(enabled).toBeChecked();
  await expect(max).toHaveValue('20');
  await page.getByRole('button', { name: /Save Ranking Configuration/ }).click();
  await expect(page.getByText(/Temporary outage/)).toBeVisible();
  expect(saves[0]).toMatchObject({ enabled: true, config: { scaleMax: 20 } });
  await expect(max).toHaveValue('20');
});

test('failed presentation loads cannot publish scores or export an empty substitute', async ({ page }) => {
  let overviewReady = false;
  let scoresReady = false;
  await dashboard(page, 'super_admin', 'admin/presentation', (route, url) => {
    if (url.pathname === '/api/admin/presentation') return overviewReady ? ok(route, overview) : unavailable(route);
    if (url.pathname === '/api/admin/stages') return ok(route, { stages: [] });
    if (url.pathname === '/api/admin/presentation/master-scoresheet') {
      return scoresReady ? ok(route, { masterSheet: [{ teamId: 'team', teamName: 'Fixture Squad' }] }) : unavailable(route);
    }
  });
  await expect(page.getByRole('heading', { name: 'Presentation controls unavailable' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Publish Final Scores/ })).toHaveCount(0);
  overviewReady = true;
  await page.getByRole('button', { name: 'Retry presentation controls' }).click();
  await page.getByRole('tab', { name: /Master Scoresheet/ }).click();
  await expect(page.getByText('Scoresheet could not be loaded.')).toBeVisible();
  const download = page.getByRole('button', { name: /Export Raw JSON/ });
  await expect(download).toBeDisabled();
  scoresReady = true;
  await page.getByRole('button', { name: 'Retry scoresheet' }).click();
  await expect(page.getByRole('row', { name: /Fixture Squad/ })).toBeVisible();
  await expect(download).toBeEnabled();
});

test('mentor ticket history distinguishes a failed read from an empty queue', async ({ page }) => {
  let available = false;
  await dashboard(page, 'participant', 'mentorTickets', (route, url) => {
    if (url.pathname === '/api/squad/overview') return ok(route, { team: { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed' } });
    if (url.pathname === '/api/squad/tickets') {
      return available ? ok(route, { tickets: [{ id: 'ticket', title: 'Fixture help request', domain: 'hardware',
        urgency: 'high', status: 'open', description: 'Need component advice', created_at: '2026-12-07T00:00:00Z' }] }) : unavailable(route);
    }
  });
  await expect(page.getByText('Could not load help requests.', { exact: false })).toBeVisible();
  await expect(page.getByText('No open help requests')).toHaveCount(0);
  available = true;
  await page.getByRole('button', { name: 'Retry help requests' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture help request' })).toBeVisible();
  await expect(page.getByText('Could not load help requests.', { exact: false })).toHaveCount(0);
});

test('a saved concern replaces an older status request and malformed history is retryable', async ({ page }) => {
  const report = {
    id: 'concern', title: 'Power strip is out', description: 'The strip stopped working during setup.',
    category: 'facility_power', severity: 'medium', status: 'open', created_at: '2026-12-07T00:00:00Z',
  };
  let reads = 0;
  let releaseOld;
  let finishSave;
  const requests = [];
  await dashboard(page, 'participant', 'complaints', (route, url) => {
    if (url.pathname === '/api/squad/overview') return ok(route, { team: { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed' } });
    if (url.pathname !== '/api/squad/complaints') return;
    if (route.request().method() === 'POST') {
      requests.push(route.request().postDataJSON());
      return new Promise(resolve => { finishSave = resolve; }).then(() => ok(route, { complaint: report }));
    }
    if (++reads === 1) return ok(route, { complaints: null });
    if (reads === 2) return new Promise(resolve => { releaseOld = resolve; }).then(() => ok(route, { complaints: [] }).catch(() => {}));
    return ok(route, { complaints: [report] });
  });
  await expect(page.getByText(/Unable to load squad concerns/)).toBeVisible();
  await expect(page.getByText(/haven’t reported any concerns/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh status' }).click();
  await expect.poll(() => typeof releaseOld).toBe('function');
  const summary = page.getByRole('textbox', { name: 'Summary' });
  await summary.fill(report.title);
  await page.getByRole('textbox', { name: 'Description' }).fill(report.description);
  await page.getByRole('button', { name: 'Submit concern' }).click();
  await expect.poll(() => requests.length).toBe(1);
  await expect(summary).toBeDisabled();
  finishSave();
  await expect(page.getByText(/Your concern has been logged/)).toBeVisible();
  await expect(page.getByRole('heading', { name: report.title })).toBeVisible();
  releaseOld();
  await expect(page.getByRole('heading', { name: report.title })).toBeVisible();
  await expect(summary).toBeEnabled();
});

test('a pending mentor request cannot discard edits and a failed send retains the draft', async ({ page }) => {
  let finishSend;
  await dashboard(page, 'participant', 'mentorTickets', (route, url) => {
    if (url.pathname === '/api/squad/overview') return ok(route, { team: { id: 'fixture-team', teamName: 'Fixture Squad', status: 'confirmed' } });
    if (url.pathname !== '/api/squad/tickets') return;
    if (route.request().method() === 'GET') return ok(route, { tickets: [] });
    return new Promise(resolve => { finishSend = resolve; }).then(() => unavailable(route));
  });
  await page.getByRole('button', { name: /Request a Mentor/ }).click();
  const location = page.getByPlaceholder('e.g. Table 12 or Lab 2');
  const summary = page.getByPlaceholder('e.g. Sensor not communicating with ESP32 board');
  const details = page.getByPlaceholder(/Share any error messages/);
  await location.fill('Table 12');
  await summary.fill('Sensor readings unavailable');
  await details.fill('The lights come on but the screen remains blank.');
  await page.locator('form').filter({ has: summary }).locator('button[type=submit]').click();
  await expect.poll(() => typeof finishSend).toBe('function');
  await expect(summary).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  finishSend();
  await expect(page.getByText('Temporary outage.')).toBeVisible();
  await expect(summary).toBeEnabled();
  await expect(summary).toHaveValue('Sensor readings unavailable');
  await expect(location).toHaveValue('Table 12');
});
