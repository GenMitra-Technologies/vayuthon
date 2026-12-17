import { expect, test } from '@playwright/test';

for (const width of [375, 1440]) {
  test(`custom certificates use the scoped visual editor at ${width}px`, async ({ page }) => {
    const origin = 'http://127.0.0.1:4321';
    const id = 'fdda24ff-84a4-4691-bf3e-1572658b80c7';
    const user = { id: 'fixture-admin', role: 'admin', fullName: 'Fixture Admin', email: 'ops@example.test', isSystemToken: true };
    const program = { id, name: 'Internship', title: 'Internship Completion', subtitle: '', description: 'Completed the programme', theme: 'professional', is_active: true, revision: 2 };
    let design = null;
    let configWrites = 0;
    let saves = 0;
    await page.setViewportSize({ width, height: 790 });
    await page.addInitScript(user => {
      localStorage.setItem('vayuthon_token', 'fixture-admin-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
    }, user);
    await page.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      const reply = data => route.fulfill({ json: { success: true, ...data } });
      if (['/api/admin/config', '/api/admin/certificate-template'].includes(url.pathname) && req.method() !== 'GET') configWrites++;
      if (url.pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
      if (url.pathname === '/api/admin/certificate-programs') return reply({ programs: [program], total: 1 });
      if (url.pathname.endsWith('/issued')) return reply({ certificates: [], total: 0 });
      if (url.pathname === `/api/admin/certificate-programs/${id}/design`) {
        if (req.method() === 'PUT') {
          const body = req.postDataJSON();
          expect(body.revision).toBe(program.revision);
          expect(body.design.elements).toBeDefined();
          expect(body.design.images?.[0].kind).toBe('logo');
          design = body.design;
          saves++;
          return reply({ revision: ++program.revision });
        }
        return reply({ program, design });
      }
      if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
      return url.origin === origin ? route.continue() : route.abort();
    });

    await page.goto(origin + '/dashboard/#admin/credentials');
    await page.getByRole('button', { name: 'Custom certificates', exact: true }).click();
    await page.getByRole('button', { name: 'Edit design for Internship' }).click();
    await expect(page.getByRole('heading', { name: 'Internship', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Participation/ })).toHaveCount(0);
    const logo = await page.evaluate(() => document.createElement('canvas').toDataURL('image/png').split(',')[1]);
    await page.getByLabel('Choose organization logo', { exact: true }).setInputFiles({
      name: 'internship.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64'),
    });
    await expect(page.getByRole('button', { name: 'Crop image', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save design', exact: true }).click();
    await expect(page.getByText(/Previously issued certificates are unchanged/)).toBeVisible();
    await page.getByRole('button', { name: 'Back to custom types' }).click();
    await page.getByRole('button', { name: 'Open Internship' }).click();
    await page.getByLabel('Recipient name').fill('Example Learner');
    await page.getByLabel('Recipient email').fill('learner@example.test');
    await page.getByRole('button', { name: 'Preview assignment' }).click();
    const preview = page.getByRole('img', { name: 'Sample of the certificate being assigned' });
    await expect(preview).toBeVisible();
    const svg = decodeURIComponent((await preview.getAttribute('src')).split(',')[1]);
    expect(svg).toContain('Example Learner');
    expect(svg).toContain(design.images[0].src);
    expect(configWrites).toBe(0);
    expect(saves).toBe(1);
  });
}
