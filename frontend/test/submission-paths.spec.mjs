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
    const team = { id: 'team', teamName: 'Test Squad', solutionMedium: path, status: 'confirmed', participants: [], captain: { isMe: true } };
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
      if (url.pathname === '/api/squad/overview' || url.pathname === '/api/squad/submission') {
        return route.fulfill({ json: { success: true, team } });
      }
      return route.fulfill({ json: { success: true } });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/dashboard/#deliverables`);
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
