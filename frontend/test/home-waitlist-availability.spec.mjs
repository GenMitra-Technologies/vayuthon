import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const destination = '/dashboard?action=register';

for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
  test(`homepage actions switch from waitlist to closed at the cutoff at ${viewport.width}px`, async ({ page }) => {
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
    for (const action of [hero, final, carousel]) {
      await expect(action).toContainText('Registration Closed');
      await expect(action).not.toHaveAttribute('href');
    }
    await expect(page.locator('#registrationCountdownLabel')).toHaveText('Registration closed');
    await expect(page.locator('[data-registration-capacity]')).toBeHidden();
    await expect(page.locator('#registration-alert')).toBeHidden();
    await expect(page.locator('.enroll-payment-note')).toBeEmpty();
  });
}
