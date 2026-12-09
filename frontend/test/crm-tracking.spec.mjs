import { expect, test } from '@playwright/test';

for (const view of [
  { role: 'super_admin', route: '#admin/leads', viewport: { width: 1280, height: 800 } },
  { role: 'helpdesk', route: '#helpdeskLeads', viewport: { width: 360, height: 670 } },
]) {
  test(`CRM follow-up tracking works in ${view.role}`, async ({ page }) => {
    await page.setViewportSize(view.viewport);
    const origin = 'http://127.0.0.1:4321';
    const opsId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const squadId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const user = { id: opsId, email: 'agent@example.test', fullName: 'Test Agent', role: view.role, isSystemToken: true };
    const lead = {
      id: squadId, account_id: squadId, account_type: 'squad', captain_name: 'Test Captain', captain_phone: '9999999999',
      team_name: 'Test Squad', status: 'pending_payment', registration_stage: 'squad_created',
      created_at: '2026-12-03T09:00:00.000Z', account_created_at: '2026-12-01T09:00:00.000Z',
      notes: [{ id: 'prior', note: 'Earlier account follow-up', author_id: opsId, created_at: '2026-12-02T09:00:00.000Z' }],
    };
    let tracking = null;
    let guidanceReads = 0;
    const queries = [];
    const writes = [];
    await page.addInitScript((user) => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    }, user);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/helpdesk/leads/owners') return route.fulfill({ json: { success: true, viewerId: opsId, owners: [{ id: opsId, name: 'Test Agent' }] } });
      if (url.pathname === '/api/helpdesk/leads') {
        queries.push(url.searchParams.get('queue'));
        const list = url.searchParams.get('queue') === 'mine' && !tracking ? [] : [{ ...lead, lead: tracking, notes: [...lead.notes, ...(tracking?.notes || [])] }];
        return route.fulfill({ json: { success: true, leads: list, page: 1, total: list.length } });
      }
      if (url.pathname === `/api/helpdesk/leads/${squadId}/payment-guidance`) {
        guidanceReads++;
        if (guidanceReads === 1) return route.fulfill({ status: 503, json: { success: false } });
        return route.fulfill({ json: { success: true, guidance: { paymentState: 'checkout_started', planAction: 'cancel_cashfree' } } });
      }
      if (url.pathname === `/api/helpdesk/leads/${squadId}` && route.request().method() === 'PUT') {
        const body = route.request().postDataJSON();
        writes.push(body);
        tracking = { owner_id: body.ownerId, stage: body.stage, next_follow_up_at: body.nextFollowUpAt,
          follow_up_time: body.followUpTime, updated_at: '2026-12-04T09:00:00.000Z',
          notes: [{ id: 'latest', kind: 'contact', stage: body.stage, channel: body.channel, note: body.note, author_id: opsId, created_at: '2026-12-04T09:00:00.000Z' }] };
        return route.fulfill({ json: { success: true, lead: tracking } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(`${origin}/dashboard/${view.route}`);
    const row = page.getByRole('row', { name: /Test Captain/ });
    await expect(row).toBeVisible();
    if (view.role === 'helpdesk') {
      expect(await page.locator('.helpdesk-leads-table-wrap').evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    }
    await row.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Lead account details' });
    await expect(dialog.getByText('Account created', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Earlier account follow-up')).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'WhatsApp' })).toBeVisible();
    await expect(dialog.getByText('Payment guidance couldn’t be loaded.', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: 'Retry payment guidance' }).click();
    await expect(dialog.getByText('Checkout started · payment not confirmed')).toBeVisible();
    await expect(dialog.getByText('Cancel checkout & change plan')).toBeVisible();
    await expect(dialog.getByText('Cashfree must confirm', { exact: false })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel checkout & change plan' })).toHaveCount(0);
    expect(writes).toHaveLength(0);
    await dialog.getByLabel('Lead owner').selectOption(opsId);
    await dialog.getByLabel('Follow-up status').selectOption('follow_up');
    await dialog.getByLabel('Next follow-up date (IST)').fill('2026-12-12');
    await dialog.getByLabel('Time (IST, optional)').fill('14:30');
    await dialog.getByLabel('Log completed contact').selectOption('call');
    await dialog.getByLabel('Internal note').fill('Agreed to call back after class.');
    await dialog.getByRole('button', { name: 'Save follow-up' }).click();
    await expect(dialog.getByText('Lead details saved.')).toBeVisible();
    await expect(dialog.getByText('Call logged · Callback scheduled')).toBeVisible();
    await expect(dialog.getByText('Earlier account follow-up')).toBeVisible();
    expect(writes).toEqual([{ stage: 'follow_up', nextFollowUpAt: '2026-12-12', followUpTime: '14:30',
      ownerId: opsId, channel: 'call', expectedUpdatedAt: null, note: 'Agreed to call back after class.' }]);
    await dialog.getByRole('button', { name: 'Close lead details' }).click();
    await page.getByLabel('Follow-up queue').selectOption('mine');
    await expect.poll(() => queries.at(-1)).toBe('mine');
    await expect(row).toContainText('Test Agent');
    await expect(row).toContainText('Callback scheduled');
  });
}
