import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

for (const viewport of [{ width: 375, height: 520 }, { width: 1440, height: 900 }]) {
  test(`crop and save certificate artwork and all image layers at ${viewport.width}px`, async ({ page }) => {
    const user = { id: 'crop-admin', fullName: 'Crop Admin', email: 'ops@example.test', role: 'admin', isSystemToken: true };
    let saved;
    await page.setViewportSize(viewport);
    await page.addInitScript(user => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
    }, user);
    await page.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      const reply = data => route.fulfill({ json: { success: true, ...data } });
      if (url.pathname === '/api/admin/config') {
        if (req.method() === 'PATCH') saved = req.postDataJSON().certificate_template;
        return reply({ config: { certificate_template: saved } });
      }
      if (url.pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
      if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
      return url.origin === origin ? route.continue() : route.abort();
    });

    await page.goto(origin + '/dashboard/#admin/credentials');
    await page.getByRole('button', { name: 'Certificate design', exact: true }).click();
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 100;
      canvas.height = 80;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 25, 80);
      ctx.fillStyle = '#0000ff';
      ctx.fillRect(25, 0, 75, 40);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    const fixture = { name: 'two-colors.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') };
    await page.getByRole('button', { name: /04 Artwork/ }).click();
    await page.getByLabel(/Import a design/).setInputFiles(fixture);
    const background = page.getByRole('button', { name: 'Crop artwork', exact: true });

    await background.click();
    const dialog = page.getByRole('dialog', { name: /Crop / });
    await dialog.getByRole('slider', { name: 'Trim left' }).fill('25');
    await dialog.getByRole('button', { name: 'Reset' }).click();
    await expect(dialog.getByRole('button', { name: 'Apply crop' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);

    const apply = async button => {
      await button.click();
      await dialog.getByRole('slider', { name: 'Trim left' }).fill('25');
      await dialog.getByRole('button', { name: 'Apply crop' }).click();
      await expect(dialog).toHaveCount(0);
    };
    await apply(background);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await background.click();
    await expect(dialog.getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,' + image);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await apply(background);

    for (const [label, name] of [['Choose organization logo', 'logo'], ['Choose sponsor logo', 'sponsor'], ['Choose signature image', 'signature']]) {
      await page.getByLabel(label, { exact: true }).setInputFiles({ ...fixture, name: name + '.png' });
      await expect(page.getByLabel('Name', { exact: true })).toHaveValue(name);
      await apply(page.getByRole('button', { name: 'Crop image', exact: true }));
    }
    await page.getByRole('button', { name: 'Save design', exact: true }).click();
    await expect(page.getByText(/Template saved/)).toBeVisible();
    expect(saved.participant.images.map(item => item.kind)).toEqual(['logo', 'sponsor', 'signature']);
    const sources = [saved.participant.backgroundImage, ...saved.participant.images.map(item => item.src)];
    expect(new Set(sources).size).toBe(1);
    expect(await page.evaluate(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return [canvas.width, canvas.height, ...ctx.getImageData(0, 0, 1, 1).data, ctx.getImageData(0, 79, 1, 1).data[3]];
    }, sources[0])).toEqual([75, 80, 0, 0, 255, 255, 0]);
  });
}
