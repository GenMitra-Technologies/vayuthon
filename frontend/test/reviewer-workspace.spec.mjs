import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const project = { id: '11111111-1111-4111-8111-111111111111', team_name: 'Fixture Squad', problem_statement_title: 'Accessible Campus Transit', solution_medium: 'hybrid' };

async function open(page, role = 'reviewer', grants = [role], respond = () => undefined) {
  const user = { id: 'fixture', role, roles: grants, email: 'staff@example.test', fullName: 'Fixture Staff', profileComplete: true };
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'fixture-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/auth/me') return route.fulfill({ json: { success: true, user } });
    if (url.pathname.startsWith('/api/')) return respond(route, url) || route.fulfill({ json: { success: true } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#reviewer');
}

test('Reviewer researches confirmed squad projects and can save from a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 550 });
  let note = null;
  let saves = 0;
  await open(page, 'reviewer', ['reviewer'], (route, url) => {
    if (url.pathname === '/api/reviewer/projects') {
      const found = url.searchParams.get('search') !== 'Missing';
      return route.fulfill({ json: { projects: found ? [project] : [], total: Number(found), pageSize: 24 } });
    }
    if (url.pathname.endsWith('/research')) {
      if (++saves === 1) return route.fulfill({ status: 409, json: { error: 'The problem statement changed.' } });
      const data = route.request().postDataJSON();
      expect(data.problemStatement).toBe(project.problem_statement_title);
      note = { ...data, revision: 1 };
      return route.fulfill({ json: { note } });
    }
    if (url.pathname.endsWith(project.id)) return route.fulfill({ json: {
      project, note, documentation: { documentation_url: 'https://example.test/docs' },
      submission: { title: 'Campus Shuttle', summary: 'A trial prototype', live_demo_url: 'https://example.test/demo',
        evidence_url: 'javascript:alert(1)' },
    } });
  });
  await expect(page.getByRole('heading', { name: 'Squad projects' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a squad' }).fill('Missing');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No matching squads.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.getByRole('button', { name: /Fixture Squad/ }).click();
  await expect(page.getByRole('heading', { name: 'Fixture Squad' })).toBeFocused();
  await expect(page.getByText('Accessible Campus Transit')).toBeVisible();
  await expect(page.getByText('Hybrid (Software + Hardware)')).toBeVisible();
  await expect(page.getByRole('link', { name: /Documentation/ })).toHaveAttribute('href', 'https://example.test/docs');
  await expect(page.getByRole('link', { name: /Live demo/ })).toHaveAttribute('href', 'https://example.test/demo');
  await expect(page.getByRole('link', { name: /Project evidence/ })).toHaveCount(0);
  const summary = page.getByRole('textbox', { name: 'Research summary' });
  const draft = 'Look into stop accessibility and ask who tested the prototype.';
  await summary.fill(draft);
  await page.getByRole('button', { name: 'Save research summary' }).click();
  await expect(page.getByRole('alert')).toContainText('The problem statement changed.');
  await page.getByRole('button', { name: 'Reload project (keep draft)' }).click();
  await expect(summary).toHaveValue(draft);
  await page.getByRole('button', { name: 'Save research summary' }).click();
  await expect(page.getByText('Research summary saved.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save research summary' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.reload();
  await page.getByRole('button', { name: /Fixture Squad/ }).click();
  await expect(summary).toHaveValue(draft);
});

test('an existing staff account can switch to Reviewer only when granted that workspace', async ({ page }) => {
  let requests = 0;
  await open(page, 'judge', ['judge','reviewer'], (route, url) => {
    if (url.pathname === '/api/reviewer/projects') {
      requests++;
      return route.fulfill({ json: { projects: [], total: 0, pageSize: 24 } });
    }
  });
  await expect(page.getByRole('heading', { name: 'Team evaluations' })).toBeVisible();
  expect(requests).toBe(0);
  await page.getByRole('combobox', { name: 'Switch workspace role' }).selectOption('reviewer');
  await expect(page.getByText('No confirmed squad projects yet.')).toBeVisible();
});
