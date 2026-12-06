import { expect, test } from '@playwright/test';

test('privacy editor waits for a successful read and separates a saved change from refresh failure', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'member', email: 'member@example.test', fullName: 'Test Member', role: 'participant', isSystemToken: true };
  let unavailable = true;
  let writes = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/privacy/consent') {
      if (route.request().method() === 'POST') {
        writes++;
        unavailable = true;
        return route.fulfill({ json: { success: true } });
      }
      if (unavailable) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, participant: null, consents: { event_processing: { granted: true } } } });
    }
    return route.fulfill({ json: { success: true, user, team: null } });
  });
  await page.goto(`${origin}/dashboard/#privacy`);
  const save = page.getByRole('button', { name: 'Save privacy choices' });
  await expect(page.getByText('Could not load your privacy choices. Try again before making changes.')).toBeVisible();
  await expect(save).toHaveCount(0);
  expect(writes).toBe(0);
  unavailable = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /use of my details to register me/ })).toBeChecked();
  await save.click();
  await expect(page.getByText('Your privacy choices have been saved.')).toBeVisible();
  await expect(page.getByText('Your changes were recorded, but the updated choices could not be loaded. Try again.')).toBeVisible();
  await expect(save).toHaveCount(0);
  expect(writes).toBe(1);
});
