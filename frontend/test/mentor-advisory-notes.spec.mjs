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


test('advisory notes only confirm after saving, retain failed drafts, and survive reload', async ({ page }) => {
  const teamId = '11111111-1111-4111-8111-111111111111';
  const teams = [{ id: teamId, teamName: 'Fixture Team', problemStatement: 'Fixture Project', medium: 'software',
    status: 'confirmed', captainName: 'Fixture Captain', captainEmail: 'captain@example.test', participantCount: 0, participants: [] }];
  let saved = '';
  let allowRead = false;
  let finishFirstSave;
  let saveCount = 0;
  await dashboard(page, 'mentor', 'mentorTeams', (route, path) => {
    if (path === '/api/mentor/teams') return ok(route, { totalTeams: 1, teams });
    if (path === '/api/mentor/notes') return allowRead ? ok(route, { notes: saved ? [{ teamId, note: saved }] : [] }) : unavailable(route);
    if (path === `/api/mentor/notes/${teamId}`) {
      if (++saveCount === 1) return new Promise(resolve => { finishFirstSave = resolve; }).then(() => unavailable(route));
      ({ note: saved } = route.request().postDataJSON());
      return ok(route, { teamId, note: saved });
    }
  });
  await expect(page.getByText(/Private notes couldn’t be loaded/)).toBeVisible();
  const editor = page.getByRole('textbox', { name: 'Private note for Fixture Team' });
  await expect(editor).toBeDisabled();
  allowRead = true;
  await page.getByRole('button', { name: 'Retry notes' }).click();
  await expect(editor).toBeEnabled();
  const save = page.getByRole('button', { name: 'Save advisory note' });
  await expect(save).toBeDisabled();
  const draft = 'A private fixture note about the next session.';
  await editor.fill(draft);
  await save.click();
  await expect.poll(() => typeof finishFirstSave).toBe('function');
  await expect(editor).toBeDisabled();
  await expect(page.getByText('Private note saved.')).toHaveCount(0);
  finishFirstSave();
  await expect(page.getByText('Temporary failure.')).toBeVisible();
  await expect(editor).toHaveValue(draft);
  await save.click();
  await expect(page.getByText('Private note saved.')).toBeVisible();
  await page.reload();
  await expect(editor).toHaveValue(draft);
  await expect(save).toBeDisabled();
  await editor.clear();
  await page.getByRole('button', { name: 'Clear saved note' }).click();
  await expect(page.getByText('Private note cleared.')).toBeVisible();
  await page.reload();
  await expect(editor).toHaveValue('');
});


test('Coordinator roster does not request or expose mentor-private notes', async ({ page }) => {
  let notesRequests = 0;
  const teams = [{ id: '11111111-1111-4111-8111-111111111111', teamName: 'Coordinator Fixture Team', problemStatement: 'Fixture Project', medium: 'software', status: 'confirmed', captainName: 'Fixture Captain', captainEmail: 'captain@example.test', participantCount: 0, participants: [] }];
  await dashboard(page, 'coordinator', 'mentorTeams', (route, path) => {
    if (path === '/api/mentor/teams') return ok(route, { totalTeams: 1, teams });
    if (path.startsWith('/api/mentor/notes')) { notesRequests++; return route.fulfill({ status: 403, json: { success: false } }); }
  });
  await expect(page.getByText('Coordinator Fixture Team', { exact: true })).toBeVisible();
  await expect(page.getByText(/Private notes couldn’t be loaded/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry notes' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Private note for Coordinator Fixture Team' })).toHaveCount(0);
  expect(notesRequests).toBe(0);
});
