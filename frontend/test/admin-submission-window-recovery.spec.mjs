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
async function openSettings(page, handle) {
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
  await page.goto(origin + '/dashboard/#admin/submissions?tab=settings');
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
