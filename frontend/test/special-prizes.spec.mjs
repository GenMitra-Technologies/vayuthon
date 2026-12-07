import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const podium = {
  id: 'podium', category: 'podium', rank_or_title: '1st Place Champion',
  cash_amount: 'Spot Cheque', perks: ['Trophy'], is_active: true, display_order: 1,
  icon_or_emoji: '🏆', has_internship: false, is_spot_cheque: true,
};
const special = {
  id: 'special', category: 'special_award', rank_or_title: 'Best Project Built with ElevenLabs',
  sponsor_partner: 'ElevenLabs', reward_description: '3 months of ElevenLabs Scale tier',
  eligibility_criteria: 'Include the project link', is_active: false, display_order: 5,
};

test('published ElevenLabs perks are ordered in special prizes and leave podium and tracks alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const participant = {
    ...special, id: 'participant', rank_or_title: 'ElevenLabs Perk: Every Participant', display_order: 3,
    cash_amount: '131k credits',
    reward_description: '1 month of ElevenLabs Creator tier, free, for every registered participant.',
    eligibility_criteria: 'Claim instructions will be shared with registered participants before the event on 19 Dec.',
  };
  const winner = {
    ...special, id: 'winner', rank_or_title: 'ElevenLabs Perk: Overall Winning Team', display_order: 4,
    cash_amount: '600k credits/month',
    reward_description: '3 months of ElevenLabs Pro tier for each member of the overall winning team, in addition to the main prize.',
    eligibility_criteria: 'Awarded to the overall winning team.',
  };
  const project = { ...special, cash_amount: '1.8M credits/month' };
  const awards = [project, winner, participant];
  const publicPrizes = [podium, ...awards, { ...special, category: 'track_bounty', is_active: true }];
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

  awards.forEach((award) => { award.is_active = true; });
  await page.reload();
  const titles = ['Every Participant', 'Overall Winning Team', special.rank_or_title];
  await expect(specialPrizes.getByRole('heading', { level: 3 })).toHaveText(titles);
  for (const title of titles) {
    await expect(podiumCards.getByText(title, { exact: true })).toHaveCount(0);
  }
  const cards = specialPrizes.getByRole('article');
  for (const [index, prize] of [participant, winner, project].entries()) {
    await expect(cards.nth(index).getByText('ElevenLabs', { exact: true })).toBeVisible();
    await expect(cards.nth(index).locator('.prize-amount')).toHaveText(prize.cash_amount);
    await expect(cards.nth(index).locator('.prize-card-copy')).toContainText(prize.reward_description);
    await expect(cards.nth(index)).toContainText(prize.eligibility_criteria);
  }

  const cardPositions = () => cards.evaluateAll((elements) => elements.map((element) => {
    const { x, y, bottom } = element.getBoundingClientRect();
    return { x, y, bottom };
  }));
  const desktop = await cardPositions();
  expect(new Set(desktop.map(({ y }) => y)).size).toBe(1);
  expect(new Set(desktop.map(({ x }) => x)).size).toBe(3);

  await page.setViewportSize({ width: 390, height: 850 });
  const mobile = await cardPositions();
  expect(new Set(mobile.map(({ x }) => x)).size).toBe(1);
  expect(mobile[1].y).toBeGreaterThan(mobile[0].bottom);
  expect(mobile[2].y).toBeGreaterThan(mobile[1].bottom);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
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

  const edit = page.getByRole('button', { name: 'Edit', exact: true }).last();
  const dialog = page.getByRole('dialog', { name: 'Edit Prize' });
  await edit.click();
  await expect(dialog.getByLabel('Award Title / Rank')).toBeFocused();
  await dialog.getByLabel('Reward description').fill('Discard this draft');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();

  await edit.click();
  await expect(dialog.getByLabel('Eligibility and criteria')).toHaveValue(special.eligibility_criteria);
  await expect(dialog.getByLabel('Reward description')).toHaveValue(special.reward_description);
  await dialog.getByLabel('Reward description').fill('Updated sponsor reward');
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  await expect(page.getByText('Updated sponsor reward')).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('Prize published.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unpublish', exact: true }).last().click();
  await expect(page.getByText('Prize unpublished.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  await expect(dialog.getByLabel('Award Title / Rank')).toHaveValue(podium.rank_or_title);
  await dialog.getByLabel('Reward description').fill('3 months of ElevenLabs Pro tier');
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('3 months of ElevenLabs Pro tier')).toBeVisible();
  expect(prizes[0]).toMatchObject({ ...podium, reward_description: '3 months of ElevenLabs Pro tier' });
});


test('admin prize list and unconfirmed deletion recover without a second write', async ({ page }) => {
  const user = { id: 'ops', email: 'ops@example.test', fullName: 'Event Operations', role: 'super_admin', isSystemToken: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  let available = false;
  let deletes = 0;
  let releaseDelete;
  const gate = new Promise(resolve => { releaseDelete = resolve; });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/admin/prizes') return available
      ? route.fulfill({ json: { success: true, prizes: [podium] } })
      : route.fulfill({ status: 503, json: { success: false } });
    if (url.pathname === '/api/admin/prizes/podium' && route.request().method() === 'DELETE') {
      deletes++;
      await gate;
      return route.fulfill({ json: { success: false } });
    }
    return route.fulfill({ json: { success: true, user, sponsors: [] } });
  });
  await page.goto(origin + '/dashboard/#admin/prizes');
  const add = page.getByRole('button', { name: /Add Prize Award/ });
  await expect(page.getByText('Couldn’t load prizes. Retry before making changes.')).toBeVisible();
  await expect(add).toBeDisabled();
  await expect(page.getByText('No prizes configured.')).toHaveCount(0);
  available = true;
  await page.getByRole('button', { name: 'Retry prizes' }).click();
  await expect(page.getByText(podium.rank_or_title)).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  try {
    await expect(page.getByRole('button', { name: 'Unpublish', exact: true })).toBeDisabled();
    await expect(add).toBeDisabled();
  } finally {
    releaseDelete();
  }
  await expect(page.getByText('Couldn’t confirm the deletion.', { exact: false })).toBeVisible();
  await expect(page.getByText(podium.rank_or_title)).toBeVisible();
  await expect(add).toBeEnabled();
  expect(deletes).toBe(1);
});
