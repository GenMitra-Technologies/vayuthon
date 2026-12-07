import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4321';
const user = { id: 'ops', email: 'ops@example.test', fullName: 'Ops Test', role: 'super_admin', isSystemToken: true };
const task = { id: 'fixture-task', assignment_type: 'zone', coordinator_id: null, status: 'assigned', instructions: 'Open the fixture desk.' };
const coordinator = { id: 'fixture-coordinator', fullName: 'Fixture Coordinator', can_manage_operations: true };

async function openOperations(page, respond) {
  await page.addInitScript(user => {
    localStorage.setItem('vayuthon_token', 'test-session');
    localStorage.setItem('vayuthon_user', JSON.stringify(user));
  }, user);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origin ? route.continue() : route.abort();
    const reply = fields => route.fulfill({ json: { success: true, ...fields } });
    return respond(route, url.pathname, reply) || reply({ user });
  });
  await page.goto(origin + '/dashboard/#admin/coordinatorOps');
}

test('an incomplete task list is not presented as an empty admin assignment queue', async ({ page }) => {
  let ready = false;
  await openOperations(page, (route, path, reply) => {
    if (path === '/api/admin/coordinator-operations') return ready
      ? reply({ assignments: [task], coordinators: [coordinator] }) : reply({ assignments: null, coordinators: [] });
  });
  await page.getByRole('tab', { name: 'Assign tasks', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /incomplete coordinator tasks/i })).toBeVisible({ timeout: 3000 });
  await expect(page.getByText('No unassigned tasks.')).toHaveCount(0);
  ready = true;
  await page.getByRole('button', { name: 'Retry loading tasks' }).click();
  await expect(page.getByText(task.instructions)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Assigned coordinator' })).toBeEnabled();
});

test('a confirmed admin assignment stays acknowledged when reloading fails', async ({ page }) => {
  let assigned = false;
  let recovered = false;
  const updates = [];
  await openOperations(page, (route, path, reply) => {
    if (path === '/api/admin/coordinator-operations') {
      if (assigned && !recovered) return route.fulfill({ status: 503, json: { success: false, error: 'Fixture list unavailable.' } });
      return reply({ assignments: [{ ...task, coordinator_id: assigned ? coordinator.id : null }], coordinators: [coordinator] });
    }
    if (path === '/api/admin/coordinator-assignments/fixture-task') {
      updates.push(route.request().postDataJSON());
      assigned = true;
      return reply({ assignment: { ...task, coordinator_id: coordinator.id } });
    }
  });
  await page.getByRole('tab', { name: 'Assign tasks', exact: true }).click();
  const assign = page.getByRole('combobox', { name: 'Assigned coordinator' });
  await assign.selectOption(coordinator.id);
  await expect(page.getByRole('alert').filter({ hasText: 'Fixture list unavailable.' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Assignment saved.' })).toBeVisible({ timeout: 3000 });
  await expect(assign).toBeDisabled();
  recovered = true;
  await page.getByRole('button', { name: 'Retry loading tasks' }).click();
  await expect(page.getByText('No unassigned tasks.')).toBeVisible();
  await page.getByRole('tab', { name: 'Assigned tasks', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Assigned coordinator' })).toHaveValue(coordinator.id);
  expect(updates).toEqual([{ coordinatorId: coordinator.id }]);
});
