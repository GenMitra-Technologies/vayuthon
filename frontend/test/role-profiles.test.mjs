import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

const read = (relPath) => fs.readFileSync(path.join(frontendRoot, relPath), 'utf8');

test('Role-tailored profile pages cover every role without forcing builder-only fields on staff/admins', () => {
  const profile = read('src/components/dashboard/sidebar/ProfileWorkspace.tsx');

  for (const role of ['super_admin', 'admin', 'judge', 'mentor', 'coordinator', 'onboarder', 'volunteer', 'ambassador', 'captain', 'participant']) {
    assert.ok(profile.includes(`${role}: {`), `ProfileWorkspace must define metadata for ${role}`);
  }

  assert.ok(profile.includes("const isBuilder = role === 'captain' || role === 'participant';"), 'Builder-only gating separates captains/participants from staff and admin roles');
  assert.ok(profile.includes('isBuilder ? ('), 'Role section separates builder affiliation from organizational role details');
  assert.ok(profile.includes("{role === 'judge' && ("), 'Judge profile includes dedicated Assigned Judging Domains section');
  assert.ok(profile.includes("{role === 'mentor' && ("), 'Mentor profile includes dedicated Mentorship Focus Domains picker');
  assert.ok(profile.includes("{role === 'ambassador' && ("), 'Ambassador profile includes referral dashboard link and code summary');
  assert.ok(profile.includes('isSystemToken'), 'Admin token sessions show explicit read-only guard instead of failing save');
  assert.ok(profile.includes('{isBuilder && ('), 'Future plans and privacy links remain scoped to builders');

  const app = read('src/components/DashboardApp.tsx');
  assert.ok(read('src/components/dashboard/dashboard-routing.ts').includes("ambassador: ['profile', 'ambassador', 'ambassadorMilestones']"), 'DashboardApp permits ambassadors on #profile, referrals, and milestones');
  assert.ok(app.includes("localStorage.setItem('vayuthon_user', JSON.stringify({ ...next, role: primaryRoleRef.current ?? next.role }));"), 'DashboardApp persists profile updates to localStorage and syncs header');

  const layout = read('src/layouts/DashboardLayout.astro');
  assert.ok(layout.includes('dashDropdownProfileBtn'), 'DashboardLayout exposes My Profile in mobile dropdown across roles');

  const sidebar = read('src/components/dashboard/DashboardSidebar.tsx');
  const ambassadorNavigation = sidebar.split('/* Ambassador workspace */')[1]?.split('/* Admin Direct Navigation Menu')[0] || '';
  assert.ok(ambassadorNavigation.includes("renderSectionBtn('ambassador', 'Referral dashboard'") && ambassadorNavigation.includes('profileNavBtn'), 'Ambassador navigation includes the referral dashboard and My Profile');
});

