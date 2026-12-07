import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('plans page keeps both sets of buttons and the deadline in sync with live registration', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00Z'));
  let config = {
    status: 'REGISTRATION_OPEN',
    registrationCloseAt: '2026-12-15T12:30:00Z',
    registrationPlans: [{ id: 'team_pass_meals', active: false }],
  };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config } });
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/plans/');
  const meals = page.locator('[data-registration-plan-link="team_pass_meals"]');
  const standard = page.locator('[data-registration-plan-link="team_pass"]');
  const status = page.locator('[data-plan-registration-status]');
  const href = plan => '/dashboard?action=register&plan=' + plan;
  const checkButtons = async (links, { label, plan }) => {
    await expect(links).toHaveCount(2);
    for (const link of await links.all()) {
      if (label) {
        await expect(link).toHaveText(label);
        await expect(link).toHaveAttribute('aria-disabled', 'true');
        await expect(link).not.toHaveAttribute('href');
      } else {
        await expect(link).toHaveAttribute('href', href(plan));
        await expect(link).not.toHaveAttribute('aria-disabled');
        await expect(link).not.toHaveAttribute('tabindex');
      }
    }
  };
  const refresh = async (patch) => {
    config = { ...config, ...patch };
    await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/config'),
      page.evaluate(() => window.dispatchEvent(new Event('focus'))),
    ]);
  };

  await expect(status).toHaveText(/Registration closes 15 Dec 2026, 6:00\s*pm IST\./i);
  await checkButtons(meals, { label: 'Sold out' });
  await checkButtons(standard, { plan: 'team_pass' });

  await refresh({ registrationCapacity: { full: true, limit: 100, confirmed: 100, remaining: 0 } });
  await expect(status).toContainText('Paid squad slots are full');
  await checkButtons(standard, { label: 'Registration Full' });
  await checkButtons(meals, { label: 'Registration Full' });

  await refresh({ registrationCloseAt: '2026-12-05T09:30:00Z' });
  await expect(status).toHaveText('Registration is closed.');
  await checkButtons(standard, { label: 'Registration Closed' });
  await checkButtons(meals, { label: 'Registration Closed' });

  await refresh({
    registrationCapacity: null,
    registrationCloseAt: null,
    registrationPlans: [{ id: 'team_pass_meals', active: true }],
  });
  await expect(status).toContainText('The closing time has not been announced.');
  await checkButtons(standard, { plan: 'team_pass' });
  await checkButtons(meals, { plan: 'team_pass_meals' });
  await expect(meals).toHaveText([
    'Register with Team Pass + Meals (₹1,199) →',
    'Register Team Pass + Meals (₹1,199) →',
  ]);
});
