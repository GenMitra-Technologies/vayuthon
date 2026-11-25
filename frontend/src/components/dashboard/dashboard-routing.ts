import type { AdminSubView, DashboardTab } from './types';

export const ROLE_ALLOWED_TABS: Record<string, DashboardTab[]> = {
  captain: ['squad', 'team', 'profile', 'payment', 'referrals', 'checkinPass', 'complaints', 'network', 'mentorTickets', 'credentials', 'register', 'deliverables', 'presentation'],
  participant: ['squad', 'team', 'profile', 'payment', 'referrals', 'checkinPass', 'complaints', 'network', 'mentorTickets', 'credentials', 'register', 'deliverables', 'presentation'],
  judge: ['profile', 'judge', 'judgeQueue', 'deliberation', 'presentation', 'network'],
  mentor: ['profile', 'mentor', 'mentorTeams', 'mentorTickets', 'presentation', 'network'],
  volunteer: ['profile', 'volunteer', 'volunteerScan', 'volunteerRedeem', 'volunteerVisitors', 'volunteerRoster', 'presentation', 'network'],
  onboarder: ['profile', 'onboarderOverview', 'onboarder', 'onboarderPayments', 'onboarderVisitors', 'onboarderVisitorList', 'onboarderCollections', 'volunteerRoster', 'presentation', 'network'],
  helpdesk: ['profile', 'helpdesk'],
  coordinator: ['profile', 'coordinator', 'coordinatorTasks', 'coordinatorIncidents', 'coordinatorContent', 'volunteerRoster', 'volunteerVisitors', 'mentorTeams', 'presentation', 'network'],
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
  if (role === 'ambassador') return 'profile';
  if (isAdminRole(role)) return 'admin';
  return 'squad';
};

export const isTabAllowedForRole = (role?: string, tab?: DashboardTab): boolean => {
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

  // Handle admin subviews (e.g. admin/squads or admin-squads or admin?sub=squads)
  if (clean.startsWith('admin')) {
    let sub: AdminSubView = 'dashboard';
    if (clean.includes('/')) {
      sub = (clean.split('?')[0].split('/')[1] || 'dashboard') as AdminSubView;
    } else if (clean.includes('-') && clean !== 'admin') {
      sub = (clean.split('-')[1] || 'dashboard') as AdminSubView;
    } else if (clean.includes('?')) {
      const params = new URLSearchParams(clean.split('?')[1]);
      sub = (params.get('sub') || params.get('view') || 'dashboard') as AdminSubView;
    }
    return { tab: 'admin', adminSub: sub };
  }

  const baseTab = clean.split(/[\/\?#&]/)[0] as DashboardTab;
  if (isTabAllowedForRole(effectiveRole, baseTab)) {
    return { tab: baseTab };
  }
  return { tab: getDefaultTabForRole(effectiveRole) };
};
