import { expect, test } from '@playwright/test';

const url = 'http://127.0.0.1:4321/feedback/?team=synthetic-project';
const endpoint = '**/api/feedback/synthetic-project';
const project = { success: true, project: { teamName: 'Fixture Squad', problemStatement: 'Collect rainwater', medium: 'Hardware' } };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };

test('an incomplete project response offers retry without exposing a blank feedback form', async ({ page }) => {
  let lookups = 0;
  await page.route(endpoint, route => route.fulfill({ headers: cors, json: ++lookups === 1 ? { success: true } : project }));
  await page.goto(url);
  await expect(page.getByText('Feedback unavailable')).toBeVisible();
  await expect(page.getByLabel('Your feedback')).toBeHidden();
  await page.getByRole('button', { name: 'Retry loading project' }).click();
  await expect(page.getByRole('heading', { name: 'Fixture Squad' })).toBeVisible();
  await expect(page.getByLabel('Your feedback')).toBeVisible();
});

test('an unconfirmed feedback submission preserves the draft', async ({ page }) => {
  let submissions = 0;
  await page.route(endpoint, async route => {
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' } });
    return route.fulfill({ headers: cors, json: method === 'POST'
      ? (++submissions === 1 ? {} : { success: true, message: 'Feedback shared. Thank you!' })
      : project });
  });
  await page.goto(url);
  const field = page.getByLabel('Your feedback');
  const send = page.getByRole('button', { name: /Send feedback/ });
  await field.fill('A fictional project review.');
  await send.click();
  await expect(page.getByRole('status')).toContainText('Could not confirm');
  await expect(field).toHaveValue('A fictional project review.');
  expect(submissions).toBe(1);
  await send.click();
  await expect(page.getByRole('status')).toContainText('Feedback shared');
  await expect(field).toHaveValue('');
  expect(submissions).toBe(2);
});
