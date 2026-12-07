import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'fixture-ops', email: 'ops@example.test', fullName: 'Operations Fixture', role: 'super_admin', isSystemToken: true };
const entries = Array.from({ length: 50 }, (_, i) => ({
  id: `fixture-${i}`, edition_slug: 'fixture-event', category: 'event_experience', rating: 4,
  message: 'Fixture feedback', name: null, email: null, status: 'new', internal_notes: '',
  created_at: '2026-12-01T00:00:00Z',
}));

test('feedback export reports changed totals rather than downloading a partial file', async ({ page }) => {
  let attempts = 0;
  let stable = false;
  let downloaded = 0;
  page.on('download', () => downloaded++);
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/feedback') {
      const pageNumber = Number(url.searchParams.get('page'));
      const exporting = url.searchParams.has('before');
      if (exporting) attempts++;
      return route.fulfill({ json: {
        success: true, enabled: false, page: pageNumber, pageSize: 50,
        total: pageNumber === 1 || stable ? 51 : 50,
        entries: pageNumber === 1 ? entries : stable ? [{ ...entries[0], id: 'fixture-last' }] : [],
        stats: { total: 51, average: 4, ratings: {} },
      } });
    }
    return route.fulfill({ json: { success: true, user } });
  });
  await page.goto(origin + '/dashboard/#admin/feedback');
  await page.getByRole('button', { name: 'Export matching CSV' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /feedback.*changed|export.*retry/i })).toBeVisible();
  expect(attempts).toBe(2);
  expect(downloaded).toBe(0);
  await expect(page.getByText('Exported 50 matching responses.', { exact: true })).toHaveCount(0);
  stable = true;
  const complete = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export matching CSV' }).click();
  await complete;
  await expect(page.getByText('Exported 51 matching responses.', { exact: true })).toBeVisible();
  expect(attempts).toBe(4);
});
