import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'fixture-helpdesk', email: 'helpdesk@example.test', fullName: 'Fixture Helpdesk', role: 'helpdesk', isSystemToken: true };
const squad = {
  id: 'fixture-alpha-id', team_name: 'Fixture Alpha', status: 'pending_payment', registration_plan: 'team_pass',
  payments: [{ order_id: 'fixture-onsite-order', provider: 'cash_on_site', status: 'created', amount: 499, currency: 'INR' }],
};

async function mount(page, reply) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.startsWith('/api/')) return reply(url, route) || route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#helpdesk');
  const input = page.getByRole('textbox', { name: 'Search squad accounts' });
  return async query => {
    await input.fill(query);
    await page.getByRole('button', { name: 'Find squad' }).click();
  };
}

test('helpdesk can retry loading payment options and clears old account results on a failed search', async ({ page }) => {
  let loads = 0;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => { throw new Error('Clipboard permission denied'); } },
    });
  });
  const search = await mount(page, (url, route) => {
    if (url.pathname === '/api/helpdesk/payment-options') {
      if (++loads === 1) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, gateways: ['cashfree'] } });
    }
    if (url.pathname === '/api/helpdesk/squads/search') {
      if (url.searchParams.get('q') === 'Alpha') return route.fulfill({ json: { success: true, squads: [squad] } });
      return route.fulfill({ status: 503, json: { success: false, error: 'Squad lookup temporarily unavailable.' } });
    }
    if (url.pathname === '/api/helpdesk/payment-links') {
      return route.fulfill({ json: { success: true, provider: 'cashfree', amount: 499, currency: 'INR',
        paymentUrl: 'https://example.test/fixture-payment', expiresAt: '2026-12-15T18:45:00Z' } });
    }
  });

  await search('Alpha');
  await expect(page.getByRole('heading', { name: squad.team_name })).toBeVisible();
  await expect(page.getByText('Could not load payment options.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry payment options' }).click();
  await expect(page.getByRole('button', { name: 'Create payment link' })).toBeEnabled();
  expect(loads).toBe(2);
  await page.getByRole('button', { name: 'Create payment link' }).click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText(/Could not copy automatically/)).toBeVisible();

  await search('Beta');
  await expect(page.getByText('Squad lookup temporarily unavailable.')).toBeVisible();
  await expect(page.getByRole('heading', { name: squad.team_name })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Record collection' })).toHaveCount(0);
});

test('helpdesk keeps a recorded collection visible when the account refresh fails', async ({ page }) => {
  const searches = [];
  const search = await mount(page, (url, route) => {
    if (url.pathname === '/api/helpdesk/payment-options') {
      return route.fulfill({ json: { success: true, gateways: [] } });
    }
    if (url.pathname === '/api/helpdesk/squads/search') {
      searches.push(url.searchParams.get('q'));
      if (searches.length === 1) return route.fulfill({ json: { success: true, squads: [squad] } });
      return route.fulfill({ status: 503, json: { success: false } });
    }
    if (url.pathname === '/api/helpdesk/cash-payments/fixture-onsite-order/confirm') {
      return route.fulfill({ json: { success: true, message: 'Collection recorded.' } });
    }
  });

  await search('Alpha');
  await page.getByRole('button', { name: 'Record collection' }).click();
  await expect(page.getByText(/Collection recorded\. The squad could not be refreshed/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record collection' })).toHaveCount(0);
  expect(searches).toEqual(['Alpha', squad.id]);
});
