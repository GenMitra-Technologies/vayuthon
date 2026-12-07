import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const ok = (route, fields = {}) => route.fulfill({ json: { success: true, ...fields } });
const unavailable = route => route.fulfill({ status: 503, json: { success: false, error: 'Operations list temporarily unavailable.' } });
const initialAssignments = [
  { id: 'one', assignment_type: 'zone', status: 'assigned', zone: 'Zone A' },
  { id: 'two', assignment_type: 'shift', status: 'assigned', zone: 'Zone B' },
];

async function openDesk(page, hash, reply) {
  const user = { id: 'fixture-coordinator', email: 'coord@example.test', fullName: 'Fixture Coordinator', role: 'coordinator', profileComplete: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return ok(route, { user });
    if (url.pathname === '/api/coordinator/capabilities') return ok(route, { capabilities: { canManageOperations: true, canManageContent: true } });
    if (url.pathname.startsWith('/api/')) return reply(route, url.pathname) || ok(route);
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#' + hash);
}

test('coordinator task saves stay visible when refresh fails and cannot overlap', async ({ page }) => {
  const requests = [];
  let completeSave;
  let reads = 0;
  const saved = { ...initialAssignments[0], status: 'done' };
  await openDesk(page, 'coordinatorTasks', (route, path) => {
    if (path === '/api/coordinator/assignments') {
      if (++reads === 2) return unavailable(route);
      return ok(route, { assignments: [reads === 1 ? initialAssignments[0] : saved, initialAssignments[1]] });
    }
    if (path === '/api/coordinator/assignments/one') {
      requests.push(route.request().postDataJSON());
      return new Promise(resolve => { completeSave = resolve; }).then(() => ok(route, { assignment: saved }));
    }
  });
  const first = page.getByRole('combobox', { name: 'Task status' }).first();
  const second = page.getByRole('combobox', { name: 'Task status' }).last();
  await first.selectOption('done');
  await expect.poll(() => requests.length).toBe(1);
  await expect(second).toBeDisabled();
  completeSave();
  await expect(page.getByText('Task status saved.')).toBeVisible();
  await expect(page.getByText('Operations list temporarily unavailable.')).toBeVisible();
  await expect(first).toHaveValue('done');
  await expect(second).toBeDisabled();
  await page.getByRole('button', { name: 'Retry loading' }).click();
  await expect(second).toBeEnabled();
  await expect(first).toHaveValue('done');
  expect(requests).toEqual([{ status: 'done' }]);
});

test('a coordinator incident is acknowledged even if reloading the list fails', async ({ page }) => {
  const record = { id: 'fixture-incident', title: 'Power issue at the desk', description: 'A socket stopped working.', zone: 'Registration', severity: 'medium', status: 'open' };
  let finishPost;
  let reads = 0;
  await openDesk(page, 'coordinatorIncidents', (route, path) => {
    if (path !== '/api/coordinator/incidents') return;
    if (route.request().method() === 'POST') {
      return new Promise(resolve => { finishPost = resolve; }).then(() => ok(route, { incident: record }));
    }
    return ++reads === 1 ? ok(route, { incidents: [] }) : unavailable(route);
  });
  await page.getByRole('button', { name: 'Report incident' }).click();
  const dialog = page.getByRole('dialog');
  const title = dialog.getByRole('textbox', { name: 'Incident title' });
  await title.fill(record.title);
  await dialog.getByRole('textbox', { name: 'What happened?' }).fill(record.description);
  await dialog.getByRole('button', { name: 'Report incident' }).click();
  await expect.poll(() => typeof finishPost).toBe('function');
  await expect(title).toBeDisabled();
  finishPost();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Incident reported.')).toBeVisible();
  await expect(page.getByText(record.title)).toBeVisible();
  await expect(page.getByText('Operations list temporarily unavailable.')).toBeVisible();
});

test('malformed coordinator overview is retryable without showing zero totals', async ({ page }) => {
  let reads = 0;
  await openDesk(page, 'coordinator', (route, path) => {
    if (path === '/api/coordinator/overview') {
      const common = { incidents: [], assignments: [] };
      return ++reads === 1 ? ok(route, common) : ok(route, { ...common, counts: { squads: 12, builders: 45, verifiedVisitors: 8 } });
    }
  });
  await expect(page.getByText('Coordinator operations returned incomplete data.')).toBeVisible();
  await expect(page.getByText('Verified visitors', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry loading' }).click();
  await expect(page.getByText('Verified visitors', { exact: true })).toBeVisible();
  await expect(page.getByText('45', { exact: true })).toBeVisible();
});

test('coordinator content ignores older category results and retries only the active list', async ({ page }) => {
  let releaseAnnouncements;
  let rulesReady = false;
  let scheduleSaves = 0;
  let finishPublish;
  await openDesk(page, 'coordinatorContent', (route, path) => {
    if (path === '/api/coordinator/content/announcements') {
      return new Promise(resolve => { releaseAnnouncements = resolve; }).then(() =>
        ok(route, { items: [{ id: 'old', message: 'Old announcement', is_active: true }] }).catch(() => {}));
    }
    if (path === '/api/coordinator/content/rules') {
      return rulesReady ? ok(route, { items: [{ id: 'rule', title: 'Fixture rule', is_active: true }] }) : unavailable(route);
    }
    if (path === '/api/coordinator/content/schedule') return ok(route, { items: [{ id: 'event', title: 'Opening session', is_active: false }] });
    if (path === '/api/coordinator/content/schedule/event') {
      scheduleSaves++;
      return new Promise(resolve => { finishPublish = resolve; }).then(() => ok(route, { item: { is_active: true } }));
    }
  });
  await expect.poll(() => typeof releaseAnnouncements).toBe('function');
  await page.getByRole('tab', { name: 'Rules' }).click();
  await expect(page.getByText('Operations list temporarily unavailable.')).toBeVisible();
  await expect(page.getByText('No rules items.')).toHaveCount(0);
  rulesReady = true;
  await page.getByRole('button', { name: 'Retry loading content' }).click();
  await expect(page.getByText('Fixture rule')).toBeVisible();
  releaseAnnouncements();
  await page.getByRole('tab', { name: 'Schedule' }).click();
  await expect(page.getByText(/Opening session/)).toBeVisible();
  await expect(page.getByText('Old announcement')).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect.poll(() => scheduleSaves).toBe(1);
  await expect(page.getByRole('tab', { name: 'Rules' })).toBeDisabled();
  finishPublish();
  await expect(page.getByText('Item published.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unpublish' })).toBeEnabled();
});

test.describe('event time on overseas devices', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('the assigned shift is shown in India time', async ({ page }) => {
    await openDesk(page, 'coordinatorTasks', (route, path) => {
      if (path === '/api/coordinator/assignments') return ok(route, { assignments: [{
        ...initialAssignments[0], shift_start: '2026-12-19T03:30:00Z', shift_end: '2026-12-19T07:30:00Z',
      }] });
    });
    await expect(page.getByText(/19 Dec 2026.*09:00 IST.*13:00 IST/)).toBeVisible();
  });
});
