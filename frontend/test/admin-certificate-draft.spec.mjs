import { expect, test } from '@playwright/test';

test('imports an editable certificate draft without saving or changing other variants', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'draft-admin', fullName: 'Draft Admin', email: 'draft@example.test', role: 'admin', isSystemToken: true };
  let saved;
  let writes = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/admin/config') {
      if (req.method() === 'PATCH') { writes++; saved = req.postDataJSON().certificate_template; }
      return reply({ config: { certificate_template: saved } });
    }
    if (url.pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
    if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/credentials');
  await page.getByRole('button', { name: 'Certificate design', exact: true }).click();
  const importer = page.getByLabel('Import editable draft');
  const file = data => ({ name: 'certificate-draft.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await importer.setInputFiles(file({ format: 'wrong' }));
  await expect(page.getByText('This file is not a valid VAYUTHON certificate draft.')).toBeVisible();
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jnioAAAAASUVORK5CYII=';
  await importer.setInputFiles(file({ format: 'vayuthon-certificate-draft-v1', template: {
    title: 'Imported design', primary: '#000000', accent: '#cc5500', paper: '#ffffff',
    backgroundImage: png, backgroundMode: 'template',
    images: [{ key: 'logo-one', label: 'Editable logo', kind: 'logo', src: png, x: 60, y: 80, width: 100, height: 60, opacity: 1 }],
    elements: [{ key: 'name', text: '{{name}}', x: 600, y: 390, size: 40, align: 'middle' },
      { key: 'custom-title', text: 'Editable heading', x: 600, y: 190, size: 35, align: 'middle' }],
  } }));
  await expect(page.getByText(/Draft loaded for this certificate type/)).toBeVisible();
  expect(writes).toBe(0);
  const layer = page.locator('#certificate-editor-inspector select').first();
  await layer.selectOption('text:custom-title');
  await page.locator('#certificate-editor-inspector textarea').fill('Corrected heading');
  await expect(layer.locator('option[value="image:logo-one"]')).toHaveText('Logo · Editable logo');
  await page.getByRole('button', { name: 'Save design' }).click();
  await expect(page.getByText(/Template saved/)).toBeVisible();
  expect(writes).toBe(1);
  expect(saved.participant.elements[1].text).toBe('Corrected heading');
  expect(saved.participant.backgroundImage).toBe(png);
  expect(saved.winner.title).toBe('Certificate of Achievement');
});
