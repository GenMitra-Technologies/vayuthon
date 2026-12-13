import { expect, test } from '@playwright/test';

test('admin follow-up keeps a pending email action isolated when switching queues', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let emails = 0;
  let reminders = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 0, unpaid: 2, pendingSquad: 1, waitlisted: 0 },
      pendingSquads: [{ id: 'account', fullName: 'Test Account', email: 'account@example.test', role: 'participant' }],
      unpaid: [
        { id: 'squad', teamName: 'Test Squad', captainName: 'Test Captain', captainEmail: 'captain@example.test', status: 'pending_payment', registrationStage: 'payment_pending', remindersSentCount: 0 },
        { id: 'created', teamName: 'Saved Squad', captainName: 'Saved Captain', captainEmail: 'saved@example.test', status: 'pending_payment', registrationStage: 'squad_created', remindersSentCount: 0 },
      ],
    } });
    if (url.pathname.endsWith('/pending-squad/account/email')) {
      emails++;
      await gate;
      return route.fulfill({ json: { success: true, message: 'Fixture account email acknowledged.' } });
    }
    if (url.pathname.endsWith('/squad/remind')) {
      reminders++;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/registrationFollowUp`);
  await page.getByRole('button', { name: 'Email', exact: true }).click();
  const reminder = page.getByRole('button', { name: 'Send reminder to Test Squad' });
  try {
    await expect.poll(() => emails).toBe(1);
    await page.getByRole('button', { name: /Squad Created/ }).click();
    await expect(page.getByText('Saved Squad', { exact: true })).toBeVisible();
    await expect(reminder).toHaveCount(0);
    await page.getByRole('button', { name: /Payment Pending/ }).click();
    await expect(page.getByText('Saved Squad', { exact: true })).toHaveCount(0);
    await expect(reminder).toBeDisabled();
  } finally { release(); }
  await expect(page.getByText('Fixture account email acknowledged.')).toBeVisible();
  await expect(reminder).toBeEnabled();
  expect(reminders).toBe(0);
});

test('admin previews selected or all eligible account emails before queueing', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  const id1 = '10000000-0000-4000-8000-000000000001';
  const id2 = '10000000-0000-4000-8000-000000000002';
  const digest = 'c'.repeat(32);
  const requests = [];
  await page.setViewportSize({ width: 360, height: 680 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 0, unpaid: 0, pendingSquad: 2, waitlisted: 0 },
      pendingSquads: [
        { id: id1, fullName: 'Test Account', email: 'account@example.test', phone: '9999999999', role: 'participant' },
        { id: id2, fullName: 'Other Account', email: 'other@example.test', phone: '9111111111', role: 'captain' },
      ],
      unpaid: [],
    } });
    if (url.pathname.endsWith('/pending-squad/bulk-email')) {
      const input = route.request().postDataJSON();
      requests.push(input);
      if (input.digest && requests.length === 2) {
        return route.fulfill({ status: 409, json: { success: false, error: 'Eligible recipients changed. Preview them again before sending.' } });
      }
      if (input.digest && requests.length === 4) {
        return route.fulfill({ status: 503, json: { success: false, error: 'Could not confirm this email batch.' } });
      }
      if (input.digest) return route.fulfill({ json: { success: true, queued: true, count: 2 } });
      return route.fulfill({ json: {
        success: true, digest, count: input.audience.scope === 'all' ? 2 : 1,
        subject: 'Complete your squad registration', message: 'Review the registration guide.', link: 'https://example.test/how-to-register',
      } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/registrationFollowUp`);
  const selected = page.getByRole('button', { name: 'Email selected' });
  await expect(selected).toBeDisabled();
  const email = page.getByRole('button', { name: 'Email', exact: true }).first();
  const call = page.getByRole('link', { name: 'Call', exact: true }).first();
  const emailSize = await email.boundingBox();
  const callSize = await call.boundingBox();
  expect(emailSize?.width).toBe(callSize?.width);
  expect(emailSize?.height).toBe(callSize?.height);
  await page.getByRole('checkbox', { name: 'Select Test Account for email' }).check();
  await selected.click();
  const preview = page.getByRole('dialog', { name: 'Review registration email' });
  await expect(preview.getByText('1 recipient', { exact: true })).toBeVisible();
  await expect(preview.getByText('Complete your squad registration')).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(requests[0].audience).toEqual({ scope: 'selected', ids: [id1] });
  expect(requests[0]).not.toHaveProperty('digest');
  await preview.getByRole('button', { name: 'Queue 1 email' }).click();
  await expect(page.getByText('Eligible recipients changed. Preview them again before sending.')).toBeVisible();
  await expect(preview).toHaveCount(0);
  expect(requests[1]).toEqual({ ...requests[0], digest });
  await page.getByRole('button', { name: 'Email all eligible' }).click();
  await expect(preview.getByText('2 recipients', { exact: true })).toBeVisible();
  expect(requests[2].audience).toEqual({ scope: 'all' });
  await preview.getByRole('button', { name: 'Queue 2 emails' }).click();
  await expect(preview.getByRole('alert')).toContainText('Check the same request');
  await preview.getByRole('button', { name: 'Close for now' }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Email all eligible' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume email confirmation' }).click();
  await preview.getByRole('button', { name: 'Retry same request' }).click();
  await expect(page.getByText(/Queued 2 emails for delivery/)).toBeVisible();
  expect(requests[3]).toEqual({ ...requests[2], digest });
  expect(requests[4]).toEqual(requests[3]);
  await expect(selected).toBeDisabled();
});

test('admin can read and refresh the paginated waitlist without sending notifications', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  const waitlist = Array.from({ length: 21 }, (_, i) => ({
    id: `waitlist-${i}`,
    name: `Contact ${i + 1}`,
    email: `contact${i + 1}@example.test`,
    phone: '9999999999',
    squadDetails: i === 20 ? {} : { teamName: `Waitlist Squad ${i + 1}` },
    status: i === 20 ? 'notified' : 'waiting',
    createdAt: '2026-12-12T10:00:00Z',
    ...(i === 20 && { notifiedAt: '2026-12-12T11:00:00Z' }),
  }));
  let reads = 0;
  const writes = [];
  await page.setViewportSize({ width: 360, height: 680 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', async route => {
    const { pathname, origin: requestOrigin } = new URL(route.request().url());
    if (/^\/api\/admin\/(unpaid-registrations|waitlist)/.test(pathname) && route.request().method() !== 'GET') {
      writes.push(pathname);
      return route.fulfill({ status: 500, json: { success: false } });
    }
    if (pathname === '/api/admin/unpaid-registrations') {
      reads++;
      if (reads === 2) return route.fulfill({ status: 503, json: { success: false, error: 'Waitlist temporarily unavailable.' } });
      return route.fulfill({ json: {
        success: true, counts: { confirmed: 0, unpaid: 0, pendingSquad: 0, waitlisted: reads === 1 ? 21 : 0 },
        pendingSquads: [], unpaid: [], waitlist: reads === 1 ? waitlist : [],
      } });
    }
    if (pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return requestOrigin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/registrationFollowUp`);
  const waitlistButton = page.getByRole('button', { name: /Waitlist Currently waiting for a spot 21/i });
  await waitlistButton.click();
  await expect(waitlistButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Waitlist', exact: true })).toBeVisible();
  await expect(page.getByText('Waitlist Squad 1', { exact: true })).toBeVisible();
  await expect(page.getByText('contact1@example.test')).toBeVisible();
  await expect(page.getByText('Contact 21', { exact: true })).toHaveCount(0);
  const pager = page.getByRole('navigation', { name: 'Waitlist pagination' });
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Contact 21', { exact: true })).toBeVisible();
  await expect(page.getByText('Notified', { exact: true })).toBeVisible();
  await expect(page.getByText('Notified on')).toBeVisible();
  await expect(page.getByText(/4:30.*IST/)).toBeVisible();
  await expect(page.getByRole('button', { name: /send reminder|notify waitlist|email all/i })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(reads).toBe(1);
  await page.getByRole('button', { name: 'Refresh waitlist' }).click();
  await expect(page.getByText('Waitlist temporarily unavailable.')).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('No waitlist signups yet')).toBeVisible();
  await expect(pager).toHaveCount(0);
  expect(reads).toBe(3);
  expect(writes).toEqual([]);
});

test('Waitlist registration grants require review and reflect the saved grant', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  const entry = {
    id: '20000000-0000-4000-8000-000000000001', name: 'Waitlist Captain',
    email: 'captain@example.test', status: 'waiting',
  };
  let grants = 0;
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 1, unpaid: 0, pendingSquad: 0, waitlisted: grants > 0 ? 0 : 1 },
      pendingSquads: [], unpaid: [], waitlistGrantsAvailable: true,
      waitlist: [{ ...entry, ...(grants > 0 ? { registrationGrant: 'granted', queue: 'granted' } : { queue: 'active' }) }],
    } });
    if (url.pathname === `/api/admin/waitlist/${entry.id}/grant-registration`) {
      expect(route.request().method()).toBe('POST');
      grants++;
      return route.fulfill({ json: { success: true } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(`${origin}/dashboard/#admin/registrationFollowUp`);
  await page.getByRole('button', { name: /Waitlist Currently waiting/ }).click();
  await page.getByRole('button', { name: 'Grant registration', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Grant one squad registration' });
  await expect(dialog.getByText(/captain@example.test/)).toBeVisible();
  expect(grants).toBe(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  expect(grants).toBe(0);
  await page.getByRole('button', { name: 'Grant registration', exact: true }).click();
  await dialog.getByRole('button', { name: 'Grant registration', exact: true }).click();
  await expect(page.getByText('Registration granted', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Grant registration', exact: true })).toHaveCount(0);
  expect(grants).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('active waitlist excludes existing squads and keeps history read-only', async ({ page }) => {
  const origin = 'http://127.0.0.1:4321';
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/admin/unpaid-registrations') return route.fulfill({ json: {
      success: true, counts: { confirmed: 1, unpaid: 0, pendingSquad: 0, waitlisted: 1 },
      pendingSquads: [], unpaid: [], waitlistGrantsAvailable: true,
      waitlist: [
        { id: 'old', name: 'Existing squad captain', email: 'existing@example.test', status: 'registered', queue: 'history' },
        { id: 'grant', name: 'Granted captain', email: 'granted@example.test', status: 'notified', queue: 'granted', registrationGrant: 'granted' },
        { id: 'pending', name: 'Waiting captain', email: 'waiting@example.test', status: 'waiting', queue: 'active' },
      ],
    } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true, user } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/registrationFollowUp');
  await page.getByRole('button', { name: /Waitlist Currently waiting for a spot 1/i }).click();
  const filters = page.getByRole('group', { name: 'Waitlist views' });
  await expect(filters.getByRole('button', { name: /Active queue.*1/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Waiting captain', { exact: true })).toBeVisible();
  await expect(page.getByText('Existing squad captain')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Grant registration', exact: true })).toHaveCount(1);
  await filters.getByRole('button', { name: /History.*1/ }).click();
  await expect(page.getByText('Existing squad captain')).toBeVisible();
  await expect(page.getByText('Squad exists')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Grant registration', exact: true })).toHaveCount(0);
  await filters.getByRole('button', { name: /Granted.*1/ }).click();
  await expect(page.getByText('Granted captain')).toBeVisible();
  await expect(page.getByText('Registration granted', { exact: true })).toBeVisible();
});
