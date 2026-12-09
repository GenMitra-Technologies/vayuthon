import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
for (const { role, route, blocked } of [
  { role: 'super_admin', route: '#admin/leads', blocked: false },
  { role: 'helpdesk', route: '#helpdeskLeads', blocked: false },
  { role: 'helpdesk', route: '#helpdeskLeads', blocked: true },
]) {
  test(`CRM outreach drafts: ${role}, opted out = ${blocked}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 });
    const user = { id: 'staff', role, fullName: 'Fixture Agent', email: 'staff@example.test', isSystemToken: true };
    const lead = { id: 'crm-squad', account_id: 'crm-squad', account_type: 'squad',
      captain_name: 'Synthetic Captain', captain_email: 'captain@example.test', captain_phone: '9876543210',
      registration_stage: 'payment_pending', status: 'pending_payment', unsubscribed_from_reminders: blocked,
      notes: [{ id: 'prior', kind: 'contact', channel: 'call', stage: 'contacted',
        author_id: 'staff', created_at: '2026-12-09T10:00:00Z' }],
    };
    const writes = [];
    await page.addInitScript(u => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(u));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
    }, user);
    await page.route('**/*', async request => {
      const url = new URL(request.request().url());
      const method = request.request().method();
      if (url.pathname.startsWith('/api/') && ['PUT', 'POST', 'PATCH', 'DELETE'].includes(method)) writes.push(url.pathname);
      if (url.pathname === '/api/helpdesk/leads/owners') return request.fulfill({ json: { success: true, viewerId: user.id, owners: [{ id: user.id, name: user.fullName }] } });
      if (url.pathname === '/api/helpdesk/leads') return request.fulfill({ json: { success: true, leads: [lead], page: 1, total: 1 } });
      if (url.pathname === '/api/helpdesk/leads/crm-squad/payment-guidance') return request.fulfill({ json: { success: true, guidance: { paymentState: 'checkout_started', planAction: 'cancel_cashfree' } } });
      if (url.pathname.startsWith('/api/')) return request.fulfill({ json: { success: true, user } });
      return url.origin === origin ? request.continue() : request.abort();
    });
    await page.goto(`${origin}/dashboard/${route}`);
    await page.getByRole('row', { name: /Synthetic Captain/ }).press('Enter');
    const editor = page.getByRole('dialog', { name: 'Lead account details' });
    await expect(editor.getByText(/Last logged contact:.*Call.*IST.*Fixture Agent/)).toBeVisible();
    await editor.locator('summary').filter({ hasText: 'Outreach drafts' }).click();
    if (blocked) {
      await expect(editor.getByText(/This squad opted out/)).toBeVisible();
      await expect(editor.getByRole('link', { name: 'Open WhatsApp draft' })).toHaveCount(0);
    } else {
      const draft = editor.getByRole('textbox', { name: 'Draft message', exact: true });
      const channel = editor.getByLabel('Outreach channel');
      await expect(draft).toHaveValue(/please don’t pay again/);
      await draft.fill('Edited WhatsApp message & question');
      await expect(editor.getByRole('link', { name: 'Open WhatsApp draft' })).toHaveAttribute('href', 'https://wa.me/919876543210?text=Edited%20WhatsApp%20message%20%26%20question');
      await editor.getByRole('button', { name: 'Copy message' }).click();
      await expect(editor.getByText('Draft text copied. Nothing was sent or logged.')).toBeVisible();
      await channel.selectOption('email');
      await expect(editor.getByRole('link', { name: 'Open email draft' })).toHaveAttribute('href', /^mailto:captain@example\.test\?subject=/);
      await channel.selectOption('call');
      await expect(editor.getByRole('textbox', { name: 'Call script' })).toHaveValue(/verify it before suggesting another payment/);
      await channel.selectOption('whatsapp');
      await expect(draft).toHaveValue('Edited WhatsApp message & question');
      await editor.getByRole('button', { name: 'Reset template' }).click();
      await expect(draft).toHaveValue(/please don’t pay again/);
    }
    await expect(editor.getByLabel('Log completed contact')).toHaveValue('');
    expect(writes).toEqual([]);
  });
}
