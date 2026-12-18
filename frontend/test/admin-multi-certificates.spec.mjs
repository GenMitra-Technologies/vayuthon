import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'cert-admin', fullName: 'Certificate Admin', email: 'admin@example.test', role: 'admin', isSystemToken: true };

test('certificate issuance requires a preview and confirmation and preserves other types', async ({ page }) => {
  const writes = [];
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const request = route.request();
    const { pathname, origin: requestOrigin } = new URL(request.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (pathname === '/api/config') return reply({ config: { certificateTemplate: null } });
    if (pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
    if (pathname === '/api/admin/credentials/preview') {
      const { kind } = request.postDataJSON();
      return reply({ digest: kind, recipients: [
        { id: kind + '-one', certificateId: null, name: 'Fixture Builder', squad: 'Fixture Squad', award: kind, status: 'eligible' },
      ] });
    }
    if (pathname === '/api/admin/credentials/generate') {
      writes.push(request.postDataJSON());
      return reply({ issuedCount: 1 });
    }
    if (pathname.startsWith('/api/')) return reply({ user, team: null });
    return requestOrigin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/credentials');
  const type = page.getByLabel('Certificate type', { exact: true });
  await type.selectOption('participant');
  await expect(page.getByText(/own event check-in and a final project submission/)).toBeVisible();
  await page.getByRole('button', { name: 'Preview recipients' }).click();
  await page.getByRole('checkbox', { name: 'Fixture Builder' }).check();
  await page.getByRole('button', { name: 'Issue selected (1)' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Confirm certificate issuance' });
  await expect(confirmation).toBeVisible();
  expect(writes).toHaveLength(0);
  await confirmation.getByRole('button', { name: 'Confirm and issue' }).click();
  await expect(page.getByText(/Issued 1 Participation/)).toBeVisible();
  await type.selectOption('winner');
  await expect(page.getByText(/own event check-in and a final project submission/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Preview recipients' }).click();
  await page.getByRole('button', { name: 'Issue all eligible (1)' }).click();
  await confirmation.getByRole('button', { name: 'Confirm and issue' }).click();
  await expect(page.getByText(/Issued 1 Winner/)).toBeVisible();
  expect(writes).toEqual([
    { scope: { kind: 'participant' }, digest: 'participant', selected: ['participant-one'] },
    { scope: { kind: 'winner' }, digest: 'winner' },
  ]);
});
