import { expect, test } from '@playwright/test';

const origin = process.env.VALIDATION_TEST_URL ?? 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const contact = 'long.synthetic.contact.for.layout.checks@example.test';
const lead = {
  id: 'pending-squad', account_id: 'pending-squad', account_type: 'squad',
  captain_name: 'Test Captain With A Deliberately Long Name',
  captain_email: contact, captain_phone: '9000000000',
  team_name: 'SyntheticSquadWithOneLongUnbrokenNameThatShouldWrap',
  status: 'pending_payment',
  participants: Array.from({ length: 7 }, (_, i) => ({
    id: `member-${i}`, name: `Synthetic Teammate ${i + 1}`, email: contact,
  })),
  notes: [{ id: 'old-note', created_at: '2026-12-01T00:00:00Z', note: 'Earlier synthetic note' }],
};

async function isReachable(locator) {
  return locator.evaluate(element => {
    const box = element.getBoundingClientRect();
    return [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + box.width / 4, box.top + box.height / 4],
    ].every(([x, y]) => element.contains(document.elementFromPoint(x, y)));
  });
}

for (const [width, height, entry] of [
  [320, 360, 'helpdesk'], [320, 568, 'admin'], [390, 844, 'helpdesk'], [667, 375, 'helpdesk'],
  [768, 1024, 'admin'], [1024, 768, 'admin'], [1440, 900, 'admin'],
]) {
  test(`${entry} lead contact and follow-up remain reachable at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const activeUser = { ...user, role: entry === 'helpdesk' ? 'helpdesk' : 'super_admin' };
    const fixture = width === 390
      ? { ...lead, account_type: 'user', user_id: 'fixture-user', team_name: null, participants: [], registration_stage: 'squad_pending' }
      : lead;
    await page.addInitScript(sessionUser => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    }, activeUser);
    const writes = [];
    const recordId = fixture.account_type === 'user' ? 'user:fixture-user' : fixture.id;
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/helpdesk/leads') {
        return route.fulfill({ json: { success: true, leads: [fixture], page: 1, total: 1 } });
      }
      if (url.pathname === '/api/helpdesk/leads/pending-squad/payment-guidance') {
        return route.fulfill({ json: { success: true, guidance: { paymentState: 'checkout_started', planAction: 'cancel_cashfree' } } });
      }
      if (decodeURIComponent(url.pathname) === `/api/helpdesk/leads/${recordId}` && route.request().method() === 'PUT') {
        const { note, stage } = route.request().postDataJSON();
        writes.push(note);
        return route.fulfill({ json: { success: true, lead: { stage, notes: [{ id: 'new-note', created_at: '2026-12-07T00:00:00Z', note }] } } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user: activeUser } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/dashboard/#${entry === 'helpdesk' ? 'helpdeskLeads' : 'admin/leads'}`);
    await page.getByRole('row', { name: /Test Captain/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Lead account details' });
    const close = dialog.getByRole('button', { name: 'Close lead details' });
    const email = dialog.getByRole('link', { name: 'Email', exact: true });
    const body = dialog.getByRole('region', { name: 'Lead contact, follow-up and activity' });
    const save = dialog.getByRole('button', { name: 'Save follow-up' });
    await expect(dialog.getByRole('heading', { name: lead.captain_name })).toBeFocused();
    expect(await body.locator('section.helpdesk-lead-section').evaluateAll(elements =>
      elements.every(el => parseFloat(getComputedStyle(el).paddingTop) < 20)
    )).toBe(true);
    const contactHeading = await body.getByRole('heading', { name: 'Contact', exact: true }).boundingBox();
    expect(contactHeading.y - (await body.boundingBox()).y).toBeLessThan(25);
    await expect.poll(() => isReachable(save)).toBe(true);
    expect(await dialog.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    const actions = await body.locator('.helpdesk-lead-contact .helpdesk-contact-actions a').evaluateAll(elements =>
      elements.map(el => el.getBoundingClientRect().height)
    );
    expect(new Set(actions).size).toBe(1);

    await expect.poll(() => isReachable(close)).toBe(true);
    const head = await dialog.locator('.helpdesk-lead-dialog-head').boundingBox();
    expect((await body.boundingBox()).y).toBeGreaterThanOrEqual(head.y + head.height - 1);
    await email.scrollIntoViewIfNeeded();
    await expect.poll(() => isReachable(email)).toBe(true);
    expect(await body.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const note = dialog.getByRole('textbox', { name: 'Internal note' });
    await note.fill('Saved from a responsive layout test');
    await expect.poll(() => isReachable(save)).toBe(true);
    await save.click();
    await expect(dialog.getByText('Lead details saved.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Saved from a responsive layout test', { exact: true })).toBeVisible();
    expect(writes).toEqual(['Saved from a responsive layout test']);
    await expect.poll(() => isReachable(close)).toBe(true);
    await close.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('row', { name: /Test Captain/ })).toBeFocused();
  });
}

test.describe('workspace navigation on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('header drawer scrolls vertically between pinned controls and preserves navigation', async ({ page }) => {
    await page.addInitScript(sessionUser => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
    }, user);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/helpdesk/leads') {
        return route.fulfill({ json: { success: true, leads: Array.from({ length: 12 }, (_, index) => ({
          ...lead, id: String(index), account_id: String(index),
        })), total: 12, page: 1 } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
      return url.origin === origin ? route.continue() : route.abort();
    });

    await page.goto(`${origin}/dashboard/#admin/leads`);
    await expect(page.getByRole('heading', { name: 'Manage leads', exact: true })).toBeVisible();
    const header = page.getByRole('banner');
    const trigger = header.getByRole('button', { name: 'Open workspace menu' });
    const dialog = page.getByRole('dialog', { name: 'Workspace menu' });
    const navigation = dialog.getByRole('navigation', { name: 'Workspace navigation' });
    const close = dialog.getByRole('button', { name: 'Close workspace menu' });
    const signOut = dialog.getByRole('button', { name: 'Sign Out', exact: true });
    await expect(header.getByRole('button', { name: 'Event Announcements & Alerts' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Sign Out', exact: true })).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Workspace navigation' })).toHaveCount(0);

    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(close).toBeFocused();
    await expect(dialog.getByRole('button', { name: /Event Operations SUPER ADMIN/ })).toBeVisible();
    await expect(navigation.locator('[aria-current="page"]')).toContainText('CRM Leads');
    const footer = await signOut.boundingBox();
    const pinnedTop = await close.boundingBox();
    await navigation.evaluate(element => { element.scrollTop = 0; });
    const box = await navigation.boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    const before = await page.evaluate(() => window.scrollY);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at === undefined ? [] : [{ x, y: at }] });
    await touch('touchStart', y);
    for (let i = 1; i <= 6; i++) await touch('touchMove', y - i * 18);
    await touch('touchEnd');
    await expect.poll(() => navigation.evaluate(element => element.scrollTop)).toBeGreaterThan(20);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    expect((await signOut.boundingBox()).y).toBe(footer.y);
    expect((await close.boundingBox()).y).toBe(pinnedTop.y);
    expect(footer.y + footer.height).toBeLessThanOrEqual(667);

    await page.keyboard.press('Shift+Tab');
    await expect(signOut).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await trigger.click();
    await navigation.getByRole('button', { name: 'Registration Follow-up', exact: true }).click();
    await expect(page).toHaveURL(/#admin\/registrationFollowUp$/);
    await expect(dialog).toHaveCount(0);
    await trigger.click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeHidden();
    await expect(page.getByRole('navigation', { name: 'Workspace navigation' })).toBeVisible();
    await expect(header.getByRole('button', { name: 'Sign Out', exact: true })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe('hidden');
  });
});

test('drawer Sign Out stays reachable on a short landscape screen', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await page.addInitScript(sessionUser => {
    if (!location.pathname.includes('dashboard')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
  }, user);
  let signOutRequests = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/logout') {
      signOutRequests++;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin`);
  await page.getByRole('button', { name: 'Open workspace menu' }).click();
  const dialog = page.getByRole('dialog', { name: 'Workspace menu' });
  const navigation = dialog.getByRole('navigation', { name: 'Workspace navigation' });
  const signOut = dialog.getByRole('button', { name: 'Sign Out', exact: true });
  const close = dialog.getByRole('button', { name: 'Close workspace menu' });
  expect(await navigation.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight > 60)).toBe(true);
  await expect.poll(() => isReachable(close)).toBe(true);
  await expect.poll(() => isReachable(signOut)).toBe(true);
  await signOut.click();
  await expect(page).toHaveURL(/\/login\/$/);
  expect(signOutRequests).toBe(1);
});
