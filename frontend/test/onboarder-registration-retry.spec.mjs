import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };

async function mockDashboard(page, respond, sessionUser = user) {
  await page.addInitScript((user) => {
    if (sessionStorage.getItem('test-session-seeded')) return;
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    sessionStorage.setItem('test-session-seeded', 'true');
  }, sessionUser);
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return respond(route, url);
    return url.origin === origin ? route.continue() : route.abort();
  });
}

test('the onboarding desk can retry loading settings and keep a failed captain draft', async ({ page }) => {
  const onboarder = { id: 'onboarder-test', email: 'desk@example.test', fullName: 'Test Onboarder', role: 'onboarder', profileComplete: true };
  let configUnavailable = true;
  const submissions = [];
  await mockDashboard(page, (route, url) => {
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: onboarder } });
    if (url.pathname === '/api/onboarder/config') {
      if (configUnavailable) return route.fulfill({ status: 503, json: { success: false, error: 'Settings temporarily unavailable.' } });
      return route.fulfill({ json: { success: true, spotRegistration: { enabled: true, plans: [], currency: 'INR', minTeamSize: 1, maxTeamSize: 5, paymentMode: 'both' } } });
    }
    if (url.pathname === '/api/onboarder/captains') {
      submissions.push(route.request().postDataJSON());
      return submissions.length === 1
        ? route.fulfill({ status: 503, json: { success: false, error: 'Account service temporarily unavailable.' } })
        : route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ json: { success: true } });
  }, onboarder);
  await page.goto(`${origin}/dashboard/#onboarder`);
  await expect(page.getByRole('alert').filter({ hasText: 'Settings temporarily unavailable.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Desk Consent Station' })).toBeVisible();
  configUnavailable = false;
  await page.getByRole('button', { name: 'Retry registration settings' }).click();
  const name = page.getByLabel('Captain full name');
  const email = page.getByLabel('Email address');
  const submit = page.getByRole('button', { name: /Create captain account/ });
  await name.fill('Test Captain');
  await email.fill('captain@example.test');
  await page.getByLabel('Phone number').fill('9876543210');
  await page.getByLabel('Temporary password').fill('Fake-Test-Password12!');
  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Account service temporarily unavailable.' })).toBeVisible();
  await expect(email).toHaveValue('captain@example.test');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText(/Captain account created for captain@example.test/)).toBeVisible();
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toEqual(submissions[0]);
});
