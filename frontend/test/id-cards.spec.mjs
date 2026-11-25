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
  await page.getByLabel('Badge preset').selectOption({ label: 'CR80, landscape' });
  await page.getByLabel('Badge width (mm)').fill('86');
  await page.getByLabel('Sheet width (mm)').fill('205');
  await page.getByLabel('Sheet height (mm)').fill('145');
  await page.getByRole('button', { name: 'Save design' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved the badge design.' })).toBeVisible();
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
