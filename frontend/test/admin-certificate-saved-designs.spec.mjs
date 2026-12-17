import { expect, test } from '@playwright/test';

for (const width of [375, 1440]) test(`lists, previews and loads named designs without publishing at ${width}px`, async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'saved-design-admin', fullName: 'Design Admin', email: 'ops@example.test', role: 'admin', isSystemToken: true };
  const id = '3c660af8-8ab4-4cf6-aa7f-7665d4903629';
  let published = 0;
  let snapshot;
  let previewAttempts = 0;
  await page.setViewportSize({ width, height: width === 375 ? 700 : 900 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/admin/certificate-template') {
      if (req.method() === 'PUT') published++;
      return reply({ certificate_template: null });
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
    if (url.pathname === '/api/admin/certificate-designs/' + id && ++previewAttempts === 1 && width === 375) {
      return route.fulfill({ status: 503, json: { success: false, error: 'Could not load this certificate design.' } });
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
  const library = page.locator('.certificate-library');
  await library.getByRole('button', { name: /^Print proof/ }).click();
  await expect(library.getByRole('button', { name: /^Print proof/ })).toHaveAttribute('aria-pressed', 'true');
  if (width === 375) {
    await expect(library.getByRole('alert')).toContainText('Could not load this certificate design.');
    await library.getByRole('button', { name: 'Retry preview' }).click();
  }
  await expect.poll(() => library.evaluate(panel => {
    const a = panel.querySelector('.certificate-library__list-pane').getBoundingClientRect();
    const b = panel.querySelector('.certificate-library__preview').getBoundingClientRect();
    return { stacked: b.top >= a.bottom, overflow: panel.scrollWidth > panel.clientWidth + 1 };
  })).toEqual({ stacked: width === 375, overflow: false });
  await expect(page.getByRole('img', { name: 'Saved certificate design preview' })).toHaveAttribute('src', /Saved%20heading/);
  expect(published).toBe(0);
  await page.getByRole('button', { name: 'Load into editor' }).click();
  await expect(page.getByText('Saved design loaded as a draft. The live design has not changed.')).toBeVisible();
  expect(published).toBe(0);
  await page.getByRole('button', { name: 'Save design', exact: true }).click();
  await expect(page.getByText(/Template saved/)).toBeVisible();
  expect(published).toBe(1);
  await page.getByRole('tab', { name: /^Achievement/ }).click();
  await expect(library.getByText(/No saved designs yet/)).toBeVisible();
  await expect(library.getByRole('img', { name: 'Saved certificate design preview' })).toHaveCount(0);
});
