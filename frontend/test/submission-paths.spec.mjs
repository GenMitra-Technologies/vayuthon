import { test, expect } from '@playwright/test';

const origin = process.env.SUBMISSION_TEST_URL || 'http://127.0.0.1:4327';
const user = { id: 'captain', email: 'captain@example.test', fullName: 'Squad Captain', role: 'captain', profileComplete: true };
const cases = [
  { path: 'software', values: { sourceArchiveUrl: 'https://example.com/source.zip', liveDemoUrl: 'https://example.com/app' }, absent: 'Results summary' },
  { path: 'hardware', values: { demoVideoUrl: 'https://example.com/prototype', evidenceUrl: 'https://example.com/cad' }, absent: 'Source archive' },
  { path: 'hybrid', values: { githubUrl: 'https://github.com/example/project', demoVideoUrl: 'https://example.com/integration' }, absent: 'Results summary' },
  { path: 'deeptech_other', values: { evidenceUrl: 'https://example.com/report', resultsSummary: 'Two trials improved the baseline.' }, absent: 'Live demo' },
];

test.use({ channel: 'chrome' });

for (const { path, values, absent } of cases) {
  test(`${path} displays its fields, blocks missing evidence, and reloads saved artifacts`, async ({ page }) => {
    const team = { id: 'team', teamName: 'Test Squad', problemStatementTitle: 'Improve campus mobility', solutionMedium: path, status: 'confirmed', teamEditsEnabled: true, participants: [], captain: { isMe: true } };
    const submitted = [];
    await page.addInitScript(({ user }) => {
      localStorage.setItem('vayuthon_user', JSON.stringify(user));
      localStorage.setItem('vayuthon_token', 'test-token');
    }, { user });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
      if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
      if (url.pathname === '/api/config') return route.fulfill({ json: { success: true, config: { status: 'DEVELOPMENT', submissionStartAt: new Date(Date.now() - 60_000).toISOString(), submissionDeadline: new Date(Date.now() + 300_000).toISOString() } } });
      if (url.pathname === '/api/team-join') {
        const { action, teamId, ...details } = route.request().postDataJSON();
        if (action === 'changes') return route.fulfill({ json: { success: true, requests: [] } });
        if (action === 'notifications') return route.fulfill({ json: { success: true, notifications: [] } });
        if (action === 'overview') return route.fulfill({ json: { success: true, requests: [] } });
        expect(teamId).toBe(team.id);
        if (action === 'edit_team_name') {
          expect(Object.keys(details)).toEqual(['teamName']);
        } else {
          expect(action).toBe('edit_project_details');
          expect(Object.keys(details).sort()).toEqual(['problemStatementTitle', 'solutionMedium']);
        }
        Object.assign(team, details);
        return route.fulfill({ json: { success: true } });
      }
      if (url.pathname === '/api/squad/submit-project') {
        const data = route.request().postDataJSON();
        submitted.push(data);
        team.submission = {
          title: data.title, summary: data.summary, submitted_at: new Date().toISOString(),
          github_url: data.githubUrl, source_archive_url: data.sourceArchiveUrl, demo_video_url: data.demoVideoUrl,
          live_demo_url: data.liveDemoUrl, evidence_url: data.evidenceUrl, results_summary: data.resultsSummary,
        };
        return route.fulfill({ json: { success: true, submission: team.submission } });
      }
      if (['/api/squad/overview', '/api/squad/submission', '/api/squad/team'].includes(url.pathname)) {
        return route.fulfill({ json: { success: true, team } });
      }
      return route.fulfill({ json: { success: true } });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/dashboard/#deliverables`);
    const overview = page.getByRole('region', { name: 'Project overview' });
    await expect(overview).toContainText('Improve campus mobility');
    await expect(overview).toContainText('Track');
    if (path === 'software') {
      const editor = page.getByRole('dialog', { name: 'Edit project details' });
      await page.getByLabel(/project title/i).fill('Unsaved project draft');
      await overview.getByRole('button', { name: 'Edit project details' }).click();
      await expect(editor.getByLabel('Team name')).toHaveCount(0);
      await editor.getByLabel('Problem statement').fill('Improve public transport');
      await editor.getByLabel('Track').selectOption('hardware');
      await editor.getByRole('button', { name: 'Save project details' }).click();
      await expect(overview).toContainText('Project details saved.');
      await expect(overview).toContainText('Improve public transport');
      await expect(overview).toContainText('Hardware');
      await expect(page.getByLabel(/project title/i)).toHaveValue('Unsaved project draft');
      await page.reload();
      await expect(overview).toContainText('Improve public transport');
      await overview.getByRole('button', { name: 'Edit project details' }).click();
      await editor.getByLabel('Track').selectOption('software');
      await editor.getByRole('button', { name: 'Save project details' }).click();
      await expect(overview).toContainText('Software');
      await page.goto(`${origin}/dashboard/#team`);
      await page.getByRole('button', { name: 'Edit team name' }).click();
      const rename = page.getByRole('dialog', { name: 'Edit team name' });
      await rename.getByLabel('Team name').fill('Updated Squad');
      await rename.getByRole('button', { name: 'Save team name' }).click();
      await expect(page.getByRole('heading', { name: 'Updated Squad' })).toBeVisible();
      await page.goto(`${origin}/dashboard/#deliverables`);
      await expect(overview).toContainText('Improve public transport');

    }

    await page.getByLabel(/project title/i).fill('Squad prototype');
    await page.getByLabel(/summary & problem solved/i).fill('A working project with evidence for evaluation.');
    await expect(page.getByRole('textbox', { name: absent, exact: true })).toHaveCount(0);
    const submit = page.getByRole('button', { name: 'Submit Project for Evaluation' });
    await submit.click();
    expect(submitted).toHaveLength(0);
    await expect(page.locator('form').filter({ has: submit }).locator('[role=alert], .field-validation-error').first()).toBeVisible();
    for (const [field, value] of Object.entries(values)) await page.locator(`#submission-${field}`).fill(value);
    await submit.click();
    await expect(page.getByRole('status').filter({ hasText: 'Project deliverables submitted successfully!' })).toBeVisible();
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject(values);
    await expect(page.getByRole('button', { name: 'Update Project Deliverables' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Update Project Deliverables' })).toBeVisible();
    for (const [field, value] of Object.entries(values)) await expect(page.locator(`#submission-${field}`)).toHaveValue(value);
  });
}

test('both submission windows can be open and saved links remain visible after closing', async ({ page }) => {
  const team = {
    id: 'team', teamName: 'Test Squad', solutionMedium: 'hardware', status: 'confirmed',
    captain: { isMe: true },
    documentationSubmission: { documentation_url: 'https://example.com/documentation', submitted_at: new Date().toISOString() },
    submission: { title: 'Prototype', submitted_at: new Date().toISOString(), evidence_url: 'https://example.com/cad' },
  };
  let open = true;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    localStorage.setItem('vayuthon_token', 'test-token');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/config') {
      const start = new Date(Date.now() - 60_000).toISOString();
      const deadline = new Date(Date.now() + (open ? 60_000 : -30_000)).toISOString();
      return route.fulfill({ json: { success: true, config: {
        status: 'DEVELOPMENT', submissionStartAt: start, submissionDeadline: deadline,
        documentationSubmissionStartAt: start, documentationSubmissionDeadline: deadline,
      } } });
    }
    if (['/api/squad/overview', '/api/squad/submission'].includes(url.pathname)) {
      return route.fulfill({ json: { success: true, team } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/dashboard/#deliverables`);
  await expect(page.getByLabel('Documentation URL')).toBeVisible();
  await expect(page.getByLabel(/project title/i)).toBeVisible();
  await page.getByRole('link', { name: 'Update submission' }).last().click();
  await expect(page.getByLabel(/project title/i)).toBeFocused();
  await expect(page).toHaveURL(/#deliverables$/);

  open = false;
  await page.reload();
  await expect(page.getByRole('link', { name: 'Open submitted documentation' })).toHaveAttribute('href', 'https://example.com/documentation');
  await expect(page.getByRole('link', { name: 'Project evidence' })).toHaveAttribute('href', 'https://example.com/cad');
  await expect(page.getByLabel('Documentation URL')).toHaveCount(0);
  await expect(page.getByLabel(/project title/i)).toHaveCount(0);
});

test('pending payment resumes and shows confirmation if checkout already completed', async ({ page }) => {
  let confirmed = false;
  let retryCalls = 0;
  const captain = { isMe: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    localStorage.setItem('vayuthon_token', 'test-token');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname === '/api/squad/receipt') {
      return route.fulfill({ json: { success: true, receipt: {
        receiptNumber: 'REC-VAYU-TEST', issuedAt: new Date().toISOString(), teamName: 'Test Squad',
        payment: { amount: 499, currency: 'INR', transactionRef: 'order-test' },
        issuer: { organization: 'GENMITRA INNOVATIONS LLP' },
      } } });
    }
    if (url.pathname === '/api/squad/payment/retry') {
      confirmed = true;
      retryCalls += 1;
      return route.fulfill({ status: 409, json: { success: false, error: 'This squad payment is already confirmed.' } });
    }
    if (['/api/squad/overview', '/api/squad/payment'].includes(url.pathname)) {
      const team = { id: 'team', teamName: 'Test Squad', captain, status: confirmed ? 'confirmed' : 'pending' };
      if (url.pathname.endsWith('payment')) {
        team.payment = { provider: 'cashfree', amount: 499, status: confirmed ? 'success' : 'created' };
        team.hasPaymentReceipt = confirmed;
      }
      return route.fulfill({ json: { success: true, team } });
    }
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/dashboard/#deliverables`);
  await expect(page.getByText('Confirm your team payment to open that view.')).toBeVisible();
  await page.getByRole('button', { name: 'Check payment status' }).click();
  await expect(page.getByText('Payment confirmation is still pending.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue payment' }).click();
  await expect(page.getByText('Your team registration is confirmed.')).toBeVisible();
  await expect(page.getByText('Paid & verified')).toBeVisible();
  expect(retryCalls).toBe(1);
  await page.getByRole('button', { name: 'View paid invoice' }).click();
  await expect(page.getByRole('region', { name: 'Invoice preview' })).toContainText('INV-VAYU-TEST');
});

test('an invited participant returns from sign-in to the team code form', async ({ page }) => {
  const invitee = { ...user, role: 'participant' };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/login') {
      return route.fulfill({ json: { success: true, user: invitee, session: { handle: 'cookie:00000000-0000-4000-8000-000000000021' } } });
    }
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user: invitee } });
    if (url.pathname === '/api/squad/overview') return route.fulfill({ json: { success: true, team: null } });
    return route.fulfill({ json: { success: true } });
  });

  await page.goto(`${origin}/how-to-register/`);
  await page.getByRole('link', { name: 'I have a team code' }).first().click();
  await expect(page).toHaveURL(/login\/\?redirect=/);
  await page.getByLabel('Email address').fill(invitee.email);
  await page.getByLabel(/^password$/i).fill('test-password');
  await page.getByRole('button', { name: 'Sign In to Dashboard' }).click();
  await expect(page).toHaveURL(/dashboard\/\?action=join/);
  await expect(page.getByRole('textbox', { name: 'Team code', exact: true })).toBeVisible();
});

test('an older API can still show saved final project links', async ({ page }) => {
  const team = {
    id: 'team', teamName: 'Test Squad', solutionMedium: 'hardware', status: 'confirmed',
    captain: { isMe: true },
    submission: { title: 'Prototype', submitted_at: new Date().toISOString(), evidence_url: 'https://example.com/cad' },
  };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
    localStorage.setItem('vayuthon_token', 'test-token');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case '/api/auth/me': return route.fulfill({ json: { success: true, user } });
      case '/api/squad/overview': return route.fulfill({ json: { success: true, team } });
      case '/api/squad/submission': return route.fulfill({ status: 404, json: { success: false, error: 'Route not found' } });
      case '/api/squad/my-team': return route.fulfill({ json: { success: true, team } });
      default: return url.origin === origin ? route.continue() : route.abort();
    }
  });

  await page.goto(`${origin}/dashboard/#deliverables`);
  await expect(page.getByText('1 of 2 submitted')).toBeVisible();
  await expect(page.getByText('Documentation submissions are temporarily unavailable.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Project evidence' })).toHaveAttribute('href', 'https://example.com/cad');
});

test('saving either submission phase keeps unsaved edits in the other phase', async ({ page }) => {
  const team = { id: 'team', teamName: 'Test Squad', solutionMedium: 'hardware', status: 'confirmed',
    problemStatementTitle: 'Original title', captain: { isMe: true } };
  await page.addInitScript(account => {
    localStorage.setItem('vayuthon_user', JSON.stringify(account));
    localStorage.setItem('vayuthon_token', 'test-token');
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    if (url.pathname === '/api/auth/me') return reply({ user });
    if (url.pathname === '/api/config') {
      const start = new Date(Date.now() - 60_000).toISOString();
      const deadline = new Date(Date.now() + 300_000).toISOString();
      return reply({ config: { status: 'DEVELOPMENT', submissionStartAt: start, submissionDeadline: deadline,
        documentationSubmissionStartAt: start, documentationSubmissionDeadline: deadline } });
    }
    if (url.pathname === '/api/squad/submit-documentation') {
      team.documentationSubmission = { documentation_url: route.request().postDataJSON().documentationUrl, submitted_at: new Date().toISOString() };
      return reply({ documentationSubmission: team.documentationSubmission });
    }
    if (url.pathname === '/api/squad/submit-project') {
      const body = route.request().postDataJSON();
      team.submission = { title: body.title, summary: body.summary, demo_video_url: body.demoVideoUrl, evidence_url: body.evidenceUrl, submitted_at: new Date().toISOString() };
      return reply({ submission: team.submission });
    }
    if (['/api/squad/overview', '/api/squad/submission'].includes(url.pathname)) return reply({ team });
    return reply({});
  });

  await page.goto(`${origin}/dashboard/#deliverables`);
  const title = page.getByLabel(/project title/i);
  const doc = page.getByLabel('Documentation URL');
  await title.fill('New working title');
  await page.getByLabel(/summary & problem solved/i).fill('A working project with evidence for evaluation.');
  await page.locator('#submission-demoVideoUrl').fill('https://example.com/prototype');
  await page.locator('#submission-evidenceUrl').fill('https://example.com/cad');
  await doc.fill('https://example.com/first');
  await page.getByRole('button', { name: 'Submit documentation URL' }).click();
  await expect(page.getByRole('button', { name: 'Update documentation link' })).toBeVisible();
  await expect(title).toHaveValue('New working title');
  await expect(page.locator('#submission-evidenceUrl')).toHaveValue('https://example.com/cad');

  await doc.fill('https://example.com/second-draft');
  await page.getByRole('button', { name: 'Submit Project for Evaluation' }).click();
  await expect(page.getByRole('button', { name: 'Update Project Deliverables' })).toBeVisible();
  await expect(doc).toHaveValue('https://example.com/second-draft');
});
