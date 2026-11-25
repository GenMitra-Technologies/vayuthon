import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

const read = (relPath) => fs.readFileSync(path.join(frontendRoot, relPath), 'utf8');

test('Frontend RBAC: regular admins have the staff grant tool while full user management stays Super Admin only', () => {
  const sidebar = read('src/components/dashboard/DashboardSidebar.tsx');
  assert.ok(sidebar.includes("user?.role === 'admin' || user?.role === 'super_admin'"), 'Sidebar renders admin navigation for both admin and super_admin');
  assert.match(read('src/components/dashboard/admin-navigation.ts'), /id: 'users', label: 'Accounts & Access'/);
  assert.ok(sidebar.includes("super_admin: { bg: '#FEE2E2'"), 'Sidebar defines super_admin badge styling');

  const app = read('src/components/DashboardApp.tsx');
  const routing = read('src/components/dashboard/dashboard-routing.ts');
  assert.ok(routing.includes('super_admin: ['), 'ROLE_ALLOWED_TABS includes super_admin');
  assert.ok(routing.includes("export const isAdminRole = (role?: string): boolean => role === 'admin' || role === 'super_admin';"), 'DashboardApp shares isAdminRole helper');
  assert.ok(app.includes("if (adminSubView === 'users' && user?.role !== 'super_admin') return;"), 'DashboardApp only loads adminUsers for super_admin');
  assert.ok(app.includes('userRole={user?.role}'), 'DashboardApp passes userRole to AdminPanel');

  const adminPanel = read('src/components/dashboard/sidebar/AdminPanel.tsx');
  assert.ok(adminPanel.includes("const isSuperAdmin = userRole === 'super_admin';"), 'AdminPanel derives isSuperAdmin from userRole');
  const accounts = read('src/components/dashboard/sidebar/admin/AdminAccounts.tsx');
  assert.ok(accounts.includes('if (!isSuperAdmin) return props.token ? <StaffRoleGrants'), 'Regular admins can look up accounts for staff grants');
  assert.ok(accounts.includes('return <AccountDirectory {...props} />;'), 'AdminPanel restricts the full user list to Super Admin');
  assert.ok(accounts.includes('<option value="super_admin">Super Admin</option>'), 'AdminPanel allows super_admin role selection inside Users management');

  const layout = read('src/layouts/DashboardLayout.astro');
  assert.ok(layout.includes("super_admin: { label: 'SUPER ADMIN'"), 'DashboardLayout defines SUPER ADMIN role badge');
  assert.ok(layout.includes('super_admin: ['), 'DashboardLayout defines super_admin tabs');
});

