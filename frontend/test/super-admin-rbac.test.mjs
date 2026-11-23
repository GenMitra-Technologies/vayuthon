import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

const read = (relPath) => fs.readFileSync(path.join(frontendRoot, relPath), 'utf8');

test('Frontend RBAC: super_admin has full access while regular admin excludes Users page and widgets', () => {
  const sidebar = read('src/components/dashboard/DashboardSidebar.tsx');
  assert.ok(sidebar.includes("user?.role === 'admin' || user?.role === 'super_admin'"), 'Sidebar renders admin navigation for both admin and super_admin');
  assert.ok(sidebar.includes("user?.role === 'super_admin'"), 'Sidebar restricts Users nav item to super_admin');
  assert.ok(sidebar.includes("super_admin: { bg: '#FEE2E2'"), 'Sidebar defines super_admin badge styling');

  const app = read('src/components/DashboardApp.tsx');
  const routing = read('src/components/dashboard/dashboard-routing.ts');
  assert.ok(routing.includes('super_admin: ['), 'ROLE_ALLOWED_TABS includes super_admin');
  assert.ok(routing.includes("export const isAdminRole = (role?: string): boolean => role === 'admin' || role === 'super_admin';"), 'DashboardApp shares isAdminRole helper');
  assert.ok(app.includes("if (adminSubView === 'users' && user?.role !== 'super_admin') return;"), 'DashboardApp only loads adminUsers for super_admin');
  assert.ok(app.includes('userRole={user?.role}'), 'DashboardApp passes userRole to AdminPanel');

  const adminPanel = read('src/components/dashboard/sidebar/AdminPanel.tsx');
  assert.ok(adminPanel.includes("const isSuperAdmin = userRole === 'super_admin';"), 'AdminPanel derives isSuperAdmin from userRole');
  assert.ok(adminPanel.includes("{activeSubView === 'users' && !isSuperAdmin && ("), 'AdminPanel renders Access Restricted guard for non-super_admin on users view');
  assert.ok(adminPanel.includes('Super Admin access required to manage users.'), 'AdminPanel shows explicit restricted message when regular admin visits users subview');
  assert.ok(adminPanel.includes('<option value="super_admin">Super Admin</option>'), 'AdminPanel allows super_admin role selection inside Users management');

  const layout = read('src/layouts/DashboardLayout.astro');
  assert.ok(layout.includes("super_admin: { label: 'SUPER ADMIN'"), 'DashboardLayout defines SUPER ADMIN role badge');
  assert.ok(layout.includes('super_admin: ['), 'DashboardLayout defines super_admin tabs');
});

