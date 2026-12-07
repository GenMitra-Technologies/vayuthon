import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const item = { id: 'slot-1', title: 'Fixture Check-in', time_slot: '09:00 AM', day_number: 1, day_label: 'DAY 01', description: '', badge_text: '', badge_color: 'indigo', display_order: 1, is_active: true };

test('an unavailable schedule is not empty, and an unconfirmed deletion leaves the milestone intact', async ({ page }) => {
  let available = false;
  let writes = 0;
  let reads = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/schedule') {
      reads++;
      return available ? route.fulfill({ json: { success: true, schedule: [item] } })
        : route.fulfill({ status: 503, json: { success: false } });
    }
    if (url.pathname === '/api/admin/schedule/slot-1') {
      expect(route.request().method()).toBe('DELETE');
      writes++;
      return route.fulfill({ json: { success: false } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/schedule');
  const add = page.getByRole('button', { name: /Add Milestone/ });
  await expect(page.getByText('Couldn’t load the event schedule.')).toBeVisible();
  await expect(page.getByText('No milestones found for selected day filter.')).toHaveCount(0);
  await expect(add).toBeDisabled();
  available = true;
  await page.getByRole('button', { name: 'Retry schedule' }).click();
  await expect(page.getByText(item.title)).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Couldn’t confirm the milestone change.', { exact: false })).toBeVisible();
  await expect(page.getByText(item.title)).toBeVisible();
  await expect(page.getByText('Milestone deleted successfully.')).toHaveCount(0);
  expect(writes).toBe(1);
  expect(reads).toBe(3);
});
