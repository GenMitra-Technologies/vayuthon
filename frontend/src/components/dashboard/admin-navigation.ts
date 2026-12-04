export const adminNavigation = [
  {
    label: null,
    views: [
      { id: 'dashboard', label: 'Overview' },
    ],
  },
  {
    label: 'Registration',
    extra: 'deskConsentLink',
    views: [
      { id: 'squads', label: 'Squads' },
      { id: 'registrationFollowUp', label: 'Registration Follow-up' },
      { id: 'leads', label: 'CRM Leads' },
      { id: 'colleges', label: 'Colleges' },
    ],
  },
  {
    label: 'Event Operations',
    extra: 'networkNavBtn',
    views: [
      { id: 'visitors', label: 'Visitors' },
      { id: 'badges', label: 'Event Badges' },
      { id: 'seating', label: 'Seating' },
      { id: 'accommodation', label: 'Accommodation' },
      { id: 'redemptions', label: 'Food & Swag' },
      { id: 'coordinatorOps', label: 'Coordinator Tasks' },
      { id: 'complaints', label: 'Complaints & Incidents' },
      { id: 'feedback', label: 'Feedback Inbox' },
    ],
  },
  {
    label: 'Finance',
    views: [
      { id: 'collections', label: 'Visitor Collections' },
      { id: 'upgrades', label: 'Plan Upgrades' },
      { id: 'coupons', label: 'Coupons' },
      { id: 'payments', label: 'Payment Methods' },
    ],
  },
  {
    label: 'Judging & Awards',
    views: [
      { id: 'submissions', label: 'Submission Review' },
      { id: 'presentation', label: 'Stage Presentations' },
      { id: 'deliberation', label: 'Final Judging & Results' },
      { id: 'conduct', label: 'Fair Play Assessments' },
      { id: 'prizes', label: 'Prizes' },
      { id: 'credentials', label: 'Certificates' },
      { id: 'leaderboard', label: 'College Rankings' },
    ],
  },
  {
    label: 'Communications & Outreach',
    views: [
      { id: 'schedule', label: 'Schedule' },
      { id: 'announcements', label: 'Announcements' },
      { id: 'emailDelivery', label: 'Email Delivery' },
      { id: 'projectFeedback', label: 'Project Feedback' },
      { id: 'rules', label: 'Rules' },
      { id: 'sponsors', label: 'Sponsors' },
      { id: 'referrals', label: 'Referrals & Ambassadors' },
      { id: 'attribution', label: 'Traffic & Registration Sources' },
    ],
  },
  {
    label: 'Administration',
    views: [
      { id: 'users', label: 'Accounts & Access' },
      { id: 'config', label: 'Event Settings' },
    ],
  },
  {
    label: 'Account',
    extra: 'profileNavBtn',
    views: [],
  },
] as const;

// Small primary navigation for administrators. Detailed destinations stay
// addressable by their existing hash so bookmarks and handoff links continue
// to work while related tools are presented together as work areas.
export const adminWorkAreas = [
  { id: 'dashboard', label: 'Overview', views: ['dashboard'] },
  { id: 'registration', label: 'Registration', views: ['squads', 'registrationFollowUp', 'leads', 'colleges'] },
  { id: 'operations', label: 'Event Operations', views: ['visitors', 'badges', 'seating', 'accommodation', 'redemptions', 'coordinatorOps', 'complaints', 'feedback'] },
  { id: 'finance', label: 'Finance', views: ['collections', 'upgrades', 'coupons', 'payments'] },
  { id: 'judging', label: 'Judging & Awards', views: ['submissions', 'presentation', 'deliberation', 'conduct', 'prizes', 'credentials', 'leaderboard'] },
  { id: 'communications', label: 'Communications', views: ['schedule', 'announcements', 'emailDelivery', 'projectFeedback', 'rules', 'sponsors', 'referrals', 'attribution'] },
  { id: 'access', label: 'Access & Settings', views: ['users', 'config'] },
] as const;

export type AdminWorkArea = (typeof adminWorkAreas)[number]['id'];

export function getAdminWorkArea(view: AdminSubView): AdminWorkArea {
  return adminWorkAreas.find((area) => (area.views as readonly string[]).includes(view))?.id ?? 'dashboard';
}

export type AdminSubView = (typeof adminNavigation)[number]['views'][number]['id'];

const adminViews = new Set<string>(adminNavigation.flatMap((group) => group.views.map(({ id }) => id)));

export function isAdminSubView(value: string | null | undefined): value is AdminSubView {
  return typeof value === 'string' && adminViews.has(value);
}

export function getAdminHash(view: AdminSubView) {
  return view === 'dashboard' ? '#admin' : `#admin/${view}`;
}
