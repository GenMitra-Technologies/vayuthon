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

test('SPOC workspace renders API data and keeps tools reachable on mobile', async ({ page }) => {
  await page.route('**/api/auth/login', route => route.fulfill({
    json: { success: true, session: { handle: 'cookie:faculty:00000000-0000-4000-8000-000000000022' } },
  }));
  await page.route('**/api/colleges/portal', route => route.fulfill({
    json: {
      success: true,
      college: { name: 'Example College', partnerStatus: 'partner', circularIssued: false },
      metrics: {
        verifiedParticipants: 12, registeredTeams: 4, ideaSubmissions: 3,
        confirmedAttendances: 8, milestoneTarget: 20, milestoneProgressPercent: 60,
      },
      roster: [
        { name: 'Sample Student', verificationStatus: 'verified', attendanceConfirmed: false },
        { name: 'Confirmed Student', verificationStatus: 'verified', attendanceConfirmed: true },
      ],
      themeBreakdown: { Hardware: 3 },
      leadingAwards: [{ categoryId: 'hardware', categoryName: 'Hardware Award', description: 'Most hardware teams' }],
      publishedAwards: [],
      circularKit: { circular_draft: 'Example OD draft', whatsapp_message: 'Example announcement' },
    },
  }));
  await page.route('**/api/colleges/portal/status', route => {
    expect(route.request().postDataJSON()).toEqual({ circularIssued: true });
    return route.fulfill({ json: { success: true } });
  });

  await page.getByLabel('SPOC email').fill('faculty@college.edu');
  await page.locator('#spoc-password').fill('password123');
  await page.getByRole('button', { name: 'Sign in to SPOC portal' }).click();
  await expect(page.getByRole('heading', { name: 'Example College' })).toBeVisible();
  await expect(page.getByText('12 of 20 verified participants')).toBeVisible();
  await expect(page.getByText('Hardware Award')).toBeVisible();
  await expect(page.getByText('Based on this campus’s activity. Not an award result.')).toBeVisible();
  await expect(page.getByText('Current leader', { exact: true })).toHaveCount(0);
  const workspace = page.locator('.spoc-workspace');
  await expect(workspace).toHaveCSS('flex-direction', 'row');
  const sidebar = workspace.getByRole('complementary');
  const overview = workspace.getByRole('region', { name: 'Overview' });
  await expect(overview).toHaveCSS('padding-top', '0px');
  const sidebarTop = (await sidebar.boundingBox()).y;
  const overviewHeadingTop = (await overview.getByRole('heading', { name: 'Overview' }).boundingBox()).y;
  expect(Math.abs(overviewHeadingTop - sidebarTop)).toBeLessThanOrEqual(8);
  const metrics = workspace.locator('.spoc-metrics');
  await expect(metrics).toHaveCSS('grid-template-columns', /^(\S+ ){3}\S+$/);

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(workspace).toHaveCSS('flex-direction', 'row');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);

  await page.setViewportSize({ width: 320, height: 720 });
  await expect(workspace).toHaveCSS('flex-direction', 'column');
  const navigation = workspace.getByRole('navigation', { name: 'Institution dashboard' });
  await expect(navigation.getByRole('button')).toHaveCount(3);
  expect(await navigation.evaluate(element => element.scrollWidth)).toBe(await navigation.evaluate(element => element.clientWidth));
  await expect(metrics).toHaveCSS('grid-template-columns', /^\S+ \S+$/);
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('button', { name: 'Student Roster' }).click();
  await expect(page.getByRole('rowheader', { name: 'Confirmed Student' })).toBeVisible();
  const attendanceFilter = page.getByRole('checkbox', { name: 'Show students awaiting attendance confirmation' });
  await expect(attendanceFilter).toHaveCSS('width', '16px');
  await attendanceFilter.check();
  await expect(page.getByRole('rowheader', { name: 'Confirmed Student' })).toHaveCount(0);
  await expect(page.getByRole('rowheader', { name: 'Sample Student' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole('button', { name: 'Circular Kit' }).click();
  await expect(page).toHaveURL(/#spoc-circular$/);
  await expect(page.getByRole('button', { name: 'Circular Kit' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Student Roster' })).toHaveCount(0);
  await expect(page.getByLabel('OD circular draft')).toHaveValue('Example OD draft');
  await page.getByRole('button', { name: 'Mark as released' }).click();
  const kit = page.getByRole('region', { name: 'On-Duty Circular & Campus Kit' });
  await expect(kit).toHaveCSS('padding-top', '0px');
  await expect(kit.getByRole('status')).toContainText('Circular released');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('main login opens the SPOC workspace and shares its session with the college portal', async ({ page }) => {
  const reference = 'cookie:faculty:00000000-0000-4000-8000-000000000022';
  let loginRequests = 0;
  await page.route('**/api/auth/login', route => {
    loginRequests++;
    expect(route.request().headers()['x-vayuthon-session']).toBe('cookie');
    return route.fulfill({ json: {
      success: true,
      user: { id: 'spoc', fullName: 'College SPOC', role: 'participant' },
      session: { handle: reference, renewable: false },
    } });
  });
  await page.route('**/api/colleges/portal', route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${reference}`);
    return route.fulfill({ json: {
      success: true,
      college: { name: 'Example College', partnerStatus: 'partner' },
      metrics: { verifiedParticipants: 0, milestoneProgressPercent: 0, milestoneTarget: 20 },
      roster: [], themeBreakdown: {}, leadingAwards: [], publishedAwards: [],
      circularKit: { circular_draft: '', whatsapp_message: '' },
    } });
  });
  await page.route('**/api/auth/logout', route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${reference}`);
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/login/`);
  await page.getByLabel(/^email address$/i).fill('faculty@college.edu');
  await page.getByLabel(/^password$/i).fill('test-password');
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
  await expect(page).toHaveURL(/\/college-portal\/$/);
  await expect(page.getByRole('heading', { name: 'Example College' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Example College' })).toBeVisible();
  expect(loginRequests).toBe(1);

  const logout = page.waitForResponse(response => response.url().endsWith('/api/auth/logout'));
  await page.getByRole('button', { name: 'Sign out' }).click();
  await logout;
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'SPOC email' })).toBeVisible();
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
