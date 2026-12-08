import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'fixture-captain', email: 'captain@example.test', fullName: 'Test Captain', role: 'captain', isSystemToken: true };

for (const [width, height] of [[280, 600], [320, 568], [667, 375], [768, 1024]]) {
  test(`registration roster fields fit and retain labels at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(sessionUser => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    }, user);
    const submitted = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/config') {
        return route.fulfill({ json: { success: true, config: { status: 'REGISTRATION_OPEN' } } });
      }
      if (url.pathname === '/api/colleges') {
        return route.fulfill({ json: { success: true, colleges: [{ id: 'test-college', name: 'Fixture College' }] } });
      }
      if (url.pathname.startsWith('/api/')) {
        if (route.request().method() === 'POST' && url.pathname === '/api/registrations') submitted.push(url.pathname);
        return route.fulfill({ json: { success: true, user, team: null } });
      }
      return url.origin === origin ? route.continue() : route.abort();
    });

    await page.goto(`${origin}/dashboard/#register`);
    await page.getByRole('textbox', { name: /TEAM \/ SQUAD NAME/ }).fill('Layout Test Team');
    await page.getByRole('textbox', { name: /PROBLEM STATEMENT \/ PROJECT TITLE/ }).fill('Make public transport easier to navigate');
    await page.getByRole('button', { name: /Continue to Squad Roster/ }).click();
    await page.getByRole('button', { name: /Add Teammate Now/ }).click();
    const roster = page.locator('.roster-card');
    await expect(roster).toHaveCount(2);
    for (const card of await roster.all()) {
      const overflow = await card.locator('.roster-grid').evaluate(el => el.scrollWidth - el.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      for (const name of ['Full Name *', 'Email Address *', 'Phone Number *', 'Current institution *']) {
        await expect(card.getByLabel(name, { exact: true })).toBeVisible();
      }
    }
    const teammate = roster.nth(1);
    await teammate.getByLabel('Full Name *', { exact: true }).fill('Teammate Fixture');
    await expect(teammate.getByLabel('Full Name *', { exact: true })).toHaveValue('Teammate Fixture');
    const institution = teammate.getByRole('combobox', { name: 'Current institution *', exact: true });
    await institution.fill('Fixture');
    await expect(page.getByRole('option', { name: /Fixture College/ })).toBeVisible();
    await institution.press('ArrowDown');
    await institution.press('Enter');
    await expect(institution).toHaveValue('Fixture College');
    await teammate.getByRole('button', { name: /Remove/ }).click();
    await expect(roster).toHaveCount(1);
    expect(submitted).toEqual([]);
  });
}
