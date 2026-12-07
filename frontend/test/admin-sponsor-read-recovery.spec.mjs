import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
const sponsor = { id: 'fixture', name: 'Fixture Sponsor', tier: 'partner', display_order: 1, is_active: false };
const flag = 'show_partnership_categories_with_sponsors';

test('sponsor records, display preference, and inquiries recover independently', async ({ page }) => {
  let configAvailable = false;
  let inquiryAvailable = false;
  const reads = { config: 0, inquiries: 0, sponsors: 0 };
  const writes = [];
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const ok = fields => route.fulfill({ json: { success: true, ...fields } });
    const unavailable = () => route.fulfill({ status: 503, json: { success: false } });
    if (url.pathname === '/api/admin/sponsors') {
      reads.sponsors++;
      return ok({ sponsors: [sponsor] });
    }
    if (url.pathname === '/api/admin/sponsor-inquiries') {
      reads.inquiries++;
      return inquiryAvailable ? ok({ inquiries: [] }) : unavailable();
    }
    if (url.pathname === '/api/admin/config') {
      if (route.request().method() === 'PATCH') {
        const payload = route.request().postDataJSON();
        writes.push(payload);
        return ok({ config: payload });
      }
      reads.config++;
      return configAvailable ? ok({ config: { [flag]: true } }) : unavailable();
    }
    return ok({ user });
  });
  await page.goto(origin + '/dashboard/#admin/sponsors');
  await expect(page.getByText(sponsor.name, { exact: true })).toBeVisible();
  await expect(page.getByText('Couldn’t load sponsorship inquiries.')).toBeVisible();
  await expect(page.getByText('No sponsorship inquiries yet.')).toHaveCount(0);
  await expect(page.getByText('Couldn’t load the partnership display preference.')).toBeVisible();
  const setting = page.getByRole('checkbox', { name: /Keep partnership opportunity cards/ });
  await expect(setting).toHaveCount(0);
  expect(writes).toHaveLength(0);
  await page.getByRole('button', { name: /Add Sponsor/ }).click();
  const draft = page.getByRole('textbox', { name: /Sponsor name/ });
  await draft.fill('Unsaved draft');

  configAvailable = true;
  await page.getByRole('button', { name: 'Retry display preference' }).click();
  await expect(setting).toBeChecked();
  await expect(draft).toHaveValue('Unsaved draft');
  expect(reads).toEqual({ config: 2, inquiries: 1, sponsors: 1 });
  await setting.click();
  await expect(page.getByText('Partnership categories display preference saved.')).toBeVisible();
  await expect(setting).not.toBeChecked();
  expect(writes).toEqual([{ [flag]: false }]);

  inquiryAvailable = true;
  await page.getByRole('button', { name: 'Retry sponsorship inquiries' }).click();
  await expect(page.getByText('No sponsorship inquiries yet.')).toBeVisible();
  await expect(page.getByText('Partnership categories display preference saved.')).toBeVisible();
  await expect(draft).toHaveValue('Unsaved draft');
  expect(reads).toEqual({ config: 2, inquiries: 2, sponsors: 1 });
});
