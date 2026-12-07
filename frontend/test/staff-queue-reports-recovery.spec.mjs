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

test('visitor collection totals must be complete before showing zero values', async ({ page }) => {
  let ready = false;
  await dashboard(page, 'onboarder', 'onboarderCollections', (route, path) => {
    if (path === '/api/onboarder/visitors') return ok(route, ready
      ? { summary: { totalVisitors: 2, paidVisitors: 1, cashAmount: 0, upiAmount: 99, totalCollected: 99 } }
      : { summary: { totalVisitors: 2 } });
  });
  await expect(page.getByText(/Visitor collection totals are incomplete/)).toBeVisible();
  await expect(page.getByText('₹0', { exact: true })).toHaveCount(0);
  ready = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('₹0', { exact: true })).toHaveCount(1);
  await expect(page.getByText('₹99', { exact: true })).toHaveCount(2);
});

test('a missing visitor register is not an empty list', async ({ page }) => {
  let ready = false;
  await dashboard(page, 'onboarder', 'onboarderVisitorList', (route, path) => {
    if (path === '/api/onboarder/visitors') return ok(route, ready ? { visitors: [] } : {});
  });
  await expect(page.getByText(/visitor register is incomplete/)).toBeVisible();
  await expect(page.getByText('No visitors have been recorded yet.')).toHaveCount(0);
  ready = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No visitors have been recorded yet.')).toBeVisible();
});

test('a mentor resolution keeps its draft on failure and confirms a save despite a failed refresh', async ({ page }) => {
  const ticket = { id: 'fixture-ticket', title: 'Fixture hardware request', description: 'A device needs guidance.',
    domain: 'hardware', urgency: 'medium', status: 'claimed', claimed_by: userId, created_at: '2026-12-07T00:00:00Z' };
  let releaseSave;
  const payloads = [];
  const note = 'Reviewed the connection and documented the issue.';
  await dashboard(page, 'mentor', 'mentorTickets', (route, path) => {
    if (path === '/api/mentor/teams') return ok(route, { teams: [] });
    if (path === '/api/mentor/tickets') return payloads.length >= 2 ? unavailable(route) : ok(route, { tickets: [ticket] });
    if (path === '/api/mentor/tickets/fixture-ticket/resolve') {
      payloads.push(route.request().postDataJSON());
      if (payloads.length === 1) return new Promise(resolve => { releaseSave = resolve; }).then(() => unavailable(route));
      return ok(route, { ticket: { ...ticket, status: 'resolved', resolution_notes: note } });
    }
  });
  await page.getByRole('button', { name: /Mark Resolved/ }).click();
  const editor = page.getByPlaceholder(/Detail the technical fix/);
  await editor.fill(note);
  await page.getByRole('button', { name: 'Save & Complete Ticket' }).click();
  await expect.poll(() => typeof releaseSave).toBe('function');
  await expect(editor).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  releaseSave();
  await expect(page.getByText('Temporary failure.')).toBeVisible();
  await expect(editor).toBeEnabled();
  await expect(editor).toHaveValue(note);
  await page.getByRole('button', { name: 'Save & Complete Ticket' }).click();
  await expect(page.getByText('Request resolved.')).toBeVisible();
  await expect(page.getByText(/Could not refresh help requests/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry help requests' })).toBeEnabled();
  expect(payloads).toEqual([{ resolutionNotes: note }, { resolutionNotes: note }]);
});
