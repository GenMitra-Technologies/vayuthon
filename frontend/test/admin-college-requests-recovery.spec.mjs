import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const endpoint = '/api/admin/college-contact-requests';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const first = { id: 'req-1', status: 'pending', proposed_fields: { collegeName: 'First Test College' } };
const second = { id: 'req-2', status: 'pending', proposed_fields: { collegeName: 'Second Test College' } };

async function openQueue(page, handle) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === endpoint || url.pathname.startsWith(endpoint + '/')) return handle(route, url);
    return route.fulfill({ json: { success: true, user, colleges: [] } });
  });
  await page.goto(origin + '/dashboard/#admin/colleges');
  await page.getByRole('tab', { name: /Contact & SPOC Requests/ }).click();
  return page.getByRole('region', { name: 'College Contact Change Requests' });
}

test('contact request queue distinguishes an invalid list from an empty queue', async ({ page }) => {
  let broken = true;
  const queue = await openQueue(page, route => route.fulfill({
    json: { success: true, requests: broken ? [{ ...first, proposed_fields: { collegeId: 123 } }] : [] },
  }));
  await expect(queue.getByRole('alert')).toContainText('Couldn’t refresh contact change requests');
  await expect(queue.getByText('Pending count unavailable')).toBeVisible();
  await expect(queue.getByText('No contact change requests found.')).toHaveCount(0);
  broken = false;
  await queue.getByRole('button', { name: 'Retry requests' }).click();
  await expect(queue.getByText('No contact change requests found.')).toBeVisible();
});

test('confirmed contact review stays acknowledged when refresh fails, and retry only reads', async ({ page }) => {
  let approved = false;
  let recover = false;
  let writes = 0;
  let releaseReview;
  const gate = new Promise(resolve => { releaseReview = resolve; });
  const queue = await openQueue(page, async route => {
    if (route.request().method() === 'PATCH') {
      writes++;
      expect(route.request().postDataJSON()).toEqual({ status: 'approved' });
      await gate;
      approved = true;
      return route.fulfill({ json: { success: true, request: { ...first, status: 'approved' } } });
    }
    if (approved && !recover) return route.fulfill({ status: 503, json: { success: false } });
    return route.fulfill({ json: { success: true, requests: [approved ? { ...first, status: 'approved' } : first, second] } });
  });
  const firstCard = queue.getByRole('article').filter({ hasText: 'First Test College' });
  const secondCard = queue.getByRole('article').filter({ hasText: 'Second Test College' });
  const approve = /approve contact update/i;
  await firstCard.getByRole('button', { name: approve }).click();
  try {
    await expect(secondCard.getByRole('button', { name: approve })).toBeDisabled();
    await expect(queue.getByTitle('Refresh requests')).toBeDisabled();
  } finally {
    releaseReview();
  }
  await expect(queue.getByRole('status')).toHaveText('Contact update approved.');
  await expect(queue.getByRole('alert')).toContainText('Couldn’t refresh');
  await expect(firstCard.getByText('approved', { exact: true })).toBeVisible();
  await expect(secondCard.getByRole('button', { name: approve })).toBeDisabled();
  recover = true;
  await queue.getByRole('button', { name: 'Retry requests' }).click();
  await expect(secondCard.getByRole('button', { name: approve })).toBeEnabled();
  expect(writes).toBe(1);
});
