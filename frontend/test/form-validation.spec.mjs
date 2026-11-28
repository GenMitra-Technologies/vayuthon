import { test, expect } from '@playwright/test';

// Serve frontend/dist before running; override for an existing local server.
const origin = process.env.VALIDATION_TEST_URL || 'http://127.0.0.1:4327';
test.beforeEach(async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.goto(`${origin}/college-portal/`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('textbox', { name: 'SPOC email' })).toBeVisible();
});

test('faculty login displays and clears accessible email feedback', async ({ page }) => {
  const email = page.getByRole('textbox', { name: 'SPOC email' });
  await email.fill('faculty@college');
  await page.locator('#spoc-password').fill('password123');
  await page.getByRole('button', { name: 'Sign in to SPOC portal' }).click();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.field-validation-error')).toContainText('valid email');
  await email.fill('faculty@college.edu');
  await expect(email).not.toHaveAttribute('aria-invalid');
  await expect(page.locator('.field-validation-error')).toHaveCount(0);
});

test('dynamic forms block invalid values and preserve optional fields, hints and submit handlers', async ({ page }) => {
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.id = 'validation-test'; form.noValidate = true;
    form.innerHTML = '<input name="title" required minlength="3" aria-describedby="hint"><span id="hint">Existing hint</span><input name="email" type="email"><input name="amount" type="number" min="0" max="100"><input name="logo" type="url"><button>Save</button><button type="reset">Reset</button>';
    document.body.prepend(form);
    window.validationSubmissions = 0;
    form.addEventListener('submit', event => { event.preventDefault(); window.validationSubmissions++; });
  });
  const form = page.locator('#validation-test');
  const title = form.locator('[name="title"]');
  const save = form.getByRole('button', { name: 'Save', exact: true });
  await title.fill('   ');
  await save.click();
  expect(await page.evaluate(() => window.validationSubmissions)).toBe(0);
  await expect(title).toHaveAttribute('aria-describedby', /hint field-validation/);
  await title.fill('Valid title');
  await form.locator('[name="amount"]').fill('-1');
  await save.click();
  expect(await page.evaluate(() => window.validationSubmissions)).toBe(0);
  await form.locator('[name="amount"]').fill('0');
  await form.locator('[name="logo"]').fill('javascript:alert(1)');
  await save.click();
  expect(await page.evaluate(() => window.validationSubmissions)).toBe(0);
  await form.locator('[name="logo"]').fill('');
  await save.click();
  expect(await page.evaluate(() => window.validationSubmissions)).toBe(1);
  await expect(title).toHaveAttribute('aria-describedby', 'hint');
  await title.fill(' ');
  await save.click();
  await form.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(form.locator('.field-validation-error')).toHaveCount(0);
  await expect(title).not.toHaveAttribute('aria-invalid');
});

test('SPOC login labels, password visibility and account links work', async ({ page }) => {
  const password = page.locator('#spoc-password');
  await password.fill('password123');
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(password).toHaveValue('password123');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByRole('heading', { name: /Reset Your Password/i })).toBeVisible();
});

test('SPOC login preserves password authentication and college portal access', async ({ page }) => {
  let credentials;
  await page.route('**/api/auth/login', async route => {
    credentials = route.request().postDataJSON();
    expect(route.request().headers()['x-vayuthon-session']).toBe('faculty');
    await route.fulfill({ json: { success: true, session: { handle: 'cookie:faculty:00000000-0000-4000-8000-000000000022' } } });
  });
  await page.route('**/api/colleges/portal', async route => {
    expect(route.request().headers().authorization).toBe('Bearer cookie:faculty:00000000-0000-4000-8000-000000000022');
    await route.fulfill({ json: { success: false, error: 'Your college is awaiting approval.' }, status: 403 });
  });
  await page.getByLabel('SPOC email').fill('faculty@college.edu');
  await page.locator('#spoc-password').fill('password123');
  await page.getByRole('button', { name: 'Sign in to SPOC portal' }).click();
  await expect(page.getByRole('alert')).toContainText('Your college is awaiting approval.');
  expect(credentials).toEqual({ email: 'faculty@college.edu', password: 'password123' });
});

test('ambassador sign-in uses the shared login and requests ambassador access', async ({ page }) => {
  let mode;
  await page.route('**/api/auth/login', async route => {
    mode = route.request().headers()['x-vayuthon-session'];
    await route.fulfill({ status: 401, json: { success: false, error: 'Invalid email or password' } });
  });
  await page.goto(`${origin}/ambassadors/login/`);
  await page.getByLabel(/^email address$/i).fill('ambassador@example.test');
  await page.getByLabel(/^password$/i).fill('test-password');
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
  await expect(page.getByText('Invalid email or password', { exact: true })).toBeVisible();
  expect(mode).toBe('ambassador');
});
