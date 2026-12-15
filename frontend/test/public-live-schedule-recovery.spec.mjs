import { expect, test } from '@playwright/test';

const url = 'http://127.0.0.1:4321/live/';
const headers = { 'Access-Control-Allow-Origin': '*' };
const schedule = (title) => ({ success: true, schedule: [{ title, time_slot: '09:00 AM' }] });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/config/stream', route => route.fulfill({
    headers, json: { success: true, config: { live_stream_status: 'standby' } },
  }));
  await page.route('**/api/content/announcements', route => route.fulfill({
    headers, json: { success: true, announcements: [] },
  }));
});

test('the Live timetable can recover from an initial unavailable response', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/content/schedule*', route => {
    expect(new URL(route.request().url()).searchParams.get('live')).toBe('1');
    return route.fulfill(++attempts === 1
      ? { headers, status: 503, json: { success: false } }
      : { headers, json: schedule('Opening ceremony') });
  });
  await page.goto(url);
  await expect(page.getByText('Live schedule is temporarily unavailable.')).toBeVisible();
  const refresh = page.getByRole('button', { name: 'Refresh schedule' });
  await expect(refresh).toBeEnabled();
  await refresh.press('Enter');
  await expect.poll(() => attempts).toBe(2);
  await expect(page.getByText('Opening ceremony', { exact: true })).toBeVisible();
  await expect(page.getByText('Live schedule is temporarily unavailable.')).toBeHidden();
});

test('a failed refresh keeps the last confirmed schedule and a confirmed empty result clears it', async ({ page }) => {
  let attempts = 0;
  await page.route('**/api/content/schedule*', route => {
    attempts += 1;
    if (attempts === 1) return route.fulfill({ headers, json: schedule('Team check-in') });
    if (attempts === 2) return route.fulfill({ headers, status: 503, json: { success: false } });
    return route.fulfill({ headers, json: { success: true, schedule: [] } });
  });
  await page.goto(url);
  await expect(page.getByText('Team check-in', { exact: true })).toBeVisible();
  const refresh = page.getByRole('button', { name: 'Refresh schedule' });
  await expect(refresh).toBeVisible();
  await expect(refresh).toBeEnabled();
  await refresh.press('Enter');
  await expect(page.getByText('Showing the last confirmed schedule.')).toBeVisible();
  await expect(page.getByText('Team check-in', { exact: true })).toBeVisible();
  await expect(refresh).toBeEnabled();
  await refresh.press('Enter');
  await expect(page.getByText('No schedule items published yet.')).toBeVisible();
  await expect(page.getByText('Team check-in', { exact: true })).toBeHidden();
  await expect(page.getByText('Showing the last confirmed schedule.')).toBeHidden();
});
