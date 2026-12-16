import { expect, test } from '@playwright/test';
import QRCode from 'qrcode';

test('print saved certificate blanks with actual separate QR IDs and confirm later assignment', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'print-admin', fullName: 'Print Admin', email: 'print@example.test', role: 'admin', isSystemToken: true };
  const designId = 'c0000000-0000-4000-8000-000000000005';
  const path = '/api/admin/certificate-print';
  const codes = ['VAY-P-010203040506070809AB', 'VAY-P-010203040506070809CD'];
  const credentialId = 'VAYU-2026-P-TEST';
  let batch;
  let created;
  let sent;
  const cards = codes.map(code => ({ code, credential_id: null }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    const original = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      ...original,
      get() {
        const win = original.get.call(this);
        if (win && this.title === 'Certificate print sheets') win.print = async () => {
          const doc = win.document;
          const art = doc.querySelector('.certificate-sheet__art');
          window.certificatePrint = {
            sheets: [...doc.querySelectorAll('.certificate-sheet')].map(sheet => ({
              code: sheet.dataset.code, verify: sheet.dataset.verifyUrl, text: sheet.innerText,
              qr: sheet.querySelector('.certificate-sheet__qr').src,
            })),
            artwork: await (await win.fetch(art.src)).text(),
            css: doc.head.querySelector('style').textContent,
          };
          win.dispatchEvent(new Event('afterprint'));
        };
        return win;
      },
    });
  }, user);
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.protocol === 'blob:') return route.continue();
    if (url.pathname === '/api/admin/certificate-designs') {
      expect(url.searchParams.get('kind')).toBe('participant');
      return reply({ designs: [{ id: designId, name: 'Saved 2026 design', kind: 'participant', created_at: '2026-12-11T00:00:00Z' }] });
    }
    if (url.pathname === `${path}/batches`) {
      if (req.method() === 'POST') {
        created = req.postDataJSON();
        batch = { id: created.id, name: created.name, kind: created.kind, quantity: created.quantity, created_at: '2026-12-11T00:00:00Z' };
        return reply({ batch });
      }
      return reply({ batches: batch ? [batch] : [], total: batch ? 1 : 0 });
    }
    if (batch && url.pathname === `${path}/batches/${batch.id}`) {
      return reply({ batch: { ...batch, template: {
        title: 'Saved 2026 design', subtitle: '', description: '', issuer: '',
        primary: '#222222', accent: '#444444', paper: '#ffffff',
        elements: [
          { key: 'name', text: 'VAYUTHON Builder', x: 600, y: 395, size: 32, align: 'middle' },
          { key: 'title', text: 'VAYUTHON', x: 600, y: 270, size: 32, align: 'middle' },
        ],
      }, template_is_variant: true }, cards });
    }
    if (url.pathname === `${path}/eligible`) {
      expect(url.searchParams.get('kind')).toBe('participant');
      expect(url.searchParams.get('q')).toBe('Mira');
      return reply({ recipients: [{ id: credentialId, recipient_name: 'Mira Rao', award_title: 'Participation', squad_name: 'Design' }] });
    }
    if (batch && url.pathname === `${path}/batches/${batch.id}/assign`) {
      sent = req.postDataJSON();
      cards[0].credential_id = sent.credentialId;
      return reply({ code: sent.code, credentialId: sent.credentialId });
    }
    if (url.pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
    if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/dashboard/#admin/credentials');
  await page.getByRole('button', { name: 'Print batches', exact: true }).click();
  await page.getByLabel('Batch name').fill('Morning desk');
  await page.getByLabel('Blank certificates').fill('2');
  await page.getByLabel('Design', { exact: true }).selectOption(designId);
  await page.getByRole('button', { name: 'Create print batch' }).click();
  await expect(page.getByRole('heading', { name: 'Morning desk' })).toBeVisible();
  expect(created).toEqual({ id: expect.stringMatching(/^[a-f\d-]{36}$/), name: 'Morning desk', kind: 'participant', quantity: 2, designId });
  await page.getByRole('button', { name: 'Print blank certificates / Save PDF' }).click();
  await expect.poll(() => page.evaluate(() => Boolean(window.certificatePrint))).toBe(true);
  const printed = await page.evaluate(() => window.certificatePrint);
  expect(printed.css).toContain('size: A4 landscape');
  expect(printed.artwork).toContain('VAYUTHON');
  expect(printed.artwork).not.toMatch(/VAYUTHON Builder|PREVIEW-NOT-VALID|QR code for certificate verification/);
  expect(printed.sheets.map(sheet => sheet.code)).toEqual(codes);
  for (const sheet of printed.sheets) {
    expect(sheet.verify).toBe(`${origin}/verify?id=${sheet.code}`);
    expect(sheet.text).toContain(sheet.code);
    expect(sheet.text).toMatch(/Recipient: _+/);
    const expectedQr = await QRCode.toDataURL(sheet.verify, { errorCorrectionLevel: 'M', margin: 4, scale: 5 });
    // Browser and Node encode PNG differently; compare the QR pixels, not compressed bytes.
    expect(await page.evaluate(async ([actual, expected]) => {
      const pixels = async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [left, right] = await Promise.all([pixels(actual), pixels(expected)]);
      return left.length === right.length && left.every((byte, index) => byte === right[index]);
    }, [sheet.qr, expectedQr])).toBe(true);
  }
  expect(printed.sheets[0].qr).not.toBe(printed.sheets[1].qr);

  await page.getByRole('button', { name: `Assign ${codes[0]}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign printed certificate' });
  const confirm = dialog.getByRole('button', { name: 'Confirm assignment' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Recipient name or certificate ID').fill('Mira');
  await dialog.getByRole('button', { name: 'Search issued certificates' }).click();
  await dialog.getByRole('radio', { name: /Mira Rao.*Design.*VAYU-2026-P-TEST/ }).check();
  expect(sent).toBeUndefined();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual({ code: codes[0], credentialId });
  await expect(page.getByRole('link', { name: `Verify ${codes[0]}` })).toHaveAttribute('href', `${origin}/verify?id=${codes[0]}`);
  await expect(page.getByRole('button', { name: `Assign ${codes[0]}` })).toHaveCount(0);
  await page.getByRole('button', { name: 'Print blank certificates / Save PDF' }).click();
  await expect.poll(async () => (await page.evaluate(() => window.certificatePrint)).sheets.map(sheet => sheet.code)).toEqual([codes[1]]);
});
