import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'captain', email: 'captain@example.test', fullName: 'Test Captain', role: 'captain', profileComplete: true };
const team = {
  id: 'test-squad',
  teamName: 'Test Squad',
  status: 'confirmed',
  teamEditsEnabled: true,
  solutionMedium: 'software',
  captain: { email: user.email, isMe: true },
  participants: [{ id: 'member', name: 'Test Teammate', email: 'member@example.test', confirmationStatus: 'confirmed' }],
};

for (const viewport of [{ width: 1280, height: 800 }, { width: 360, height: 360 }]) {
  test(`team dialogs stay within the viewport at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript((user) => {
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      localStorage.setItem('vayuthon_token', 'test-token');
    }, user);
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
      if (['/api/squad/overview', '/api/squad/team'].includes(url.pathname)) {
        return route.fulfill({ json: { success: true, team } });
      }
      return route.fulfill({ json: { success: true } });
    });
    await page.goto(origin + '/dashboard/#team');
    const trigger = page.getByLabel('Manage Test Teammate', { exact: true });
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Move team' }).click();
    const dialog = page.getByRole('dialog', { name: 'Move Test Teammate to another team' });
    await expect(dialog.getByRole('textbox', { name: 'Destination team code' })).toBeFocused();
    const box = await dialog.locator(':scope > div').boundingBox();
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2);
    expect(box.x).toBeGreaterThanOrEqual(15);
    expect(box.y).toBeGreaterThanOrEqual(15);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await page.getByRole('menuitem', { name: 'Remove from team' }).click();
    const remove = page.getByRole('dialog', { name: 'Remove Test Teammate from Test Squad?' });
    await expect(remove.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(remove).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.getByRole('button', { name: /add teammate/i }).click();
    const addDialog = page.getByRole('dialog', { name: 'Add New Teammate' });
    const close = addDialog.getByRole('button', { name: 'Close dialog' });
    await expect(close).toBeVisible();
    const panel = await addDialog.locator(':scope > div').boundingBox();
    expect(panel.y).toBeGreaterThanOrEqual(15);
    expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height - 15);
    await close.click();
    await expect(addDialog).toHaveCount(0);
  });
}

test('member transfer distinguishes the destination squad ID from its invite code', async ({ page }) => {
  const transfers = [];
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    localStorage.setItem('vayuthon_token', 'test-token');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (['/api/squad/overview', '/api/squad/team'].includes(url.pathname)) return route.fulfill({ json: { success: true, team } });
    if (url.pathname === '/api/team-join') {
      const input = route.request().postDataJSON();
      if (input?.action === 'transfer_member') transfers.push(input.code);
    }
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(origin + '/dashboard/#team');
  await page.getByLabel('Manage Test Teammate', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move team' }).click();
  const dialog = page.getByRole('dialog', { name: 'Move Test Teammate to another team' });
  const code = dialog.getByRole('textbox', { name: 'Destination team code', exact: true });
  const submit = dialog.getByRole('button', { name: 'Request transfer' });
  await code.fill('VAYU26-SQ-0042');
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('That is a Squad ID, not an invite code.');
  expect(transfers).toEqual([]);

  await code.fill('A1234567890ABCDE');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  expect(transfers).toEqual(['A1234567890ABCDE']);
});
