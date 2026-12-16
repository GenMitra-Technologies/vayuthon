import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'admin', profileComplete: true };

test('Event badges save custom dimensions, reprint stable badge artwork, and assign through the desk', async ({ page }) => {
  const person = { id: 'participant', name: 'Ada Test', team: 'Gliders', role: 'Captain', affiliation: 'Test College' };
  let layout;
  let batch;
  let assigned = false;
  const cards = Array.from({ length: 5 }, (_, index) => ({
    serial: index + 1, token: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  }));
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'badge-test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      ...descriptor,
      get() {
        const output = descriptor.get.call(this);
        if (output && this.title === 'Badge print sheets') {
          output.print = () => {
            window.badgePrintMarkup = output.document.documentElement.outerHTML;
            output.dispatchEvent(new Event('afterprint'));
          };
        }
        return output;
      },
    });
  }, user);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;
    if (!pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const reply = (data = {}) => route.fulfill({ json: { success: true, ...data } });
    if (pathname === '/api/auth/me') return reply({ user });
    if (!pathname.startsWith('/api/admin/badges')) return reply();
    expect(request.headers().authorization).toBe('Bearer badge-test-session');
    if (pathname.endsWith('/design')) {
      layout = request.postDataJSON();
      return reply();
    }
    if (pathname.endsWith('/batches')) {
      batch = request.postDataJSON();
      return reply();
    }
    if (pathname.includes('/batches/')) return reply({ batch, cards });
    if (pathname.endsWith('/lookup')) {
      expect(['VAY-0001', `VAYBADGE-${cards[0].token}`]).toContain(request.postDataJSON().code);
      return reply({ badge: { serial: 1, status: assigned ? 'assigned' : 'unassigned', participant: assigned ? person : null } });
    }
    if (pathname.endsWith('/participants')) return reply({ participants: [person] });
    if (pathname.endsWith('/1/change')) {
      expect(request.postDataJSON()).toEqual({ action: 'assign', expected: null, participant: person.id });
      assigned = true;
      return reply({ serial: 1 });
    }
    return reply({ layout: layout ?? null, batches: batch ? [batch] : [] });
  });

  await page.goto(`${origin}/dashboard/#admin/badges`);
  await page.getByRole('button', { name: 'Badge editor' }).click();
  await expect(page.getByLabel('Badge preset')).toBeHidden();
  await page.getByRole('button', { name: 'Print settings', exact: true }).click();
  await page.getByLabel('Badge preset').selectOption({ label: 'CR80, landscape' });
  await page.getByLabel('Badge width (mm)').fill('86');
  await page.getByLabel('Sheet width (mm)').fill('50');
  await expect(page.getByText('The card does not fit on the selected sheet with these margins.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save design' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Print / Save PDF proof' })).toBeDisabled();
  await page.getByLabel('Sheet width (mm)').fill('205');
  await page.getByLabel('Sheet height (mm)').fill('145');
  await page.getByRole('button', { name: 'Save design' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved the badge design.' })).toBeVisible();
  const saveToast = page.locator('.badge-save-toast');
  await expect(saveToast).toHaveCSS('position', 'fixed');
  await expect(saveToast).toHaveCSS('background-color', 'rgb(255, 241, 235)');
  await expect(saveToast).toHaveCSS('border-top-color', 'rgb(255, 85, 0)');
  await saveToast.getByRole('button', { name: 'Dismiss save notification' }).click();
  await expect(saveToast).toHaveCount(0);
  expect(layout).toMatchObject({ width: 86, height: 53.98, paperWidth: 205, paperHeight: 145 });

  await page.getByRole('button', { name: 'Print batches' }).click();
  await page.getByLabel('Batch name').fill('Welcome desk');
  await page.getByLabel('Quantity').fill('5');
  await page.getByRole('button', { name: 'Generate batch' }).click();
  await expect(page.getByText('Generated 5 blank cards for Welcome desk.')).toBeVisible();
  const print = page.getByRole('button', { name: 'Print / Save PDF' });
  await print.click();
  await expect.poll(() => page.evaluate(() => window.badgePrintMarkup)).toContain('VAY-0005');
  const markup = await page.evaluate(() => window.badgePrintMarkup);
  expect(markup.match(/class="badge-sheet"/g)).toHaveLength(2);
  expect(markup).toContain('@page { size: 205mm 145mm; margin: 0; }');
  expect(markup).not.toContain(person.name);
  const printPage = await page.context().newPage();
  await printPage.setContent(markup);
  const pdf = (await printPage.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
  const [, width, height] = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(Math.abs(Number(width) - 205 * 72 / 25.4)).toBeLessThan(1);
  expect(Math.abs(Number(height) - 145 * 72 / 25.4)).toBeLessThan(1);
  await printPage.close();
  await page.evaluate(() => { window.badgePrintMarkup = ''; });
  await print.click();
  await expect.poll(() => page.evaluate(() => window.badgePrintMarkup)).toBe(markup);

  await page.getByRole('button', { name: 'Scan & assign' }).click();
  await page.getByLabel('Badge serial or QR token').fill(`VAYBADGE-${cards[0].token}`);
  await page.getByRole('button', { name: 'Look up badge' }).click();
  await expect(page.getByRole('heading', { name: 'VAY-0001 · Unassigned' })).toBeVisible();
  await page.getByRole('button', { name: 'Assign participant' }).click();
  await page.getByLabel('Search by name, team, or affiliation').fill('Ada');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm assignment to Ada Test' }).click();
  await expect(page.getByRole('heading', { name: 'VAY-0001 · Assigned' })).toBeVisible();
  await expect(page.getByText('Test College', { exact: true })).toBeVisible();
});

for (const role of ['volunteer', 'onboarder', 'coordinator']) {
  test(`${role} can open the Event Badges desk from their dashboard`, async ({ page }) => {
    const staff = { ...user, id: role, role };
    await page.addInitScript(staff => {
      localStorage.setItem('vayuthon_token', 'badge-staff-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(staff));
    }, staff);
    await page.route('**/*', route => {
      const { origin: requestOrigin, pathname } = new URL(route.request().url());
      if (!pathname.startsWith('/api/')) return requestOrigin === origin ? route.continue() : route.abort();
      if (pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: staff } });
      if (pathname === '/api/coordinator/capabilities') {
        return route.fulfill({ json: { success: true, capabilities: { canManageOperations: true, canManageContent: false } } });
      }
      if (pathname === '/api/coordinator/overview') {
        return route.fulfill({ json: { success: true, counts: { squads: 0, builders: 0, verifiedVisitors: 0 } } });
      }
      if (pathname === '/api/event-badges/lookup') {
        return route.fulfill({ json: { success: true, badge: {
          serial: 1, status: 'assigned', participant: { name: 'Ada Test', team: 'Gliders', role: 'Captain' },
        } } });
      }
      return route.fulfill({ json: { success: true } });
    });
    await page.goto(`${origin}/dashboard/`);
    await page.getByRole('button', { name: 'Event Badges', exact: true }).click();
    await expect(page).toHaveURL(/#eventBadges$/);
    await page.getByLabel('Badge serial or QR token').fill('VAY-0001');
    await page.getByRole('button', { name: 'Look up badge' }).click();
    await expect(page.getByText('Ada Test')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Correct assignment' })).toHaveCount(role === 'coordinator' ? 1 : 0);
    await expect(page.getByRole('button', { name: 'Print batches' })).toHaveCount(0);
  });
}

test('badge editor saves event and sponsor artwork and mirrors the back for duplex printing', async ({ page }) => {
  let design;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'badge-test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    const descriptor = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      ...descriptor,
      get() {
        const output = descriptor.get.call(this);
        if (output && this.title === 'Badge print sheets') {
          output.print = async () => {
            const images = [...output.document.querySelectorAll('.badge-sheet image')];
            const loaded = await Promise.all(images.map(async element =>
              (await output.fetch(element.getAttribute('href'))).ok));
            window.badgePrint = {
              markup: output.document.documentElement.outerHTML,
              loaded,
              sheets: [...output.document.querySelectorAll('.badge-sheet')].map(sheet => {
                const card = sheet.querySelector('g > svg');
                return [sheet.dataset.side, Number(card.getAttribute('x')), Number(card.getAttribute('y'))];
              }),
            };
            output.dispatchEvent(new Event('afterprint'));
          };
        }
        return output;
      },
    });
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.endsWith('/badges/design')) design = route.request().postDataJSON();
    return route.fulfill({ json: { success: true, layout: design ?? null, batches: [] } });
  });

  const logo = (name) => ({
    name, mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jnioAAAAASUVORK5CYII=', 'base64'),
  });
  await page.goto(`${origin}/dashboard/#admin/badges`);
  await page.getByRole('button', { name: 'Badge editor' }).click();
  const toolbar = page.getByRole('group', { name: 'Badge design tools' });
  await expect(page.getByRole('button', { name: 'Save design' })).toHaveClass(/btn-builder-orange/);
  await expect(page.getByRole('button', { name: 'Print / Save PDF proof' })).toHaveClass(/btn-builder-white/);
  await expect(page.getByText('Front preview', { exact: true })).toBeVisible();
  const preview = page.getByRole('img', { name: 'Badge layout preview' });
  const previewBoxRatio = await preview.evaluate(svg => {
    const box = svg.getBoundingClientRect();
    return box.width / box.height;
  });
  expect(previewBoxRatio).toBeCloseTo(.7, 2);
  await expect(preview).toHaveCSS('overflow', 'hidden');
  await page.getByRole('button', { name: 'Center on badge' }).click();
  await expect(page.getByLabel('X position (%)')).toHaveValue('50');
  await expect(page.getByRole('combobox', { name: 'Alignment' })).toHaveValue('middle');
  const layers = page.getByRole('combobox', { name: 'Layer', exact: true });
  await layers.selectOption('affiliation');
  const textBoxWidth = page.getByLabel('Text box width (mm)');
  const textBoxHeight = page.getByLabel('Text box height (mm)');
  const widthBefore = Number(await textBoxWidth.inputValue());
  const heightBefore = await textBoxHeight.inputValue();
  const widthHandle = preview.locator('rect[aria-label="Resize text box width"]');
  await widthHandle.scrollIntoViewIfNeeded();
  const handle = await widthHandle.boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 - 25, handle.y + handle.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await textBoxWidth.inputValue())).toBeLessThan(widthBefore);
  await expect(textBoxHeight).toHaveValue(heightBefore);
  const resizedWidth = await textBoxWidth.inputValue();
  const heightHandle = preview.locator('rect[aria-label="Resize text box height"]');
  const writingLine = heightHandle.locator('..').locator('line');
  const lineBefore = Number(await writingLine.getAttribute('y1'));
  const grip = await heightHandle.boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 20, { steps: 4 });
  await page.mouse.up();
  const heightAfter = Number(await textBoxHeight.inputValue());
  expect(heightAfter).toBeGreaterThan(Number(heightBefore));
  await expect(textBoxWidth).toHaveValue(resizedWidth);
  expect(Number(await writingLine.getAttribute('y1')) - lineBefore)
    .toBeCloseTo(heightAfter - Number(heightBefore), 1);
  await layers.selectOption('title');
  const settings = page.getByRole('complementary', { name: 'Badge settings' });
  const editorHeader = page.locator('.badge-editor__header');
  const desktopHeader = await editorHeader.boundingBox();
  const desktopToolbar = await toolbar.boundingBox();
  expect(desktopToolbar.y).toBeCloseTo(desktopHeader.y + desktopHeader.height, 0);
  expect(desktopToolbar.y + desktopToolbar.height).toBeLessThan((await preview.boundingBox()).y);
  const previewPanel = page.locator('.badge-editor__canvas-column');
  const desktopPreview = await previewPanel.boundingBox();
  expect((await settings.boundingBox()).x).toBeGreaterThan(desktopPreview.x + desktopPreview.width);

  const desktop = page.viewportSize();
  await page.setViewportSize({ width: desktop.width, height: 540 });
  const inspectorBox = await settings.boundingBox();
  const previewBox = await previewPanel.boundingBox();
  expect(inspectorBox.y).toBeCloseTo(previewBox.y, 0);
  expect(inspectorBox.y + inspectorBox.height).toBeCloseTo(previewBox.y + previewBox.height, 0);
  const settingsScroll = settings.locator('.badge-editor__settings-scroll');
  expect(await settingsScroll.evaluate(panel => panel.scrollHeight - panel.clientHeight)).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'Layers', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('More typography', { exact: true }).click();
  const opacity = page.getByLabel('Layer opacity (%)');
  await opacity.scrollIntoViewIfNeeded();
  await expect(opacity).toBeInViewport();
  expect(await settingsScroll.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0);
  expect(await settings.evaluate(panel => {
    const controls = panel.querySelector('.badge-settings-switch');
    return controls.getBoundingClientRect().top - panel.getBoundingClientRect().top;
  })).toBeLessThan(15);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileToolbar = await toolbar.evaluate(element => {
    const toolbar = element.getBoundingClientRect();
    const header = element.closest('form').querySelector('header').getBoundingClientRect();
    return { gap: toolbar.top - header.bottom, right: toolbar.right };
  });
  expect(mobileToolbar.gap).toBeCloseTo(0, 0);
  expect(mobileToolbar.right).toBeLessThanOrEqual(390);
  expect((await settings.boundingBox()).y).toBeGreaterThan((await preview.boundingBox()).y);
  await page.setViewportSize(desktop);
  await page.getByRole('button', { name: 'Hide settings' }).click();
  await expect(settings).toBeHidden();
  expect((await previewPanel.boundingBox()).width).toBeGreaterThan(desktopPreview.width);
  await page.getByLabel('Import design', { exact: true }).setInputFiles(logo('front-template.png'));
  await page.getByRole('button', { name: 'Show settings' }).click();
  await expect(settings).toBeVisible();
  const fullTemplate = page.getByLabel('Use as full badge template');
  await expect(fullTemplate).toBeChecked();
  await expect(page.getByRole('button', { name: 'Appearance', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await fullTemplate.uncheck();
  await expect(page.getByLabel('Artwork Opacity (%)')).toHaveValue('32');
  await page.getByLabel('Upload event logo').setInputFiles(logo('Vayuthon.png'));
  await page.getByRole('group', { name: 'Event logo · Vayuthon' }).getByLabel('Image left (%)').fill('55');
  await page.getByRole('button', { name: 'Print settings', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Layer', exact: true })).toBeHidden();
  await page.getByLabel('Print sides').selectOption('duplex');
  await page.getByLabel('Top clearance for lanyard holes').selectOption('12');
  await expect(preview.locator('g[aria-label="Lanyard clearance guide"] rect')).toHaveAttribute('height', '12');
  await page.getByRole('group', { name: 'Preview side' }).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('Back preview', { exact: true })).toBeVisible();
  await expect(preview.locator('g[aria-label="Lanyard clearance guide"]')).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Back text', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Welcome to Vayuthon');
  await page.getByLabel('Import design', { exact: true }).setInputFiles(logo('back-template.png'));
  await expect(fullTemplate).toBeChecked();
  await page.getByRole('button', { name: 'Remove imported design' }).click();
  await expect(fullTemplate).toHaveCount(0);
  await page.getByLabel('Import design', { exact: true }).setInputFiles(logo('back-template.png'));
  await expect(fullTemplate).toBeChecked();
  await page.getByLabel('Upload sponsor logo').setInputFiles(logo('Sponsor.png'));
  await expect(page.getByRole('group', { name: 'Sponsor logo · Sponsor' })).toBeVisible();
  await page.getByLabel('Upload signature').setInputFiles(logo('Host.png'));
  await expect(page.getByRole('group', { name: 'Signature · Host' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Sponsor logo · Sponsor' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Layer', exact: true }).selectOption({ label: 'Sponsor' });
  await expect(page.getByRole('group', { name: 'Sponsor logo · Sponsor' })).toBeVisible();
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  const layerText = page.getByRole('textbox', { name: 'Text', exact: true });
  await layerText.fill('Badge {{serial}}');
  await page.getByRole('combobox', { name: 'Font', exact: true }).selectOption('Georgia');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Font', exact: true })).toHaveValue('Arial');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Font', exact: true })).toHaveValue('Georgia');
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await page.getByText('Theme', { exact: true }).click();
  await page.getByRole('button', { name: 'Emerald Honor' }).click();
  await expect(page.getByRole('button', { name: 'Emerald Honor' })).toHaveAttribute('aria-pressed', 'true');
  const printTools = page.getByRole('group', { name: 'Print proof' });
  await expect(printTools.getByRole('button')).toHaveCount(1);
  await expect(page.getByLabel('Show safe area in preview')).toBeChecked();
  await page.getByRole('button', { name: 'Print settings', exact: true }).click();
  await expect(page.getByLabel('Crop marks')).toBeChecked();
  await expect(page.getByLabel('3 mm bleed')).toBeHidden();
  await page.getByText('Advanced print settings', { exact: true }).click();
  await expect(page.getByLabel('3 mm bleed')).toBeVisible();
  await expect(page.getByLabel('3 mm bleed')).not.toBeChecked();
  await page.getByRole('button', { name: 'Save design' }).click();
  await expect(page.getByText('Saved the badge design.')).toBeVisible();
  expect(design).toMatchObject({
    flip: 'long-edge',
    lanyardClearance: 12,
    back: { text: '' },
    artwork: { front: { mode: 'overlay', opacity: .32 }, back: { mode: 'template', opacity: 1 } },
    themeId: 'emerald-honor',
    textLayers: [{ side: 'back', text: 'Welcome to Vayuthon' }, { side: 'back', text: 'Badge {{serial}}', font: 'Georgia' }],
    logos: [{ kind: 'event', side: 'front', x: 55 }, { kind: 'sponsor', side: 'back' }, { kind: 'signature', side: 'back' }],
  });

  await printTools.getByRole('button', { name: 'Print / Save PDF proof' }).click();
  await expect.poll(() => page.evaluate(() => window.badgePrint?.sheets)).toEqual([['front', 8, 8], ['back', 132, 8]]);
  const proof = await page.evaluate(() => window.badgePrint);
  expect(proof.loaded).toEqual([true, true, true, true, true]);
  expect(proof.markup).toContain('Welcome to Vayuthon');
  expect(proof.markup).toContain('Badge PREVIEW');
  expect(proof.markup).not.toContain('Lanyard clearance guide');
  await expect(page.getByText(/Use duplex printing and flip/)).toHaveCount(0);

  await page.getByLabel('Duplex flip edge').selectOption('short-edge');
  await printTools.getByRole('button', { name: 'Print / Save PDF proof' }).click();
  await expect.poll(() => page.evaluate(() => window.badgePrint?.sheets)).toEqual([['front', 8, 8], ['back', 8, 189]]);

  design = { ...design, back: { ...design.back, text: 'Previously saved message' } };
  await page.reload();
  await page.getByRole('button', { name: 'Badge editor' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('combobox', { name: 'Layer', exact: true }).selectOption({ label: 'Saved back text' });
  await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveValue('Previously saved message');

});

test('named badge designs can be saved, reloaded, and selected for a print batch', async ({ page }) => {
  const versions = [];
  let batch;
  const summary = ({ id, name, created_at, revision }) => ({ id, name, created_at, revision });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'badge-test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    const { pathname } = url;
    const reply = (data = {}) => route.fulfill({ json: { success: true, ...data } });
    if (!pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (pathname === '/api/auth/me') return reply({ user });
    if (pathname === '/api/admin/badges') return reply({ layout: null, batches: batch ? [batch] : [] });
    if (pathname.endsWith('/design-versions')) {
      if (request.method() === 'GET') return reply({ versions: versions.map(summary) });
      const version = { ...request.postDataJSON(), created_at: '2026-11-26T03:30:00Z', revision: 1 };
      versions.unshift(version);
      return reply({ version: summary(version) });
    }
    if (pathname.includes('/design-versions/')) {
      const version = versions.find(item => pathname.endsWith(item.id));
      if (request.method() === 'PUT') {
        const { revision, layout } = request.postDataJSON();
        expect(revision).toBe(version.revision);
        version.layout = layout;
        version.revision++;
        return reply({ version: summary(version) });
      }
      return reply({ version });
    }
    if (pathname.endsWith('/batches')) {
      batch = request.postDataJSON();
      return reply();
    }
    if (pathname.includes('/batches/')) return reply({ batch });
    return reply();
  });

  await page.goto(`${origin}/dashboard/#admin/badges`);
  const savedDesigns = page.getByRole('button', { name: 'Saved designs', exact: true });
  const editor = page.getByRole('button', { name: 'Badge editor', exact: true });
  await savedDesigns.click();
  await expect(savedDesigns).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Saved designs' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Generate blank badges' })).toHaveCount(0);
  await page.getByLabel('Version name').fill('Welcome desk');
  await page.getByRole('button', { name: 'Save as new version' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved design version “Welcome desk”.' })).toBeVisible();

  await editor.click();
  await page.getByRole('button', { name: 'Print settings', exact: true }).click();
  await page.getByLabel('Badge width (mm)').fill('80');
  await page.getByLabel('Print sides').selectOption('duplex');
  await page.getByRole('button', { name: 'Save as version', exact: true }).click();
  await expect(page.getByText('Current design: Welcome desk · Unsaved edits', { exact: true })).toBeVisible();
  await page.getByLabel('Version name').fill('Workshop');
  await page.getByRole('button', { name: 'Save as new version' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved design version “Workshop”.' })).toBeVisible();
  expect(versions.map(version => [version.name, version.layout.width])).toEqual([['Workshop', 80], ['Welcome desk', 70]]);

  await page.reload();
  await savedDesigns.click();
  await page.getByLabel('Saved version').selectOption(versions[1].id);
  await expect(page.getByRole('img', { name: 'Front badge preview' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Back badge preview' })).toHaveCount(0);
  await expect(page.getByText('Current design: Default', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Use for print batch' }).click();
  await expect(page.getByText('Design: Welcome desk', { exact: true })).toBeVisible();
  await page.getByLabel('Batch name').fill('First print run');
  await page.getByLabel('Quantity').fill('2');
  await page.getByRole('button', { name: 'Generate batch' }).click();
  await expect(page.getByText('Generated 2 blank cards for First print run.')).toBeVisible();
  expect(batch.layout.width).toBe(70);

  await savedDesigns.click();
  await page.getByLabel('Saved version').selectOption(versions[0].id);
  await expect(page.getByRole('img', { name: 'Back badge preview' })).toBeVisible();
  const designPreview = page.getByRole('group', { name: 'Saved design preview' });
  const previewAlignment = async () => designPreview.evaluate(group => {
    const [front, back] = [...group.querySelectorAll('figure')].map(card => card.getBoundingClientRect());
    const panel = group.getBoundingClientRect();
    const footer = group.nextElementSibling.getBoundingClientRect();
    return {
      widthDifference: Math.abs(back.width - front.width),
      topDifference: Math.abs(back.top - front.top),
      sideGap: back.left - front.right,
      centerDifference: Math.abs((front.left - panel.left) - (panel.right - back.right)),
      footerGap: footer.top - panel.bottom,
    };
  });
  const desktopAlignment = await previewAlignment();
  expect(desktopAlignment.widthDifference).toBeLessThan(1);
  expect(desktopAlignment.topDifference).toBeLessThan(1);
  expect(desktopAlignment.sideGap).toBeCloseTo(12);
  expect(desktopAlignment.centerDifference).toBeLessThan(1);
  expect(desktopAlignment.footerGap).toBeLessThan(16);
  const desktopViewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileAlignment = await previewAlignment();
  expect(mobileAlignment.topDifference).toBeLessThan(1);
  expect(mobileAlignment.centerDifference).toBeLessThan(1);
  await page.setViewportSize(desktopViewport);

  await expect(page.getByText('Current design: Welcome desk', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit design', exact: true }).click();
  await expect(page.getByText('80 × 100 mm', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Print settings', exact: true }).click();
  await page.getByLabel('Badge width (mm)').fill('90');
  await page.getByRole('button', { name: 'Save design', exact: true }).click();
  await expect(page.getByText('Updated saved design “Workshop”.')).toBeVisible();
  expect(versions).toHaveLength(2);
  expect(versions[0]).toMatchObject({ name: 'Workshop', revision: 2, layout: { width: 90 } });

  await page.reload();
  await savedDesigns.click();
  await page.getByLabel('Saved version').selectOption(versions[0].id);
  await expect(page.getByText('90 × 100 mm · Front and back', { exact: true })).toBeVisible();
  expect(batch.layout.width).toBe(70);
});

test('badge changes stay acknowledged when refreshing badge details fails', async ({ page }) => {
  const staff = { ...user, id: 'badge-coordinator', role: 'coordinator' };
  const calls = [];
  let refreshReady = false;
  const person = { id: 'fixture-person', name: 'Fixture Badge Holder', team: 'Fixtures', role: 'Captain' };
  await page.addInitScript(staff => {
    localStorage.setItem('vayuthon_token', 'badge-staff-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(staff));
  }, staff);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const ok = body => route.fulfill({ json: { success: true, ...body } });
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return ok({ user: staff });
    if (url.pathname === '/api/coordinator/capabilities') return ok({ capabilities: { canManageOperations: true } });
    if (url.pathname === '/api/event-badges/lookup') {
      const { code } = route.request().postDataJSON();
      if (code === 'VAY-0001') return ok({ badge: { serial: 1, status: 'assigned', participant: person } });
      if (code === 'VAY-0002' && refreshReady) return ok({ badge: { serial: 2, status: 'assigned', participant: person } });
      return route.fulfill({ status: 503, json: { success: false, error: 'Fixture outage' } });
    }
    if (url.pathname === '/api/event-badges/1/change') {
      calls.push(route.request().postDataJSON());
      return ok({ serial: 2 });
    }
    return ok({});
  });
  await page.goto(`${origin}/dashboard/#eventBadges`);
  const code = page.getByLabel('Badge serial or QR token');
  await code.fill('VAY-0001');
  await page.getByRole('button', { name: 'Look up badge' }).click();
  await expect(page.getByRole('heading', { name: 'VAY-0001 · Assigned' })).toBeVisible();
  await code.fill('VAY-0003');
  await expect(page.getByRole('heading', { name: 'VAY-0001 · Assigned' })).toHaveCount(0);
  await code.fill('VAY-0001');
  await page.getByRole('button', { name: 'Look up badge' }).click();
  await page.getByRole('button', { name: 'Replace lost badge' }).click();
  await page.getByLabel('Blank replacement serial or QR token').fill('VAY-0002');
  await page.getByRole('button', { name: 'Issue replacement and void old badge' }).click();
  const notice = page.getByText('Replacement issued as VAY-0002. The old card is voided.');
  await expect(notice).toBeVisible();
  await expect(page.getByText(/change was saved, but badge details/)).toBeVisible();
  refreshReady = true;
  await page.getByRole('button', { name: 'Reload badge details' }).click();
  await expect(page.getByRole('heading', { name: 'VAY-0002 · Assigned' })).toBeVisible();
  await expect(notice).toBeVisible();
  expect(calls).toEqual([{ action: 'replace', replacement: 'VAY-0002', expected: 'fixture-person' }]);
});

test('badge editor toolbar deletes draft layers and artwork with undo on mobile', async ({ page }) => {
  let saved;
  await page.setViewportSize({ width: 375, height: 670 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'badge-test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/admin/badges/design' && req.method() === 'PUT') saved = req.postDataJSON();
    return route.fulfill({ json: { success: true, layout: saved ?? null, batches: [] } });
  });
  const artwork = {
    name: 'test-artwork.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jnioAAAAASUVORK5CYII=', 'base64'),
  };
  await page.goto(`${origin}/dashboard/#admin/badges`);
  await page.getByRole('button', { name: 'Badge editor', exact: true }).click();
  const toolbar = page.getByRole('group', { name: 'Badge design tools' });
  const removeLayer = toolbar.getByRole('button', { name: 'Delete selected layer', exact: true });
  const removeBackground = toolbar.getByRole('button', { name: 'Remove background', exact: true });
  const undo = toolbar.getByRole('button', { name: 'Undo', exact: true });
  await page.getByRole('combobox', { name: 'Layer', exact: true }).selectOption('qr');
  await expect(removeLayer).toBeDisabled();
  await toolbar.getByLabel('Import design', { exact: true }).setInputFiles(artwork);
  await removeBackground.click();
  await expect(removeBackground).toHaveCount(0);
  await undo.click();
  await expect(removeBackground).toBeVisible();
  await removeBackground.click();
  for (const label of ['Upload event logo', 'Upload sponsor logo', 'Upload signature']) {
    await toolbar.getByLabel(label, { exact: true }).setInputFiles(artwork);
    await removeLayer.click();
    await expect(removeLayer).toHaveCount(0);
  }
  await toolbar.getByRole('button', { name: 'Text', exact: true }).click();
  await removeLayer.click();
  expect(saved).toBeUndefined();
  await page.getByRole('button', { name: 'Save design', exact: true }).click();
  await expect(page.getByText('Saved the badge design.', { exact: true })).toBeVisible();
  expect(saved.textLayers).toEqual([]);
  expect(saved.logos).toEqual([]);
  expect(saved.artwork?.front).toBeUndefined();
  expect(saved.layers.qr.size).toBeGreaterThan(0);
});
