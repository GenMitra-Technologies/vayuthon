import { expect, test } from '@playwright/test';

test('visitor verification accepts a full issued ID and does not show the previous visitor for a new lookup', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'fixture-volunteer', fullName: 'Fixture Volunteer', email: 'desk@example.test',
    role: 'volunteer', isSystemToken: true };
  const reads = [];
  const release = Promise.withResolvers();
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const reply = fields => route.fulfill({ json: { success: true, ...fields } });
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname.startsWith('/api/volunteer/visitors/')) {
      const id = url.pathname.split('/')[4];
      reads.push(id);
      if (id === 'VAYU26-VS-0123') return reply({ visitor: { public_id: id, full_name: 'Fixture First Visitor' } });
      await release.promise;
      return route.fulfill({ status: 503, json: { success: false, error: 'Visitor lookup temporarily unavailable.' } });
    }
    if (url.pathname.startsWith('/api/')) return reply({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/dashboard/#volunteerVisitors');
  const field = page.getByRole('textbox', { name: 'Visitor ID' });
  const verify = page.locator('form').getByRole('button', { name: 'Verify visitor' });
  await field.fill('VAYU26-VS-0123');
  await expect(field).toHaveValue('0123');
  await verify.click();
  const previous = page.getByText('Fixture First Visitor', { exact: true });
  await expect(previous).toBeVisible();
  await field.fill('bad-9');
  await verify.click();
  await expect(page.getByRole('alert')).toContainText('Enter the issued visitor ID');
  expect(reads).toEqual(['VAYU26-VS-0123']);
  await field.fill('7');
  await expect(previous).toHaveCount(0);
  try {
    await verify.click();
    await expect(field).toBeDisabled();
    await expect(previous).toHaveCount(0);
  } finally {
    release.resolve();
  }
  await expect(page.getByRole('alert')).toContainText('Visitor lookup temporarily unavailable.');
  expect(reads).toEqual(['VAYU26-VS-0123', 'VAYU26-VS-0007']);
});
