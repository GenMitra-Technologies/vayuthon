import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const college = { id: 'college-1', name: 'Fixture Institute', status: 'approved', coordinatorName: 'Old Coordinator' };
const request = { id: 'request-1', status: 'pending', proposed_fields: { collegeName: college.name, coordinatorName: 'New Coordinator' } };

test('directory blocks stale edits after a contact approval until it can load current contacts', async ({ page }) => {
  let approved = false;
  let recover = false;
  let writes = 0;
  let release;
  const reviewGate = new Promise(resolve => { release = resolve; });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/colleges') {
      if (approved && !recover) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, colleges: [{ ...college, coordinatorName: approved ? 'New Coordinator' : college.coordinatorName }] } });
    }
    if (url.pathname === '/api/admin/college-contact-requests') {
      return route.fulfill({ json: { success: true, requests: [{ ...request, status: approved ? 'approved' : 'pending' }] } });
    }
    if (url.pathname === '/api/admin/college-contact-requests/request-1') {
      expect(route.request().method()).toBe('PATCH');
      writes++;
      await reviewGate;
      approved = true;
      return route.fulfill({ json: { success: true, request: { ...request, status: 'approved' } } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/colleges');
  const edit = page.getByRole('button', { name: 'Edit institution' });
  const directory = page.getByRole('tab', { name: /^Directory/ });
  await expect(edit).toBeVisible();
  await page.getByRole('tab', { name: /Contact & SPOC Requests/ }).click();
  await page.getByRole('button', { name: /Approve Contact Update/ }).click();
  try {
    await expect(directory).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByText('Contact update approved.', { exact: true })).toBeVisible();
  await directory.click();
  await expect(edit).toHaveCount(0);
  await expect(page.getByText('Couldn’t load colleges.', { exact: true })).toBeVisible();
  recover = true;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await edit.click();
  await expect(page.getByRole('dialog').getByPlaceholder('e.g. Dr. Ramesh Kumar')).toHaveValue('New Coordinator');
  expect(writes).toBe(1);
});
