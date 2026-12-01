import { adminNavigation, isAdminSubView } from './admin-navigation.ts';
import type { AdminSubView, DashboardTab } from './types';

export const ROLE_ALLOWED_TABS: Record<string, DashboardTab[]> = {
  captain: ['squad', 'team', 'accommodation', 'profile', 'payment', 'referrals', 'checkinPass', 'complaints', 'network', 'mentorTickets', 'credentials', 'register', 'deliverables', 'project-report', 'presentation'],
  participant: ['squad', 'team', 'accommodation', 'profile', 'payment', 'referrals', 'checkinPass', 'complaints', 'network', 'mentorTickets', 'credentials', 'register', 'deliverables', 'project-report', 'presentation'],
  judge: ['profile', 'judge', 'judgeQueue', 'deliberation', 'presentation', 'network'],
  mentor: ['profile', 'mentor', 'mentorTeams', 'mentorTickets', 'presentation', 'network'],
  volunteer: ['profile', 'eventBadges', 'volunteer', 'volunteerScan', 'volunteerRedeem', 'volunteerVisitors', 'volunteerRoster', 'presentation', 'network'],
  onboarder: ['profile', 'eventBadges', 'onboarderOverview', 'onboarder', 'onboarderPayments', 'onboarderVisitors', 'onboarderVisitorList', 'onboarderCollections', 'volunteerRoster', 'presentation', 'network'],
  helpdesk: ['profile', 'helpdesk'],
  coordinator: ['profile', 'eventBadges', 'coordinator', 'coordinatorTasks', 'coordinatorIncidents', 'coordinatorContent', 'volunteerRoster', 'volunteerVisitors', 'mentorTeams', 'presentation', 'network'],
  ambassador: ['profile'],
  super_admin: [
    'profile',
    'admin',
    'presentation',
    'network',
    'complaints',
    'judge', 'judgeQueue', 'deliberation',
    'mentor', 'mentorTeams', 'mentorTickets',
    'volunteer', 'volunteerScan', 'volunteerRedeem', 'volunteerVisitors', 'volunteerRoster',
    'onboarderOverview', 'onboarder', 'onboarderPayments', 'onboarderVisitors', 'onboarderVisitorList', 'onboarderCollections',
    'coordinator', 'coordinatorTasks', 'coordinatorIncidents', 'coordinatorContent',
  ],
  admin: [
    'profile',
    'admin',
    'presentation',
    'network',
    'complaints',
    'judge', 'judgeQueue', 'deliberation',
    'mentor', 'mentorTeams', 'mentorTickets',
    'volunteer', 'volunteerScan', 'volunteerRedeem', 'volunteerVisitors', 'volunteerRoster',
    'onboarderOverview', 'onboarder', 'onboarderPayments', 'onboarderVisitors', 'onboarderVisitorList', 'onboarderCollections',
    'coordinator', 'coordinatorTasks', 'coordinatorIncidents', 'coordinatorContent',
  ],
};

export const isAdminRole = (role?: string): boolean => role === 'admin' || role === 'super_admin';

export const getDefaultTabForRole = (role?: string): DashboardTab => {
  if (role === 'judge') return 'judgeQueue';
  if (role === 'mentor') return 'mentorTickets';
  if (role === 'volunteer') return 'volunteer';
  if (role === 'onboarder') return 'onboarderOverview';
  if (role === 'helpdesk') return 'helpdesk';
  if (role === 'coordinator') return 'coordinator';
  if (role === 'ambassador') return 'ambassador';
  if (isAdminRole(role)) return 'admin';
  return 'squad';
};

export const isTabAllowedForRole = (role?: string, tab?: DashboardTab): boolean => {
  if (role === 'ambassador' && tab === 'ambassador') return true;
  const effectiveRole = role || 'participant';
  const allowed = ROLE_ALLOWED_TABS[effectiveRole] || ['squad'];
  return !!tab && allowed.includes(tab === 'privacy' || tab === 'eventFeedback' ? 'profile' : tab);
};

export const parseDashboardHash = (
  hashStr: string,
  role?: string
): { tab: DashboardTab; adminSub?: AdminSubView } => {
  const effectiveRole = role || 'participant';
  const clean = hashStr.replace(/^#/, '').trim();
  if (!clean) {
    return { tab: getDefaultTabForRole(effectiveRole) };
  }

  // Preserve the slash, hyphen, and query forms used by existing admin links.
  const [route, query] = clean.split('?');
  const legacyAdminAlias = /^admin-([a-z0-9-]+)$/i.exec(route);
  if (legacyAdminAlias) {
    if (!isAdminRole(effectiveRole)) return { tab: getDefaultTabForRole(effectiveRole) };
    const alias = legacyAdminAlias[1].toLowerCase();
    const matched = adminNavigation.map((group) => group.views).reduce<(typeof adminNavigation)[number]['views'][number][]>(
      (views, groupViews) => [...views, ...groupViews],
      []
    ).find(({ id, label }) =>
      id.toLowerCase() === alias || label.toLowerCase().replace(/[^a-z0-9]+/g, '-') === alias
    );
    return { tab: 'admin', adminSub: matched?.id ?? 'dashboard' };
  }
  const adminRoute = /^admin(?:[/-]([^/]+))?\/?$/.exec(route);
  if (adminRoute) {
    if (!isAdminRole(effectiveRole)) {
      return { tab: getDefaultTabForRole(effectiveRole) };
    }
    const params = new URLSearchParams(query);
    const requested = adminRoute[1] ?? params.get('sub') ?? params.get('view');
    return { tab: 'admin', adminSub: isAdminSubView(requested) ? requested : 'dashboard' };
  }

  const baseTab = clean.split(/[\/\?#&]/)[0] as DashboardTab;
  if (isTabAllowedForRole(effectiveRole, baseTab)) {
    return { tab: baseTab };
  }
  return { tab: getDefaultTabForRole(effectiveRole) };
};
