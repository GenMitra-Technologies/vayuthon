import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const podium = {
  id: 'podium', category: 'podium', rank_or_title: '1st Place Champion',
  cash_amount: 'Spot Cheque', perks: ['Trophy'], is_active: true, display_order: 1,
};
const special = {
  id: 'special', category: 'special_award', rank_or_title: 'Best Project Built with ElevenLabs',
  sponsor_partner: 'ElevenLabs', reward_description: '3 months of ElevenLabs Scale tier',
  eligibility_criteria: 'Include the project link', is_active: false, display_order: 0,
};

test('a published special award replaces the venue reveal and leaves podium and tracks alone', async ({ page }) => {
  const publicPrizes = [podium, special, { ...special, category: 'track_bounty', is_active: true }];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/content/prizes') return route.fulfill({ json: { success: true, prizes: publicPrizes } });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/prizes/');
  const podiumCards = page.locator('#podium-cards-container');
  await expect(podiumCards).toContainText('Trophy');
  const originalPodium = await podiumCards.innerHTML();
  const specialPrizes = page.locator('#special-prizes-container');
  await expect(specialPrizes).toContainText('Special Prizes Revealed at the Venue');
  await expect(page.locator('a[href="/tracks/"]')).toHaveCount(0);

  special.is_active = true;
  await page.reload();
  await expect(specialPrizes.getByRole('heading', { name: special.rank_or_title })).toBeVisible();
  await expect(specialPrizes).toContainText(special.reward_description);
  await expect(specialPrizes).toContainText(special.eligibility_criteria);
  await expect(specialPrizes).not.toContainText('Revealed at the Venue');
  expect(await podiumCards.innerHTML()).toEqual(originalPodium);
  await expect(page.locator('a[href="/tracks/"]')).toHaveCount(0);

  const response = await page.goto(origin + '/tracks/');
  expect(response.status()).toBe(200);
  await expect(page.locator('.tracks-container, a[href="/tracks/"]')).toHaveCount(0);
});

test('admin can create, edit, publish and unpublish a sponsor prize and edit a podium reward', async ({ page }) => {
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  const prizes = [{ ...podium }];
  await page.addInitScript((sessionUser) => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(sessionUser));
  }, user);
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const respond = (data) => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/auth/me') return respond({ user });
    if (url.pathname === '/api/admin/sponsors') return respond({ sponsors: [{ id: 'elevenlabs', name: 'ElevenLabs' }] });
    if (url.pathname === '/api/admin/prizes') {
      if (request.method() === 'GET') return respond({ prizes });
      const award = request.postDataJSON();
      expect(award).toMatchObject({
        category: 'special_award', sponsor_id: 'elevenlabs', sponsor_partner: 'ElevenLabs',
        winner_type: 'team', reward_description: special.reward_description,
      });
      const prize = { ...award, id: 'special', is_active: false };
      prizes.push(prize);
      return respond({ prize });
    }
    if (url.pathname.startsWith('/api/admin/prizes/')) {
      const prize = prizes.find(({ id }) => id === url.pathname.split('/').at(-1));
      Object.assign(prize, request.postDataJSON());
      return respond({ prize });
    }
    if (url.pathname.startsWith('/api/')) return respond({});
    return url.origin === origin ? route.continue() : route.abort();
  });

  await page.goto(origin + '/dashboard/#admin/prizes');
  await page.getByRole('button', { name: /Add Prize Award/ }).click();
  await page.getByLabel('Category', { exact: true }).selectOption('special_award');
  await page.getByLabel('Award Title / Rank').fill(special.rank_or_title);
  await page.getByLabel('Linked sponsor').selectOption('elevenlabs');
  await page.getByLabel('Reward description').fill(special.reward_description);
  await page.getByLabel('Eligibility and criteria').fill(special.eligibility_criteria);
  await page.getByRole('button', { name: 'Create Unpublished Prize' }).click();
  await expect(page.getByText('Prize created.', { exact: true })).toBeVisible();
  await expect(page.getByText('Unpublished', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit', exact: true }).last().click();
  await expect(page.getByLabel('Eligibility and criteria')).toHaveValue(special.eligibility_criteria);
  await page.getByLabel('Reward description').fill('Updated sponsor reward');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Updated sponsor reward')).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Prize published.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unpublish', exact: true }).last().click();
  await expect(page.getByText('Prize unpublished.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await expect(page.getByLabel('Award Title / Rank')).toHaveValue(podium.rank_or_title);
  await page.getByLabel('Reward description').fill('3 months of ElevenLabs Pro tier');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('3 months of ElevenLabs Pro tier')).toBeVisible();
  expect(prizes[0]).toMatchObject({ ...podium, reward_description: '3 months of ElevenLabs Pro tier' });
});
