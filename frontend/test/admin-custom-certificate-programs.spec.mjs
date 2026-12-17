import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';

test('create a reusable certificate type and assign it only after reviewing the recipient', async ({ page }) => {
  const user = { id: 'program-admin', fullName: 'Program Admin', email: 'ops@example.test', role: 'admin', isSystemToken: true };
  let program = null;
  let assigned = 0;
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    const reply = data => route.fulfill({ json: { success: true, ...data } });
    if (url.pathname === '/api/admin/credentials/options') return reply({ teams: [], awards: [] });
    if (url.pathname === '/api/admin/certificate-programs') {
      if (req.method() === 'POST') {
        program = { id: 'test-program', revision: 0, ...req.postDataJSON() };
        return reply({ program });
      }
      return reply({ programs: program ? [program] : [], total: program ? 1 : 0 });
    }
    if (url.pathname === '/api/admin/certificate-programs/test-program/design') return reply({ program, design: null });
    if (url.pathname === '/api/admin/certificate-programs/test-program/issued') return reply({
      certificates: assigned ? [{ id: 'CERT-fixture', name: 'Course Learner', reference: 'Batch 1', revoked: false }] : [], total: assigned,
    });
    if (url.pathname === '/api/admin/certificate-programs/test-program/issue') {
      assigned++;
      expect(req.postDataJSON()).toMatchObject({ name: 'Course Learner', email: 'learner@example.test', reference: 'Batch 1', revision: 0, approved: true });
      return reply({ id: 'CERT-fixture', alreadyIssued: false });
    }
    if (url.pathname.startsWith('/api/')) return reply({ user, team: null });
    return url.origin === origin ? route.continue() : route.abort();
  });
  await page.goto(origin + '/dashboard/#admin/credentials');
  await page.getByRole('button', { name: 'Custom certificates', exact: true }).click();
  await page.getByRole('button', { name: 'New certificate type' }).click();
  const editor = page.getByRole('dialog', { name: 'New certificate type' });
  await editor.getByLabel('Type name').fill('Course Completion');
  await editor.getByLabel('Printed certificate title').fill('Certificate of Course Completion');
  await editor.getByLabel('Template style').selectOption('academic');
  await editor.getByRole('button', { name: 'Save certificate type' }).click();
  await expect(page.getByRole('heading', { name: 'Course Completion assignments' })).toBeVisible();
  await page.getByLabel('Recipient name').fill('Course Learner');
  await page.getByLabel('Recipient email').fill('learner@example.test');
  await page.getByLabel('Batch or programme reference').fill('Batch 1');
  await page.getByRole('button', { name: 'Preview assignment' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm certificate assignment' });
  await expect(dialog.getByText(/Course Learner \(learner@example\.test\)/)).toBeVisible();
  expect(assigned).toBe(0);
  await dialog.getByRole('button', { name: 'Confirm and assign' }).click();
  await expect(page.getByRole('link', { name: 'Open verification link' })).toHaveAttribute('href', '/verify?id=CERT-fixture');
  await expect(page.getByText('Course Learner', { exact: true })).toBeVisible();
  expect(assigned).toBe(1);
});
