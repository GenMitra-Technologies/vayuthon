import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const origin = 'http://127.0.0.1:4321';
const paths = ['/ambassadors/', '/ambassadors/apply/', '/ambassadors/rules/'];

for (const width of [320, 1280]) {
  test(`public Ambassador pages are readable and navigable at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 750 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/')) {
        const responses = {
          '/api/config': { config: { status: 'REGISTRATION_CLOSED' } },
          '/api/ambassadors/leaderboard': {
            studentAmbassadors: [{ rank: 1, name: 'Sample Ambassador', college: 'Sample College', paidCount: 5,
              milestoneBadges: [{ threshold: 5, rewardLabel: 'Sample milestone' }] }],
            influencers: [], finalized: false,
          },
          '/api/ambassadors/summary': { approvedAmbassadorCount: 1, paidReferralCount: 5, contestEndAt: '2026-12-15T12:30:00Z' },
          '/api/referrals/top-squads': { enabled: true, squads: [{ teamName: 'Sample Squad', paidCount: 1 }] },
        };
        return route.fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: { success: true, announcements: [], colleges: [], ...responses[url.pathname] },
        });
      }
      return url.origin === origin ? route.continue() : route.abort();
    });
    const issues = [];
    for (const path of paths) {
      await test.step(path, async () => {
        await page.goto(origin + path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        if (path === '/ambassadors/') {
          await expect(page.getByText('Sample Ambassador', { exact: true })).toBeVisible();
          await expect(page.getByText('Sample Squad', { exact: true })).toBeVisible();
          await expect(page.getByText(/Contest Cutoff:.*IST/)).toBeVisible();
        }
        if (path === '/ambassadors/apply/') {
          await expect(page.getByRole('button', { name: /Submit Ambassador Application/ })).toBeVisible();
        }
        const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast', 'heading-order']).analyze();
        issues.push(...violations.flatMap(({ id, nodes }) => nodes.map(({ target, failureSummary, html }) => ({ path, id, target, failureSummary, html }))));
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      });
    }
    expect(issues).toEqual([]);
  });
}
