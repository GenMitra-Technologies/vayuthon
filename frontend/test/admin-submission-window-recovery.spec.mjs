import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
test.use({ timezoneId: 'America/Los_Angeles' });
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const result = {
  success: true, squads: [],
  submissionStartAt: '2026-12-19T03:30:00.000Z',
  submissionDeadline: '2026-12-20T03:30:00.000Z',
  documentationSubmissionStartAt: '2026-12-18T03:30:00.000Z',
  documentationSubmissionDeadline: '2026-12-18T06:30:00.000Z',
};
async function openSettings(page, handle, view = '?tab=settings') {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const answer = handle(route, url.pathname);
    return answer ?? route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/submissions' + view);
}

test('submission settings cannot be saved from an unavailable window snapshot', async ({ page }) => {
  let available = false;
  await openSettings(page, (route, path) => path === '/api/admin/submissions'
    ? available ? route.fulfill({ json: result }) : route.fulfill({ status: 503, json: { success: false, error: 'Submission settings unavailable.' } })
    : undefined);
  await expect(page.getByRole('alert').filter({ hasText: /submission/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save Phase 1 window' })).toBeDisabled();
  const save = page.getByRole('button', { name: 'Save window', exact: true });
  await expect(save).toBeDisabled();
  available = true;
  await page.getByRole('button', { name: 'Retry submissions' }).click();
  await expect(save).toBeEnabled();
});

test('a confirmed Phase 1 save keeps the Phase 2 draft without requiring another read', async ({ page }) => {
  let writes = 0;
  let reads = 0;
  await openSettings(page, (route, path) => {
    if (path === '/api/admin/submissions') {
      reads++;
      return writes
        ? route.fulfill({ status: 503, json: { success: false, error: 'Submission list temporarily unavailable.' } })
        : route.fulfill({ json: result });
    }
    if (path === '/api/admin/config' && route.request().method() === 'PATCH') {
      writes++;
      expect(route.request().postDataJSON()).toMatchObject({
        documentation_submission_open_at: '2026-12-18T09:00',
        documentation_submission_deadline: '2026-12-18T13:00',
      });
      return route.fulfill({ json: { success: true, config: {
        submission_open_at: result.submissionStartAt,
        submission_deadline: result.submissionDeadline,
        documentation_submission_open_at: result.documentationSubmissionStartAt,
        documentation_submission_deadline: '2026-12-18T07:30:00.000Z',
      } } });
    }
  });
  const phaseTwo = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save window', exact: true }) });
  const phaseOne = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save Phase 1 window' }) });
  const draft = phaseTwo.getByLabel('End · IST');
  await expect(draft).toHaveValue('2026-12-20T09:00');
  await draft.fill('2026-12-20T11:00');
  await phaseOne.getByLabel('End · IST').fill('2026-12-18T13:00');
  await phaseOne.getByRole('button', { name: 'Save Phase 1 window' }).click();
  await expect(page.getByText('Phase 1 documentation window saved.', { exact: true })).toBeVisible();
  await expect(draft).toHaveValue('2026-12-20T11:00');
  expect(writes).toBe(1);
  expect(reads).toBe(1);
});

test('admin review follows saved windows without polling and keeps submitted records visible', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.clock.install({ time: new Date('2026-12-18T03:00:00Z') });
  let reads = 0;
  await openSettings(page, (route, path) => {
    if (path !== '/api/admin/submissions') return;
    reads++;
    return route.fulfill({ json: { ...result, squads: [
      { id: 'waiting', team_name: 'Waiting squad' },
      { id: 'submitted', team_name: 'Submitted squad', documentationSubmission: { documentation_url: 'https://example.test/docs' }, submission: { title: 'Saved deliverables' } },
    ] } });
  }, '');
  const schedule = page.getByRole('group', { name: 'Submission schedule' });
  const waiting = page.getByRole('article').filter({ hasText: 'Waiting squad' });
  await expect(schedule).toContainText('Phase 1 documentation · Upcoming');
  await expect(schedule).toContainText('18 Dec 2026, 9:00 am IST');
  await expect(waiting).toContainText('PHASE 1 NOT OPEN YET');
  await expect(waiting).not.toContainText('MISSING');
  await page.clock.fastForward(30 * 60_000);
  await expect(schedule).toContainText('Phase 1 documentation · Open');
  await expect(waiting).toContainText('PHASE 1 AWAITING SUBMISSION');
  await expect(waiting).toContainText('PHASE 2 NOT OPEN YET');
  await page.clock.fastForward(3 * 60 * 60_000);
  await expect(waiting).toContainText('PHASE 1 MISSING');
  await page.clock.fastForward(21 * 60 * 60_000);
  await expect(schedule).toContainText('Phase 2 project links · Open');
  await expect(waiting).toContainText('PHASE 2 AWAITING SUBMISSION');
  await page.clock.fastForward(24 * 60 * 60_000);
  await expect(schedule).toContainText('Phase 2 project links · Closed');
  await expect(waiting).toContainText('PHASE 2 MISSING');
  await expect(page.getByRole('link', { name: 'Open documentation' })).toBeVisible();
  await expect(page.getByText('Saved deliverables')).toBeVisible();
  expect(reads).toBe(1);
});

test('admin review distinguishes unscheduled phases and event closure', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T04:00:00Z'));
  let archived = false;
  await openSettings(page, (route, path) => path === '/api/admin/submissions'
    ? route.fulfill({ json: { ...result, documentationSubmissionStartAt: null, documentationSubmissionDeadline: null,
        eventStatus: archived ? 'ARCHIVED' : 'LIVE', squads: [{ id: 'waiting', team_name: 'Waiting squad' }] } })
    : undefined, '');
  const schedule = page.getByRole('group', { name: 'Submission schedule' });
  await expect(schedule).toContainText('Phase 1 documentation · Not scheduled');
  await expect(schedule).toContainText('Phase 2 project links · Open');
  archived = true;
  await page.getByRole('button', { name: 'Refresh list' }).click();
  await expect(schedule).toContainText('Phase 2 project links · Closed');
});
