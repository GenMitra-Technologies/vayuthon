import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

async function mockDashboard(page, respond, sessionUser = user) {
  await page.addInitScript((user) => {
    if (sessionStorage.getItem('test-session-seeded')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    sessionStorage.setItem('test-session-seeded', 'true');
  }, sessionUser);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return respond(route, url);
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('presentation refresh preserves the current ballot draft but does not carry it to the next squad', async ({ page }) => {
  const participant = { id: 'builder', email: 'builder@example.test', fullName: 'Test Builder', role: 'participant', profileComplete: true };
  const team = { id: 'own-team', teamName: 'Own Squad', status: 'confirmed' };
  const first = { id: '11111111-1111-4111-8111-111111111111', teamName: 'First Presenter' };
  const second = { id: '22222222-2222-4222-8222-222222222222', teamName: 'Second Presenter' };
  let presenting = first;
  let reads = 0;
  const votes = [];
  await page.clock.install();
  await mockDashboard(page, (route, url) => {
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user: participant });
    if (url.pathname === '/api/squad/overview') return reply({ team });
    if (url.pathname === '/api/squad/presentation/active') {
      reads++;
      return reply({ enabled: true, presenting, myRanking: presenting === first ? { scores: { overall: 6 }, totalScore: 6, feedback: 'Previously saved feedback' } : null });
    }
    if (url.pathname === '/api/squad/presentation/rank') {
      votes.push(route.request().postDataJSON());
      return reply({});
    }
    return reply({});
  }, participant);
  await page.goto(`${origin}/dashboard/#presentation`);
  const notes = page.getByPlaceholder(/What worked well/);
  await expect(notes).toHaveValue('Previously saved feedback');
  await notes.fill('Unsaved edits for the first squad');
  const before = reads;
  await page.clock.fastForward(5_100);
  await expect.poll(() => reads).toBeGreaterThan(before);
  await expect(notes).toHaveValue('Unsaved edits for the first squad');

  presenting = second;
  await page.clock.fastForward(5_100);
  await expect(page.getByText('Second Presenter', { exact: true })).toBeVisible();
  await expect(notes).toHaveValue('');
  await page.getByRole('button', { name: '7', exact: true }).click();
  await page.getByRole('button', { name: /Submit Confidential Ballot/ }).click();
  await expect.poll(() => votes.length).toBe(1);
  expect(votes[0]).toEqual({ presentingTeamId: second.id, scores: { overall: 7 } });
});

test('a live presentation read outage preserves the draft and offers a retry', async ({ page }) => {
  const participant = { id: 'builder', email: 'builder@example.test', fullName: 'Test Builder', role: 'participant', profileComplete: true };
  const team = { id: 'own-team', teamName: 'Own Squad', status: 'confirmed' };
  const presenting = { id: '11111111-1111-4111-8111-111111111111', teamName: 'Fixture Presenter' };
  let unavailable = true;
  await page.clock.install();
  await mockDashboard(page, (route, url) => {
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return reply({ user: participant });
    if (url.pathname === '/api/squad/overview') return reply({ team });
    if (url.pathname === '/api/squad/presentation/active') {
      if (unavailable) return route.fulfill({ status: 500, json: { success: false } });
      return reply({ enabled: true, presenting, myRanking: { scores: { overall: 6 }, totalScore: 6, feedback: 'Saved' } });
    }
    if (url.pathname === '/api/squad/presentation/rank') throw new Error('Unexpected ballot write');
    return reply({});
  }, participant);
  await page.goto(`${origin}/dashboard/#presentation`);
  const retry = page.getByRole('button', { name: 'Retry live presentation' });
  await expect(retry).toBeVisible();
  await expect(page.getByText('STAGE STANDBY', { exact: true })).toHaveCount(0);
  unavailable = false;
  await retry.click();
  const notes = page.getByPlaceholder(/What worked well/);
  await expect(notes).toHaveValue('Saved');
  await notes.fill('My unsaved draft');

  unavailable = true;
  await page.clock.fastForward(5_100);
  await expect(retry).toBeVisible();
  await expect(page.getByRole('button', { name: /Confidential Ballot/ })).toHaveCount(0);
  unavailable = false;
  await retry.click();
  await expect(notes).toHaveValue('My unsaved draft');
  await expect(retry).toHaveCount(0);
});
