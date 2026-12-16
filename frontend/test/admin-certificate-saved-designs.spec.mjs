import { expect, test } from '@playwright/test';

test('lists, previews and loads named designs without publishing', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'saved-design-admin', fullName: 'Design Admin', email: 'ops@example.test', role: 'admin', isSystemToken: true };
  const id = '3c660af8-8ab4-4cf6-aa7f-7665d4903629';
  let published = 0;
  let snapshot;
  await page.setViewportSize({ width: 375, height: 700 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/admin/config') {
      if (req.method() === 'PATCH') published++;
      return reply({ config: {} });
    }
    if (url.pathname === '/api/admin/certificate-designs') {
      if (req.method() === 'POST') {
        const record = req.postDataJSON();
        snapshot = { ...record, id, created_at: '2026-12-16T12:01:00Z' };
        expect(record).toMatchObject({ name: 'Print proof', kind: 'participant' });
        return reply({ design: snapshot });
      }
      return reply({ designs: snapshot && url.searchParams.get('kind') === snapshot.kind ? [snapshot] : [], hasMore: false });
    }
    if (url.pathname === '/api/admin/certificate-designs/' + id) return reply({
      design: { ...snapshot, design: { ...snapshot.design, title: 'Saved heading', elements: snapshot.design.elements.map(element =>
        element.key === 'title' ? { ...element, text: 'Saved heading' } : element) } },
    });
    if (url.pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
    if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/credentials');
  await page.getByRole('button', { name: 'Certificate design', exact: true }).click();
  await page.getByText('Saved designs', { exact: true }).click();
  await expect(page.getByText(/No saved designs/)).toBeVisible();
  await page.getByLabel('Design name').fill('Print proof');
  await page.getByRole('button', { name: 'Save a copy' }).click();
  await expect(page.getByText('Saved a named copy. The live certificate design was not changed.')).toBeVisible();
  await page.locator('.certificate-editor details select').selectOption(id);
  await expect(page.getByRole('img', { name: 'Saved certificate design preview' })).toHaveAttribute('src', /Saved%20heading/);
  expect(published).toBe(0);
  await page.getByRole('button', { name: 'Load into editor' }).click();
  await expect(page.getByText('Saved design loaded as a draft. The live design has not changed.')).toBeVisible();
  expect(published).toBe(0);
  await page.getByRole('button', { name: 'Save design', exact: true }).click();
  await expect(page.getByText(/Template saved/)).toBeVisible();
  expect(published).toBe(1);
});
