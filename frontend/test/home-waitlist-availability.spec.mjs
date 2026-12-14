import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const destination = '/dashboard?action=register';

for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
  test(`homepage primary actions switch from waitlist to next-edition interest at the cutoff at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.install({ time: new Date('2026-12-15T18:28:20Z') });
    const config = {
      status: 'REGISTRATION_OPEN',
      registrationCloseAt: '2026-12-15T18:29:00Z',
      registrationCapacity: { full: true, confirmed: 63, limit: 63, remaining: 0 },
    };
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(origin);
    const hero = page.locator('[data-cfg="reg-cta"]');
    const final = page.locator('[data-cfg="final-reg-cta"]');
    const carousel = page.locator('[data-cfg="carousel-reg-cta"]');
    for (const action of [hero, final, carousel]) {
      await expect(action).toContainText('Join the waitlist');
      await expect(action).toHaveAttribute('href', destination);
    }
    await expect(hero).toBeVisible();
    await expect(page.locator('.enroll-payment-note')).toHaveText('Joining the waitlist does not reserve a spot.');
    await expect(page.locator('[data-registration-capacity]')).toHaveText('Registration full');
    await expect(page.locator('#registrationCountdownLabel')).toHaveText('Registration full');

    // The server response still says full and open; the current page must close on time.
    await page.clock.fastForward(45_000);
    for (const action of [hero, final]) {
      await expect(action).toContainText('Register interest for the next edition');
      await expect(action).toHaveAttribute('href', '/next-edition/');
    }
    await expect(carousel).toContainText('Registration Closed');
    await expect(carousel).not.toHaveAttribute('href');
    await expect(page.locator('#registrationCountdownLabel')).toHaveText('Registration closed');
    await expect(page.locator('[data-registration-capacity]')).toBeHidden();
    await expect(page.locator('#registration-alert')).toBeHidden();
    await expect(page.locator('.enroll-payment-note')).toBeEmpty();
  });
}

for (const { limit, confirmed, remaining, message } of [
  { limit: 100, confirmed: 79, remaining: 21, message: '' },
  { limit: 100, confirmed: 80, remaining: 20, message: 'Limited slots · 20 left' },
  { limit: 100, confirmed: 99, remaining: 1, message: 'Limited slots · 1 left' },
  { limit: null, confirmed: 80, remaining: null, message: '' },
]) {
  test(`homepage capacity messaging for ${confirmed} confirmations and ${remaining} remaining`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.clock.install({ time: new Date('2026-12-13T04:00:00Z') });
    const config = {
      status: 'REGISTRATION_OPEN',
      registrationCloseAt: '2026-12-15T18:29:00Z',
      registrationCapacity: { limit, confirmed, remaining, full: false },
    };
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config } });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(origin);
    await expect(page.locator('[data-cfg="reg-cta"]')).toHaveAttribute('href', destination);
    const heroCapacity = page.locator('[data-home-remaining-slots]');
    await expect(heroCapacity).toHaveText(message);
    if (message) await expect(heroCapacity).toBeVisible();
    else await expect(heroCapacity).toBeHidden();
  });
}

for (const existingEntry of [true, false, 'created-in-another-tab', 'missing-status', 'account-preview']) {
  test(`signed-in waitlist shows queue position and survives reload (already joined: ${existingEntry})`, async ({ page }) => {
    const user = { id: 'fixture-waitlist', email: 'captain@example.test', phone: '9876543210', fullName: 'Fixture Captain', role: 'captain', isSystemToken: true };
    let position = existingEntry === true ? 3 : null;
    let missingStatus = existingEntry === 'missing-status';
    let posts = 0;
    await page.setViewportSize({ width: existingEntry ? 1280 : 375, height: 667 });
    await page.clock.install({ time: new Date('2026-12-13T12:00:00Z') });
    await page.addInitScript(user => {
      localStorage.setItem('vayuthon_token', 'test-session');
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      sessionStorage.setItem('vayuthon_conduct_pending:test', 'pending');
    }, user);
    await page.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      const reply = data => route.fulfill({ json: { success: true, ...data } });
      if (url.pathname === '/api/config') return reply({ config: {
        status: 'REGISTRATION_OPEN',
        registrationCloseAt: '2026-12-15T18:29:00Z',
        registrationCapacity: { full: true, confirmed: 63, limit: 63, remaining: 0 },
      } });
      if (url.pathname === '/api/registrations/waitlist-access') {
        expect(req.headers().authorization).toBe('Bearer test-session');
        if (existingEntry === 'account-preview') return reply({ allowed: false, waitlist: { status: 'account_preview' } });
        if (missingStatus) return reply({ allowed: false });
        return reply({ allowed: false, waitlist: position ? { status: 'waiting', position } : null });
      }
      if (url.pathname === '/api/registrations/waitlist') {
        expect(req.method()).toBe('POST');
        expect(req.headers().authorization).toBe('Bearer test-session');
        expect(req.postDataJSON().email).toBe(user.email);
        posts++;
        position = 3;
        return reply({});
      }
      if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.goto(origin + '/dashboard/#register');
    const join = page.getByRole('button', { name: /Join Priority Waitlist/ });
    if (existingEntry === 'account-preview') {
      await expect(page.getByRole('heading', { name: 'Waitlist status is unavailable in account preview' })).toBeVisible();
      await expect(join).toHaveCount(0);
      await expect(page.getByText(/Queue position: #/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Retry waitlist status' })).toHaveCount(0);
      expect(posts).toBe(0);
      return;
    }
    if (!existingEntry) await join.click();
    if (existingEntry === 'created-in-another-tab') {
      await expect(join).toBeVisible();
      position = 3;
      await page.clock.fastForward(6000);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    }
    if (existingEntry === 'missing-status') {
      await expect(page.getByText('Couldn’t check your waitlist status.')).toBeVisible();
      await expect(join).toHaveCount(0);
      missingStatus = false;
      position = 3;
      await page.getByRole('button', { name: 'Retry waitlist status' }).click();
    }
    await expect(page.getByText('Queue position: #3', { exact: true })).toBeVisible();
    await expect(join).toHaveCount(0);
    position = 2;
    await page.getByRole('button', { name: 'Refresh waitlist status' }).click();
    await expect(page.getByText('Queue position: #2', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Queue position: #2', { exact: true })).toBeVisible();
    await expect(join).toHaveCount(0);
    expect(posts).toBe(existingEntry ? 0 : 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(existingEntry ? 1280 : 375);
  });
}
