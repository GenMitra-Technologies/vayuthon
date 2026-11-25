import StaffRoleGrants from './StaffRoleGrants';
import { resolveApiBase } from '../../../utils/api-base';
import React, { useEffect, useRef, useState, useSyncExternalStore, lazy } from 'react';
import { createPortal } from 'react-dom';
import type { AdminSubView, AuthUser, AdminRegistrationSummary } from '../types';

const AdminConductPanel = lazy(() => import('./admin/AdminConductPanel'));
const AdminJuryWorkflow = lazy(() => import('./admin/AdminJuryWorkflow'));
const AdminConfigPanel = lazy(() => import('./admin/AdminConfigPanel'));
const AdminPaymentsPanel = lazy(() => import('./admin/AdminPaymentsPanel'));
const AdminCouponsPanel = lazy(() => import('./admin/AdminCouponsPanel'));
const AdminRegistrationPlanUpgrades = lazy(() => import('./admin/AdminRegistrationPlanUpgrades'));
const AdminCoordinatorOperationsPanel = lazy(() => import('./admin/AdminCoordinatorOperationsPanel'));
const AdminSchedulePanel = lazy(() => import('./admin/AdminSchedulePanel'));
const AdminPrizesPanel = lazy(() => import('./admin/AdminPrizesPanel'));
const AdminSponsorsPanel = lazy(() => import('./admin/AdminSponsorsPanel'));
const AdminRulesPanel = lazy(() => import('./admin/AdminRulesPanel'));
const AdminAnnouncementsPanel = lazy(() => import('./admin/AdminAnnouncementsPanel'));
const AdminVisitorPanel = lazy(() => import('./admin/AdminVisitorPanel'));
const AdminCertificatesPanel = lazy(() => import('./admin/AdminCertificatesPanel'));
const AdminPresentationPanel = lazy(() => import('./admin/AdminPresentationPanel'));
const AdminRedemptionsPanel = lazy(() => import('./admin/AdminRedemptionsPanel'));
const AdminLeaderboardPanel = lazy(() => import('./admin/AdminLeaderboardPanel'));
const AdminFeedbackPanel = lazy(() => import('./admin/AdminFeedbackPanel'));
const AdminReferralsPanel = lazy(() => import('./admin/AdminReferralsPanel'));
const AdminIncidentQueue = lazy(() => import('./admin/AdminIncidentQueue'));
const AdminComplaintsPanel = lazy(() => import('./admin/AdminComplaintsPanel'));
const AdminAttributionPanel = lazy(() => import('./admin/AdminAttributionPanel'));
const AdminSubmissionReviewPanel = lazy(() => import('./admin/AdminSubmissionReviewPanel'));
const AdminDirectSquadPanel = lazy(() => import('./admin/AdminDirectSquadPanel'));

function subscribeToAdminHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getAdminHash() {
  return window.location.hash;
}

function normalizeWhatsAppNumber(rawPhone: unknown): string {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 13 && digits.startsWith('091')) digits = digits.slice(1);
  if (digits.length === 10) {
    if (!/^[6-9]\d{9}$/.test(digits)) return '';
    digits = `91${digits}`;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : '';
}

interface Participant {
  name: string;
  email: string;
  phone?: string;
  college?: string;
  degree?: string;
  graduationYear?: number;
  isCaptain?: boolean;
}

type TableEdit = { teamId: string; value: string; conflict?: string; error?: string };

interface SquadRegistration {
  id: string;
  teamName: string;
  tableNumber?: string | null;
  plan?: string | null;
  amountPaid?: number;
  problemStatement: string;
  medium: string;
  captain: {
    name: string;
    email: string;
    phone: string;
  };
  status: string;
  participantCount: number;
  participants?: Participant[];
  payment?: {
    orderId?: string;
    provider?: string;
    amount?: number;
    status?: string;
  } | null;
  assignments?: Array<{
    id: string;
    staffId: string;
    assignmentType: 'mentor' | 'jury';
    createdAt?: string;
    staff?: { id: string; fullName: string; email: string; role?: string } | null;
  }>;
  evaluations?: Array<{
    id: string;
    judgeId: string;
    roundKind?: string;
    totalScore: number | string;
    status: string;
    updatedAt?: string;
    judge?: { id: string; fullName: string; email: string } | null;
  }>;
  createdAt?: string;
}

interface AdminPanelProps {
  adminUsers: any[];
  adminRegistrations?: SquadRegistration[];
  registrationSummary?: AdminRegistrationSummary;
  totalUserCount?: number;
  dataStatus: 'loading' | 'ready' | 'error';
  userRole?: AuthUser['role'];
  onRoleChange: (userId: string, newRole: string) => void;
  onRefresh?: () => void;
  onTableSaved: (teamId: string, tableNumber: string | null) => void;
  token?: string | null;
  activeSubView: AdminSubView;
  setActiveSubView: (v: AdminSubView) => void;
}

export default function AdminPanel({
  adminUsers,
  adminRegistrations = [],
  registrationSummary,
  totalUserCount = adminUsers.length,
  dataStatus,
  userRole,
  onRoleChange,
  onRefresh,
  onTableSaved,
  token,
  activeSubView,
  setActiveSubView,
}: AdminPanelProps) {
  const isSuperAdmin = userRole === 'super_admin';
  const [exporting, setExporting] = useState(false);
  const [exportingTalent, setExportingTalent] = useState(false);
  const [searchSquad, setSearchSquad] = useState('');
  const [mediumFilter, setMediumFilter] = useState<string>('all');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [tableEdit, setTableEdit] = useState<TableEdit | null>(null);
  const [savingTable, setSavingTable] = useState(false);
  const [tableNotice, setTableNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchUser, setSearchUser] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [openUserRoleMenu, setOpenUserRoleMenu] = useState<string | null>(null);
  const [userRoleMenuPosition, setUserRoleMenuPosition] = useState({ top: 0, left: 0 });
  const userActionsTrigger = useRef<HTMLButtonElement>(null);
  const [staffGrantTarget, setStaffGrantTarget] = useState<{ id: string; email: string } | null>(null);
  const [roleDialogUser, setRoleDialogUser] = useState<any | null>(null);
  const [roleDialogSelection, setRoleDialogSelection] = useState('');
  const [collapsedUserTeams, setCollapsedUserTeams] = useState<Set<string>>(() => new Set());
  const isSeating = activeSubView === 'seating';
  const adminHash = useSyncExternalStore(subscribeToAdminHash, getAdminHash, () => '');
  const [adminPath, adminQuery] = adminHash.split('?');
  const selectedTab = adminPath === `#admin/${activeSubView}` ? new URLSearchParams(adminQuery).get('tab') : null;
  const showIncidentQueue = activeSubView === 'complaints' && selectedTab === 'incidents';
  const linkedSquadId = adminPath === `#admin/${activeSubView}`
    ? new URLSearchParams(adminQuery).get('squad')
    : null;
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'super_admin' | 'admin' | 'judge' | 'mentor' | 'volunteer' | 'onboarder' | 'helpdesk' | 'coordinator' | 'ambassador' | 'captain' | 'participant'>('mentor');
  const [staffCoordinatorWorkstream, setStaffCoordinatorWorkstream] = useState<'operations' | 'content' | 'both'>('operations');
  const [addingStaff, setAddingStaff] = useState(false);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [assignmentEmail, setAssignmentEmail] = useState('');
  const [assignmentType, setAssignmentType] = useState<'mentor' | 'jury'>('mentor');
  const [assigningTeamId, setAssigningTeamId] = useState<string | null>(null);
  const [removingAssignmentId, setRemovingAssignmentId] = useState<string | null>(null);
  const apiBase = resolveApiBase();

  useEffect(() => {
    if (!openUserRoleMenu) return;
    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && (target.closest('.admin-user-more') || target.closest('.admin-user-role-menu'))) return;
      setOpenUserRoleMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenUserRoleMenu(null); };
    const closeOnScroll = () => setOpenUserRoleMenu(null);
    document.addEventListener('pointerdown', closeFromOutside);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeOnScroll, true);
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [openUserRoleMenu]);

  useEffect(() => {
    if (!addStaffOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !addingStaff) setAddStaffOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [addStaffOpen, addingStaff]);

  const toggleUserRoleMenu = (event: React.MouseEvent<HTMLButtonElement>, userId: string) => {
    if (openUserRoleMenu === userId) { setOpenUserRoleMenu(null); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 174;
    const menuHeight = 76;
    userActionsTrigger.current = event.currentTarget;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const top = rect.bottom + menuHeight + 8 <= window.innerHeight ? rect.bottom + 5 : Math.max(8, rect.top - menuHeight - 5);
    setUserRoleMenuPosition({ top, left });
    setOpenUserRoleMenu(userId);
  };

  const roleColors: Record<string, { bg: string; text: string; border: string }> = {
    super_admin: { bg: '#FEE2E2', text: '#991B1B', border: '#F87171' },
    admin: { bg: '#FEE2E2', text: '#DC2626', border: '#FCA5A5' },
    judge: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
    mentor: { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' },
    captain: { bg: '#FFF1EB', text: '#FF5500', border: '#FFD9CC' },
    participant: { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' },
    volunteer: { bg: '#F3E8FF', text: '#9333EA', border: '#D8B4FE' },
    onboarder: { bg: '#DCFCE7', text: '#15803D', border: '#86EFAC' },
    helpdesk: { bg: '#FFF7ED', text: '#C2410C', border: '#FDBA74' },
    coordinator: { bg: '#E0F2FE', text: '#0369A1', border: '#7DD3FC' },
    ambassador: { bg: '#FCE7F3', text: '#BE185D', border: '#F9A8D4' },
  };

  const mediumColors: Record<string, { bg: string; text: string; border: string }> = {
    software: { bg: '#EFF6FF', text: '#2563EB', border: '#BFDBFE' },
    hardware: { bg: '#FFF7ED', text: '#EA580C', border: '#FED7AA' },
    hybrid: { bg: '#FAF5FF', text: '#7E22CE', border: '#E9D5FF' },
  };

  // Calculations for Operations KPIs
  const totalSquads = registrationSummary?.totalSquads ?? adminRegistrations.length;
  let totalBuilders = 0;
  let hardwareHybridCount = 0;
  let softwareCount = 0;
  let confirmedCount = 0;

  if (registrationSummary) {
    ({ totalBuilders, hardwareHybridCount, softwareCount, confirmedCount } = registrationSummary);
  } else adminRegistrations.forEach((team) => {
    totalBuilders += team.participantCount || team.participants?.length || 0;
    if (team.medium === 'hardware' || team.medium === 'hybrid') {
      hardwareHybridCount++;
    }
    if (team.medium === 'software') {
      softwareCount++;
    }
    if (['confirmed', 'checked_in'].includes(team.status) || ['success', 'paid', 'captured'].includes(team.payment?.status || '')) {
      confirmedCount++;
    }
  });

  const roleCounts: Record<string, number> = {};
  adminUsers.forEach((user) => {
    const role = (user.role || 'participant').toLowerCase();
    roleCounts[role] = (roleCounts[role] || 0) + 1;
  });

  const saveTable = async (edit: TableEdit, teamName: string) => {
    setSavingTable(true);
    setTableNotice('');
    try {
      const response = await fetch(`${apiBase}/api/admin/teams/${encodeURIComponent(edit.teamId)}/table`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ tableNumber: edit.value, allowDuplicate: Boolean(edit.conflict) }),
      });
      const result = await response.json();
      if (response.status === 409 && typeof result.conflict === 'string') {
        setTableEdit({ ...edit, conflict: result.conflict, error: undefined });
        return;
      }
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not save the table assignment.');
      onTableSaved(edit.teamId, result.tableNumber);
      setTableEdit(null);
      setTableNotice(result.tableNumber
        ? `${teamName} assigned to table ${result.tableNumber}.`
        : `Table assignment cleared for ${teamName}.`);
    } catch (error) {
      setTableEdit({ ...edit, error: error instanceof Error ? error.message : 'Could not save the table assignment.' });
    } finally {
      setSavingTable(false);
    }
  };

  // Filter squads
  const filteredSquads = adminRegistrations.filter((t) => {
    const q = searchSquad.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (t.teamName || '').toLowerCase().includes(q) ||
      (t.problemStatement || '').toLowerCase().includes(q) ||
      (t.captain?.name || '').toLowerCase().includes(q) ||
      (t.captain?.email || '').toLowerCase().includes(q);

    const matchesMedium = mediumFilter === 'all' || (t.medium || '').toLowerCase() === mediumFilter;
    const confirmed = ['confirmed', 'checked_in'].includes(t.status) || ['success', 'captured'].includes(t.payment?.status || '');
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'confirmed' ? confirmed : !confirmed);

    return matchesSearch && matchesMedium && matchesStatus && (!isSeating || !unassignedOnly || !t.tableNumber?.trim());
  });

  const displayedSquads = linkedSquadId
    ? adminRegistrations.filter((team) => team.id === linkedSquadId)
    : filteredSquads;

  const closeSquad = () => {
    setTableEdit(null);
    if (linkedSquadId) window.location.hash = adminPath;
  };

  // Filter users
  const filteredUsers = adminUsers.filter((u) => {
    const q = searchUser.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.role || '').toLowerCase().includes(q) ||
      (u.organization || '').toLowerCase().includes(q);

    const matchesRole = roleFilter === 'all' || (u.role || '').toLowerCase() === roleFilter;

    return matchesSearch && matchesRole;
  });

  const teamsByUserEmail = new Map<string, SquadRegistration>();
  adminRegistrations.forEach((team) => {
    (team.participants || []).forEach((participant: any) => {
      if (participant.email) teamsByUserEmail.set(participant.email.toLowerCase(), team);
    });
    if (team.captain?.email) teamsByUserEmail.set(team.captain.email.toLowerCase(), team);
  });
  const userGroups = new Map<string, { key: string; title?: string; team: SquadRegistration | null; users: any[] }>();
  filteredUsers.forEach((u) => {
    const role = (u.role || 'participant').toLowerCase();
    const team = u.email ? teamsByUserEmail.get(u.email.toLowerCase()) || null : null;
    const staffGroup = role === 'admin' || role === 'super_admin'
      ? { key: 'staff:admins', title: 'Admins & Super Admins' }
      : role === 'judge'
        ? { key: 'staff:judges', title: 'Judges' }
        : role === 'coordinator'
          ? { key: 'staff:coordinators', title: 'Coordinators' }
          : role !== 'captain' && role !== 'participant'
            ? { key: `staff:${role}`, title: `${role.replace(/_/g, ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase())}s` }
            : null;
    const standaloneParticipant = !team && (role === 'captain' || role === 'participant');
    const key = standaloneParticipant
      ? `individual-top:${u.id}`
      : staffGroup?.key || (team ? `team:${team.id}` : `user:${u.id}`);
    const group = userGroups.get(key) || { key, title: staffGroup?.title || (team ? team.teamName : undefined), team, users: [] };
    group.users.push(u);
    userGroups.set(key, group);
  });
  const groupedUsers = [...userGroups.values()].sort((a, b) => {
    const order = (group: typeof a) => group.key.startsWith('individual-top:') ? 0 : group.key.startsWith('team:') ? 1 : group.key.startsWith('staff:') ? 2 : 3;
    return order(a) - order(b);
  });

  const handleExportCsv = async () => {
    const t = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);
    if (!t) return;
    setExporting(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/export/csv`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vayuthon_participants.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert('Failed to export CSV: ' + e.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportSponsorTalentCsv = async () => {
    const t = token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);
    if (!t) return;
    setExportingTalent(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/export/sponsor-talent/csv`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (!res.ok) throw new Error('Talent export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vayuthon_2026_talent_directory.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert('Failed to export Talent Directory: ' + e.message);
    } finally {
      setExportingTalent(false);
    }
  };

  const handleRefreshAll = () => {
    if (onRefresh) {
      onRefresh();
    }
  };

  const handleAddStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setAddingStaff(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fullName: staffName, email: staffEmail, password: staffPassword, role: staffRole, coordinatorWorkstream: staffRole === 'coordinator' ? staffCoordinatorWorkstream : undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to add staff account.');
      setStaffName(''); setStaffEmail(''); setStaffPassword(''); setStaffCoordinatorWorkstream('operations');
      setAddStaffOpen(false);
      onRefresh?.();
    } catch (error: any) {
      alert(error.message || 'Unable to add staff account.');
    } finally {
      setAddingStaff(false);
    }
  };

  const handleStaffAssignment = async (event: React.FormEvent, teamId: string) => {
    event.preventDefault();
    if (!token) return;
    setAssigningTeamId(teamId);
    try {
      const res = await fetch(`${apiBase}/api/admin/assignments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ teamId, staffEmail: assignmentEmail, assignmentType }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to assign staff.');
      setAssignmentEmail('');
      onRefresh?.();
    } catch (error: any) {
      alert(error.message || 'Unable to assign staff.');
    } finally {
      setAssigningTeamId(null);
    }
  };

  const handleRemoveAssignment = async (teamId: string, assignment: NonNullable<SquadRegistration['assignments']>[number]) => {
    if (!token) return;
    setRemovingAssignmentId(assignment.id);
    try {
      const res = await fetch(`${apiBase}/api/admin/assignments/${teamId}/${assignment.staffId}/${assignment.assignmentType}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to remove assignment.');
      onRefresh?.();
    } catch (error: any) {
      alert(error.message || 'Unable to remove assignment.');
    } finally {
      setRemovingAssignmentId(null);
    }
  };

  const subViewHeaders: Record<AdminSubView, { tag: string; title: string; subtitle: string; showExport?: boolean }> = {
    dashboard: {
      tag: 'ADMIN OVERVIEW',
      title: 'Overview',
      subtitle: 'See real-time stats, team registrations, and overall hackathon progress.',
      showExport: true,
    },
    squads: {
      tag: 'TEAM REGISTRATIONS',
      title: 'Squads',
      subtitle: 'View registered teams, team members, payment status, and project submissions.',
      showExport: true,
    },
    seating: {
      tag: 'EVENT OPERATIONS',
      title: 'Seating',
      subtitle: 'Find squads and manage their table assignments.',
    },
    submissions: {
      tag: 'PRIVATE · ADMIN ONLY',
      title: 'Project Submission Review',
      subtitle: 'Manage both timed phases: documentation URLs first, then project repository and demo links.',
      showExport: false,
    },
    feedback: { tag: 'EVENT FEEDBACK', title: 'Feedback Inbox', subtitle: 'Review event experiences, website issues, and suggestions.' },
    colleges: {
      tag: 'REGISTRATION',
      title: 'Colleges',
      subtitle: 'Manage the college directory, partner pipeline, incoming requests, and participant affiliations.',
    },
    leaderboard: {
      tag: 'CAMPUS CLASH LEADERBOARD',
      title: 'College Rankings',
      subtitle: 'Review internal standings, manage college awards and scoring, and inspect the audit log.',
      showExport: false,
    },
    users: {
      tag: 'USER ACCOUNTS',
      title: 'Accounts & Access',
      subtitle: isSuperAdmin ? 'Manage accounts and their roles.' : 'Grant or revoke Volunteer and Helpdesk access by account email.',
      showExport: false,
    },
    visitors: {
      tag: 'VISITOR CHECK-IN',
      title: 'Visitor List',
      subtitle: 'See all guests and visitors registered at the onboarding desk.',
      showExport: false,
    },
    collections: {
      tag: 'VISITOR PAYMENTS',
      title: 'Visitor Collections',
      subtitle: 'Track entry fees collected via cash or UPI from event visitors.',
      showExport: false,
    },
    config: {
      tag: 'EVENT SETTINGS',
      title: 'Event Settings',
      subtitle: 'Manage registration controls, event dates, venue details, and the live broadcast.',
      showExport: false,
    },
    payments: {
      tag: 'PAYMENT SETTINGS',
      title: 'Payment Methods',
      subtitle: 'Enable or disable cash, UPI, or online payment options for teams and guests.',
      showExport: false,
    },
    coupons: { tag: 'FINANCE', title: 'Coupons', subtitle: 'Manage registration discounts.' },
    upgrades: { tag: 'FINANCE', title: 'Plan Upgrades', subtitle: 'Review and manage registration plan changes.' },
    coordinatorOps: {
      tag: 'EVENT COORDINATION',
      title: 'Coordinator Tasks',
      subtitle: 'Create and assign tasks, track coordinator work, and manage workstream access.',
      showExport: false,
    },
    complaints: {
      tag: 'CONTROL DESK',
      title: 'Complaints & Incidents',
      subtitle: 'Triage squad complaints and track incidents reported by coordinators.',
      showExport: false,
    },
    schedule: {
      tag: 'EVENT SCHEDULE',
      title: 'Schedule & Milestones',
      subtitle: 'Set up hackathon checkpoints, mentoring hours, meal times, and final judging.',
      showExport: false,
    },
    prizes: {
      tag: 'PRIZES & AWARDS',
      title: 'Prizes & Awards',
      subtitle: 'Configure track bounties, cash prizes, and awards for winning teams.',
      showExport: false,
    },
    sponsors: {
      tag: 'PARTNERS & SPONSORS',
      title: 'Sponsors & Partners',
      subtitle: 'Manage partner logos, sponsorship tiers, and website links.',
      showExport: false,
    },
    rules: {
      tag: 'GUIDELINES',
      title: 'Rules & Code of Conduct',
      subtitle: 'Review and update competition rules, safety instructions, and event guidelines.',
      showExport: false,
    },
    announcements: {
      tag: 'LIVE BROADCASTS',
      title: 'Announcements & Live Updates',
      subtitle: 'Post announcements and updates directly to participants’ screens.',
      showExport: false,
    },
    presentation: {
      tag: 'STAGE PRESENTATIONS',
      title: 'Stage Presentations',
      subtitle: 'Manage presentation queues, live audience votes, and final presentation tracks.',
      showExport: false,
    },
    conduct: { tag: 'CONFIDENTIAL · ORGANISER ONLY', title: 'Fair Play Assessments', subtitle: 'Record team conduct and individual recognition scores, then review internal suggestions. These records are separate from technical project judging.', showExport: false },
    deliberation: {
      tag: 'FINAL JUDGING & RESULTS',
      title: 'Final Judging & Results',
      subtitle: 'Manage jury rounds and deliberation, lock the official podium, and publish the verified winners.',
      showExport: false,
    },
    redemptions: {
      tag: 'FOOD & SWAG DESK',
      title: 'Food & Swag Setup',
      subtitle: 'Configure meal and swag redemptions and check station totals.',
      showExport: false,
    },
    credentials: {
      tag: 'CERTIFICATES & BADGES',
      title: 'Certificates',
      subtitle: 'Issue verifiable winner and participation certificates and manage their designs.',
      showExport: false,
    },
    referrals: {
      tag: 'OUTREACH & AMBASSADORS',
      title: 'Referrals & Ambassadors',
      subtitle: 'Manage student ambassadors, approve creator applications, and audit paid referral counts.',
      showExport: false,
    },
    attribution: {
      tag: 'TRAFFIC & CONVERSIONS',
      title: 'Traffic & Registration Sources',
      subtitle: 'Analyze where registrations and website viewers are coming from across digital channels.',
      showExport: false,
    },
  };

  const currentHeader = subViewHeaders[activeSubView] || subViewHeaders.dashboard;

  if (dataStatus !== 'ready') {
    return (
      <section className="dash-card">
        {dataStatus === 'error' ? (
          <>
            <p role="alert">Couldn’t load admin records.</p>
            <button type="button" className="btn-builder-orange" onClick={onRefresh}>Try again</button>
          </>
        ) : <p role="status">Loading admin records…</p>}
      </section>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Unified Command & Operations Header Card (Single dynamic header, no duplicates) */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '12px',
        padding: '16px 20px',
        boxShadow: '3px 3px 0 #0B0F19',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
      }}>
        <div>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#DC2626', fontWeight: 800 }}>
            {currentHeader.tag}
          </span>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, margin: '2px 0 0', color: '#0B0F19' }}>
            {currentHeader.title}
          </h2>
          <p style={{ color: '#64748B', fontSize: '12px', margin: '2px 0 0' }}>
            {currentHeader.subtitle}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          {activeSubView === 'squads' && <a className="btn-builder-white" href="#admin/config?tab=capacity">Registration capacity</a>}
          {activeSubView === 'schedule' && <a className="btn-builder-white" href="#admin/config?tab=schedule">Event date & duration</a>}
          {activeSubView === 'announcements' && <a className="btn-builder-white" href="#admin/config?tab=broadcast">Live broadcast settings</a>}
          {activeSubView === 'config' && <a className="btn-builder-white" href="#admin/submissions?tab=settings">Submission windows</a>}
          {activeSubView === 'users' && isSuperAdmin && <button type="button" aria-haspopup="dialog" onClick={() => setAddStaffOpen(true)} className="btn-builder" style={{ padding: '7px 12px', fontSize: '11.5px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', borderRadius: '6px' }}><span aria-hidden="true">＋</span><span>Add account</span></button>}
          {!['feedback', 'deliberation', 'conduct', 'coupons', 'upgrades', 'colleges', 'leaderboard', 'credentials', 'complaints', 'coordinatorOps'].includes(activeSubView) && (
          <button
            type="button"
            onClick={handleRefreshAll}
            className="btn-builder-white"
            style={{
              padding: '7px 12px',
              fontSize: '11.5px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              borderRadius: '6px',
            }}
            title="Refresh telemetry"
          >
            <span>⟳</span>
            <span>Refresh</span>
          </button>
          )}

          {currentHeader.showExport && (
            <>
              {activeSubView === 'squads' && (
                <AdminDirectSquadPanel apiBase={apiBase} token={token || ''} onCreated={onRefresh} />
              )}
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exporting}
                className="btn-builder"
                style={{
                  padding: '7px 12px',
                  fontSize: '11.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  borderRadius: '6px',
                }}
                title="Export registered squads"
              >
                <span>⬇</span>
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportSponsorTalentCsv}
                disabled={exportingTalent}
                className="btn-builder"
                style={{
                  padding: '7px 12px',
                  fontSize: '11.5px',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  borderRadius: '6px',
                  background: '#F0FDF4',
                  borderColor: '#BBF7D0',
                  color: '#166534',
                }}
                title="Export opted-in talent directory"
              >
                <span>🎓</span>
                <span>{exportingTalent ? 'Exporting...' : 'Talent CSV'}</span>
              </button>
            </>
          )}
          {activeSubView === 'redemptions' && <div id="admin-redemptions-header-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }} />}
        </div>
      </div>

      {/* Operations Telemetry KPI Counters (Shown on Dashboard & Squads views) */}
      {(activeSubView === 'dashboard' || activeSubView === 'squads' || !activeSubView) && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '10px',
        }}>
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '10px',
            padding: '12px 14px',
            boxShadow: '2px 2px 0 #0B0F19',
          }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
              TOTAL SQUADS
            </div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#0B0F19', marginTop: '2px' }}>
              {totalSquads}
            </div>
            <div style={{ fontSize: '10.5px', color: '#059669', fontWeight: 600, marginTop: '2px' }}>
              ✓ {confirmedCount} Confirmed
            </div>
          </div>

          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '10px',
            padding: '12px 14px',
            boxShadow: '2px 2px 0 #0B0F19',
          }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
              CONFIRMED BUILDERS
            </div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#10B981', marginTop: '2px' }}>
              {totalBuilders}
            </div>
            <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
              Across all squads
            </div>
          </div>

          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '10px',
            padding: '12px 14px',
            boxShadow: '2px 2px 0 #0B0F19',
          }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
              HARDWARE / HYBRID
            </div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#FF5500', marginTop: '2px' }}>
              {hardwareHybridCount}
            </div>
            <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
              {softwareCount} Software AI
            </div>
          </div>

          {isSuperAdmin && (
            <div style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '10px',
              padding: '12px 14px',
              boxShadow: '2px 2px 0 #0B0F19',
            }}>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
                REGISTERED ACCOUNTS
              </div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#4F46E5', marginTop: '2px' }}>
                {totalUserCount}
              </div>
              <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
                Platform users
              </div>
            </div>
          )}

          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '10px',
            padding: '12px 14px',
            boxShadow: '2px 2px 0 #0B0F19',
          }}>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
              EDITION
            </div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, color: '#0B0F19', marginTop: '3px' }}>
              VAYUTHON 2026
            </div>
            <div style={{ fontSize: '10px', color: '#10B981', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace" }}>
              ● RUNTIME ACTIVE
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SUB-VIEW 0: DASHBOARD (MISSION CONTROL OVERVIEW & QUICK ACTIONS) */}
      {/* ============================================================== */}
      {activeSubView === 'dashboard' && (
        <section className="dash-card" aria-labelledby="admin-needs-attention">
          <h2 id="admin-needs-attention" className="dash-panel-title">Needs attention</h2>
          <div className="payment-workspace-actions">
            <button type="button" className="btn-builder-white" onClick={() => {
              setStatusFilter('pending');
              setMediumFilter('all');
              setSearchSquad('');
              setActiveSubView('squads');
            }}>Pending registrations</button>
            <button type="button" className="btn-builder-white" onClick={() => setActiveSubView('submissions')}>Review submissions</button>
            <a className="btn-builder-white" href="#admin/complaints?tab=incidents">Open coordinator incidents</a>
            <button type="button" className="btn-builder-white" onClick={() => setActiveSubView('deliberation')}>Judging and results</button>
          </div>
        </section>
      )}
      {(activeSubView === 'dashboard' || !activeSubView) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Quick Actions Shortcuts */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '12px',
          }}>
            <button
              type="button"
              onClick={() => setActiveSubView('squads')}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
                boxShadow: '2px 2px 0 #0B0F19',
                cursor: 'pointer',
                transition: 'transform 0.1s ease',
              }}
            >
              <div style={{ fontSize: '18px', marginBottom: '4px' }}>📁</div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
                Squads Pipeline
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                {totalSquads} squads registered ({confirmedCount} confirmed) →
              </div>
            </button>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setActiveSubView('users')}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  textAlign: 'left',
                  boxShadow: '2px 2px 0 #0B0F19',
                  cursor: 'pointer',
                  transition: 'transform 0.1s ease',
                }}
              >
                <div style={{ fontSize: '18px', marginBottom: '4px' }}>🛡️</div>
                <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
                  User Permissions
                </div>
                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                  {totalUserCount} platform user accounts →
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveSubView('config')}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
                boxShadow: '2px 2px 0 #0B0F19',
                cursor: 'pointer',
                transition: 'transform 0.1s ease',
              }}
            >
              <div style={{ fontSize: '18px', marginBottom: '4px' }}>⚙️</div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
                Event Config
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                Registration toggle & submission cutoff →
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubView('announcements')}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
                boxShadow: '2px 2px 0 #0B0F19',
                cursor: 'pointer',
                transition: 'transform 0.1s ease',
              }}
            >
              <div style={{ fontSize: '18px', marginBottom: '4px' }}>📢</div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
                Live Announcements
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                Broadcast live alerts & ticker updates →
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubView('redemptions')}
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '14px 16px',
                textAlign: 'left',
                boxShadow: '2px 2px 0 #0B0F19',
                cursor: 'pointer',
                transition: 'transform 0.1s ease',
              }}
            >
              <div style={{ fontSize: '18px', marginBottom: '4px' }}>🍽️</div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#0B0F19' }}>
                Food & Swag Setup
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                Configure perks per plan, stations & live claims →
              </div>
            </button>
          </div>

          {/* 2-Column Overview: Recent Squads + Recent Users */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '16px',
          }}>
            {/* Recent Squads Summary */}
            <div style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '12px',
              padding: '16px',
              boxShadow: '3px 3px 0 #0B0F19',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, margin: 0 }}>
                  Recent Squad Registrations
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSubView('squads')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#FF5500',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  View All ({totalSquads}) →
                </button>
              </div>

              {adminRegistrations.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                  No squads registered yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {adminRegistrations.slice(0, 4).map((sq) => {
                    const mCol = mediumColors[sq.medium] || mediumColors.software;
                    return (
                      <div
                        key={sq.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          background: '#F8FAFC',
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '13px', color: '#0B0F19' }}>
                            {sq.teamName}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>
                            Captain: {sq.captain?.name} &bull; {sq.participantCount} builders
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <span style={{
                            fontSize: '9.5px',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            background: mCol.bg,
                            color: mCol.text,
                            textTransform: 'uppercase',
                          }}>
                            {sq.medium}
                          </span>
                          <span style={{
                            fontSize: '9.5px',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            background: sq.status === 'confirmed' ? '#ECFDF5' : '#FEF3C7',
                            color: sq.status === 'confirmed' ? '#059669' : '#D97706',
                            textTransform: 'uppercase',
                          }}>
                            {sq.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Registered Platform Users (Super Admin only) */}
            {isSuperAdmin && (
              <div style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '12px',
                padding: '16px',
                boxShadow: '3px 3px 0 #0B0F19',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, margin: 0 }}>
                    Recent Platform Users
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveSubView('users')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#FF5500',
                      fontSize: '11.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Manage Users ({totalUserCount}) →
                  </button>
                </div>

                {adminUsers.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                    No users recorded yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {adminUsers.slice(0, 4).map((u) => {
                      const rCol = roleColors[u.role] || roleColors.participant;
                      return (
                        <div
                          key={u.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '10px 12px',
                            background: '#F8FAFC',
                            borderRadius: '8px',
                            border: '1px solid #E2E8F0',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1, marginRight: '8px' }}>
                            <div style={{ fontWeight: 700, fontSize: '13px', color: '#0B0F19', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {u.fullName || 'Anonymous'}
                            </div>
                            <div style={{ fontSize: '11px', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {u.email}
                            </div>
                          </div>
                          <span style={{
                            fontSize: '9.5px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: rCol.bg,
                            color: rCol.text,
                            border: `1px solid ${rCol.border}`,
                            textTransform: 'uppercase',
                            flexShrink: 0,
                          }}>
                            {u.role}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SUB-VIEW 1: SQUAD REGISTRATIONS & PIPELINE (OPERATIONAL CONSOLE) */}
      {/* ============================================================== */}
      {(activeSubView === 'squads' || isSeating) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* Filter Bar */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '10px',
            padding: '10px 14px',
            boxShadow: '2px 2px 0 #0B0F19',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', gap: '8px', flex: '1 1 260px' }}>
              <input
                type="text"
                placeholder="Search squads by name, statement, captain..."
                value={searchSquad}
                onChange={(e) => setSearchSquad(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #CBD5E1',
                  fontSize: '12px',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>Track:</span>
              {(['all', 'software', 'hardware', 'hybrid'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMediumFilter(m)}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1px solid',
                    borderColor: mediumFilter === m ? '#0B0F19' : '#E2E8F0',
                    background: mediumFilter === m ? '#0B0F19' : '#FFFFFF',
                    color: mediumFilter === m ? '#FFFFFF' : '#475569',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textTransform: 'uppercase',
                  }}
                >
                  {m}
                </button>
              ))}

              <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600, marginLeft: '4px' }}>Status:</span>
              {(['all', 'confirmed', 'pending'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '5px',
                    border: '1px solid',
                    borderColor: statusFilter === s ? '#0B0F19' : '#E2E8F0',
                    background: statusFilter === s ? '#0B0F19' : '#FFFFFF',
                    color: statusFilter === s ? '#FFFFFF' : '#475569',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textTransform: 'uppercase',
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
            {isSeating && <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <input
                type="checkbox"
                checked={unassignedOnly}
                disabled={savingTable}
                onChange={(event) => {
                  setUnassignedOnly(event.target.checked);
                  closeSquad();
                }}
              />
              Unassigned tables only
            </label>}
          </div>

          {linkedSquadId && (
            <button className="admin-squad-back-button" type="button" disabled={savingTable} onClick={closeSquad}>
              ← Back to all squads
            </button>
          )}

          {tableNotice && <p role="status">{tableNotice}</p>}

          {/* Squad Table Card */}
          <div className={`admin-squad-table-card${linkedSquadId ? ' is-detail-view' : ''}`} style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            overflow: 'hidden',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            {displayedSquads.length === 0 ? (
              <div style={{ padding: '30px', textAlign: 'center', color: '#64748B', fontSize: '12.5px' }}>
                No squad registrations match the specified criteria.
              </div>
            ) : (
              <div className={`admin-squad-table-wrap${linkedSquadId ? ' is-detail-view' : ''}`} style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#475569' }}>
                      <th style={{ padding: '10px 14px' }}>TEAM NAME</th>
                      <th scope="col" style={{ padding: '10px 14px' }}>TABLE</th>
                      <th style={{ padding: '10px 14px' }}>TRACK</th>
                      <th style={{ padding: '10px 14px' }}>CAPTAIN</th>
                      <th style={{ padding: '10px 14px' }}>ROSTER</th>
                      <th style={{ padding: '10px 14px' }}>STATUS</th>
                      <th style={{ padding: '10px 14px' }}>ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedSquads.map((team) => {
                      const med = (team.medium || 'software').toLowerCase();
                      const medStyle = mediumColors[med] || mediumColors.software;
                      const isExpanded = linkedSquadId === team.id;
                      const participants = team.participants || [];
                      const assignments = team.assignments || [];
                      const mentorAssignments = assignments.filter((assignment) => assignment.assignmentType === 'mentor');
                      const juryAssignments = assignments.filter((assignment) => assignment.assignmentType === 'jury');
                      const evaluations = team.evaluations || [];

                      return (
                        <React.Fragment key={team.id}>
                          <tr className="admin-squad-summary-row" style={{ borderBottom: isExpanded ? 'none' : '1px solid #E2E8F0' }}>
                            <td style={{ padding: '10px 14px', fontWeight: 800, color: '#0B0F19' }}>
                              <div style={{ fontSize: '12.5px' }}>{team.teamName}</div>
                              {team.createdAt && (
                                <div style={{ fontSize: '10px', color: '#94A3B8', fontFamily: "'JetBrains Mono', monospace" }}>
                                  {new Date(team.createdAt).toLocaleDateString()}
                                </div>
                              )}
                            </td>

                            <td style={{ padding: '10px 14px' }}>
                              {team.tableNumber?.trim() || 'Unassigned'}
                            </td>

                            <td style={{ padding: '10px 14px' }}>
                              <span style={{
                                fontFamily: "'JetBrains Mono', monospace",
                                fontSize: '9.5px',
                                fontWeight: 800,
                                textTransform: 'uppercase',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                background: medStyle.bg,
                                color: medStyle.text,
                                border: `1px solid ${medStyle.border}`,
                              }}>
                                {team.medium}
                              </span>
                            </td>

                            <td style={{ padding: '10px 14px' }}>
                              <div style={{ fontWeight: 600, fontSize: '12px' }}>{team.captain.name}</div>
                              <div style={{ fontSize: '10.5px', color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                                {team.captain.email}
                              </div>
                            </td>

                            <td style={{ padding: '10px 14px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px' }}>
                              <span
                                aria-label={`${team.participantCount || participants.length} builders`}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}
                              >
                                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                  <circle cx="10" cy="7" r="4" />
                                  <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
                                </svg>
                                <span>{team.participantCount || participants.length}</span>
                              </span>
                            </td>

                            <td style={{ padding: '10px 14px' }}>
                              <span style={{
                                fontFamily: "'JetBrains Mono', monospace",
                                fontSize: '9.5px',
                                fontWeight: 800,
                                padding: '2px 6px',
                                borderRadius: '4px',
                                textTransform: 'uppercase',
                                background: team.status === 'confirmed' || team.payment?.status === 'captured' ? '#ECFDF5' : '#FEF3C7',
                                color: team.status === 'confirmed' || team.payment?.status === 'captured' ? '#059669' : '#D97706',
                                border: team.status === 'confirmed' || team.payment?.status === 'captured' ? '1px solid #A7F3D0' : '1px solid #FDE68A',
                              }}>
                                {team.status === 'confirmed' || team.payment?.status === 'captured' ? 'CONFIRMED' : team.status || 'PENDING'}
                              </span>
                            </td>

                            <td style={{ padding: '10px 14px' }}>
                              <button
                                type="button"
                                aria-label={`${isSeating ? 'Manage seating' : 'View details'} for ${team.teamName}`}
                                title="View details"
                                onClick={() => {
                                  setTableEdit(null);
                                  window.location.hash = `admin/${activeSubView}?squad=${encodeURIComponent(team.id)}`;
                                }}
                                className="admin-squad-view-button"
                              >
                                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
                                  <path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </button>
                            </td>
                          </tr>

                          {/* Expandable Member Details Row */}
                          {isExpanded && (
                            <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #CBD5E1' }}>
                              <td colSpan={7} style={{ padding: '12px 16px' }}>
                                <div className="admin-squad-expanded-problem admin-squad-table-allocation">
                                  <div className="admin-squad-table-allocation-summary">
                                    <div>
                                      <div className="admin-squad-detail-label">Table allocation</div>
                                      <p>{team.tableNumber?.trim() || 'Unassigned'}</p>
                                    </div>
                                    {!isSeating && (
                                      <a className="btn-builder-white" href={`#admin/seating?squad=${encodeURIComponent(team.id)}`}>Manage seating</a>
                                    )}
                                    {isSeating && tableEdit?.teamId !== team.id && (
                                      <button
                                        type="button"
                                        className="btn-builder-white"
                                        aria-label={`${team.tableNumber?.trim() ? 'Edit' : 'Assign'} table for ${team.teamName}`}
                                        disabled={savingTable}
                                        onClick={() => {
                                          setTableNotice('');
                                          setTableEdit({ teamId: team.id, value: team.tableNumber || '' });
                                        }}
                                      >
                                        {team.tableNumber?.trim() ? 'Edit table' : 'Assign table'}
                                      </button>
                                    )}
                                  </div>
                                  {isSeating && tableEdit && tableEdit.teamId === team.id && (
                                    <form
                                      onSubmit={(event) => {
                                        event.preventDefault();
                                        void saveTable(tableEdit, team.teamName);
                                      }}
                                      className="admin-squad-table-editor"
                                    >
                                      <label>
                                        Table number
                                        <input
                                          aria-label={`Table number for ${team.teamName}`}
                                          value={tableEdit.value}
                                          maxLength={50}
                                          disabled={savingTable}
                                          onChange={(event) => setTableEdit({ teamId: team.id, value: event.target.value })}
                                        />
                                      </label>
                                      <small>Leave blank to clear the assignment.</small>
                                      {tableEdit.conflict && (
                                        <p className="dash-alert-error" role="alert">This table is already assigned to {tableEdit.conflict}.</p>
                                      )}
                                      {tableEdit.error && <p className="dash-alert-error" role="alert">{tableEdit.error}</p>}
                                      <div className="admin-squad-table-editor-actions">
                                        <button type="submit" className="btn-builder-orange" disabled={savingTable}>
                                          {savingTable ? 'Saving…' : tableEdit.conflict ? 'Assign anyway' : 'Save table'}
                                        </button>
                                        <button type="button" className="btn-builder-white" disabled={savingTable} onClick={() => setTableEdit(null)}>
                                          Cancel
                                        </button>
                                      </div>
                                    </form>
                                  )}
                                </div>
                                {!isSeating && <>
                                <div className="admin-squad-expanded-problem">
                                  <div className="admin-squad-detail-label">Registration payment</div>
                                  <p>{team.payment?.status ? `Latest payment: ${team.payment.status}` : 'No payment status recorded'}</p>
                                  {typeof team.amountPaid === 'number' && <p>Recorded amount paid: ₹{team.amountPaid.toLocaleString('en-IN')}</p>}
                                  {team.plan === 'team_pass' && (
                                    <a className="btn-builder-white" href={`#admin/upgrades?squad=${encodeURIComponent(team.id)}`}>Review plan upgrade</a>
                                  )}
                                </div>
                                <div className="admin-squad-expanded-problem">
                                  <div>PROBLEM STATEMENT</div>
                                  <p>{team.problemStatement || 'No problem statement provided.'}</p>
                                </div>
                                <div style={{ fontSize: '11px', fontWeight: 800, marginBottom: '6px', color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                                  ROSTER MEMBERS ({participants.length}):
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px' }}>
                                  {participants.map((p, pIdx) => (
                                    <div
                                      key={pIdx}
                                      style={{
                                        background: '#FFFFFF',
                                        border: '1px solid #E2E8F0',
                                        borderRadius: '6px',
                                        padding: '8px 12px',
                                        fontSize: '11px',
                                      }}
                                    >
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <span style={{ fontWeight: 700, color: '#0B0F19' }}>{p.name}</span>
                                        {p.isCaptain && (
                                          <span style={{ fontSize: '9px', fontWeight: 800, color: '#FF5500', background: '#FFF1EB', padding: '1px 5px', borderRadius: '3px' }}>
                                            CAPTAIN
                                          </span>
                                        )}
                                      </div>
                                      <div style={{ color: '#64748B', fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', marginTop: '2px' }}>
                                        {p.email} • {p.phone || 'No phone'}
                                      </div>
                                      {(p.college || p.degree) && (
                                        <div style={{ color: '#475569', fontSize: '10px', marginTop: '2px' }}>
                                          {p.college} {p.degree ? `(${p.degree})` : ''}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                                <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #E2E8F0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                                  <div>
                                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#B45309', fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px' }}>ASSIGNED MENTORS ({mentorAssignments.length})</div>
                                    {mentorAssignments.length === 0 ? <div style={{ fontSize: '11px', color: '#64748B' }}>No mentor assigned.</div> : mentorAssignments.map((assignment) => (
                                      <div key={assignment.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '6px', padding: '6px 8px', marginBottom: '5px' }}>
                                        <div style={{ minWidth: 0 }}><div style={{ fontSize: '11px', fontWeight: 700, overflowWrap: 'anywhere' }}>{assignment.staff?.fullName || assignment.staff?.email || 'Assigned mentor'}</div><div style={{ fontSize: '10px', color: '#78716C', overflowWrap: 'anywhere' }}>{assignment.staff?.email}</div></div>
                                        <button type="button" onClick={() => handleRemoveAssignment(team.id, assignment)} disabled={removingAssignmentId === assignment.id} style={{ border: '1px solid #F59E0B', background: '#FFFFFF', color: '#B45309', borderRadius: '4px', padding: '3px 6px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}>{removingAssignmentId === assignment.id ? '…' : 'Remove'}</button>
                                      </div>
                                    ))}
                                  </div>
                                  <div>
                                    <div style={{ fontSize: '10px', fontWeight: 800, color: '#4338CA', fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px' }}>ASSIGNED JUDGES ({juryAssignments.length})</div>
                                    {juryAssignments.length === 0 ? <div style={{ fontSize: '11px', color: '#64748B' }}>No judge assigned.</div> : juryAssignments.map((assignment) => (
                                      <div key={assignment.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center', background: '#EEF2FF', border: '1px solid #C7D2FE', borderRadius: '6px', padding: '6px 8px', marginBottom: '5px' }}>
                                        <div style={{ minWidth: 0 }}><div style={{ fontSize: '11px', fontWeight: 700, overflowWrap: 'anywhere' }}>{assignment.staff?.fullName || assignment.staff?.email || 'Assigned judge'}</div><div style={{ fontSize: '10px', color: '#4F46E5', overflowWrap: 'anywhere' }}>{assignment.staff?.email}</div></div>
                                        <button type="button" onClick={() => handleRemoveAssignment(team.id, assignment)} disabled={removingAssignmentId === assignment.id} style={{ border: '1px solid #818CF8', background: '#FFFFFF', color: '#4338CA', borderRadius: '4px', padding: '3px 6px', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}>{removingAssignmentId === assignment.id ? '…' : 'Remove'}</button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #E2E8F0' }}>
                                  <div style={{ fontSize: '10px', fontWeight: 800, color: '#047857', fontFamily: "'JetBrains Mono', monospace", marginBottom: '6px' }}>JURY SCORECARDS ({evaluations.length})</div>
                                  {evaluations.length === 0 ? <div style={{ fontSize: '11px', color: '#64748B' }}>No scorecards submitted yet.</div> : evaluations.map((evaluation) => (
                                    <div key={evaluation.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center', background: evaluation.status === 'submitted' ? '#ECFDF5' : '#F8FAFC', border: `1px solid ${evaluation.status === 'submitted' ? '#A7F3D0' : '#CBD5E1'}`, borderRadius: '6px', padding: '7px 9px', marginBottom: '5px', flexWrap: 'wrap' }}>
                                      <div><strong style={{ fontSize: '11px' }}>{evaluation.judge?.fullName || evaluation.judge?.email || 'Assigned judge'}</strong><div style={{ fontSize: '10px', color: '#64748B' }}>{evaluation.roundKind || 'legacy'} · {evaluation.status === 'submitted' ? 'Submitted' : 'Draft'}{evaluation.updatedAt ? ` · ${new Date(evaluation.updatedAt).toLocaleString()}` : ''}</div></div>
                                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: 800, color: evaluation.status === 'submitted' ? '#047857' : '#475569' }}>{Number(evaluation.totalScore || 0)}/100</span>
                                    </div>
                                  ))}
                                </div>
                                <form onSubmit={(event) => handleStaffAssignment(event, team.id)} style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #E2E8F0', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                  <strong style={{ fontSize: '11px' }}>Assign staff</strong>
                                  <input maxLength={150} required type="email" value={assignmentEmail} onChange={(e) => setAssignmentEmail(e.target.value)} placeholder="Mentor or judge email" style={{ flex: '1 1 190px', padding: '7px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '11px' }} />
                                  <select value={assignmentType} onChange={(e) => setAssignmentType(e.target.value as 'mentor' | 'jury')} style={{ padding: '7px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '11px' }}>
                                    <option value="mentor">Mentor</option><option value="jury">Jury</option>
                                  </select>
                                  <button type="submit" disabled={assigningTeamId === team.id} className="btn-builder" style={{ padding: '7px 10px', cursor: 'pointer', fontSize: '11px' }}>{assigningTeamId === team.id ? 'Assigning…' : 'Assign'}</button>
                                </form>
                                </>}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SUB-VIEW 2: USER PRIVILEGES & ROLE AUTHORITY                  */}
      {/* ============================================================== */}
      {activeSubView === 'users' && !isSuperAdmin && token && <StaffRoleGrants token={token} />}
      {activeSubView === 'users' && isSuperAdmin && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {/* User Filter Bar */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '10px',
            padding: '10px 12px',
            boxShadow: '2px 2px 0 #0B0F19',
            display: 'flex',
            justifyContent: 'flex-start',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}>
            <div style={{ display: 'flex', flex: '1 1 300px' }}>
              <input
                type="text"
                placeholder="Search users by name, email, role, or college..."
                value={searchUser}
                onChange={(e) => setSearchUser(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 12px',
                  borderRadius: '6px',
                  border: '1px solid #CBD5E1',
                  fontSize: '12px',
                }}
              />
            </div>

            <select
              aria-label="Filter users by role"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#475569', fontSize: '12px', fontWeight: 700, flex: '0 0 180px' }}
            >
              <option value="all">All roles</option>
              {(['super_admin', 'admin', 'judge', 'mentor', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'captain', 'participant'] as const).map((r) => (
                <option key={r} value={r}>{r.replace('_', ' ').toUpperCase()}</option>
              ))}
            </select>
          </div>
          <div className="admin-user-role-counts" aria-label="User counts by role">
            {(['super_admin', 'admin', 'judge', 'mentor', 'captain', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'participant'] as const).map((role) => (
              <span key={role} style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '5px 8px', border: `1px solid ${(roleColors[role] || roleColors.participant).border}`, borderRadius: '7px', background: (roleColors[role] || roleColors.participant).bg, color: (roleColors[role] || roleColors.participant).text, fontSize: '10px', fontWeight: 700, lineHeight: 1, flex: '0 0 auto' }}>
                {role.replace('_', ' ').toUpperCase()}
                <strong style={{ display: 'inline-grid', placeItems: 'center', minWidth: '19px', height: '19px', padding: '0 4px', borderRadius: '5px', background: '#FFFFFFB8', color: (roleColors[role] || roleColors.participant).text, fontSize: '10px' }}>{roleCounts[role] || 0}</strong>
              </span>
            ))}
          </div>

          {/* User Table Card */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            overflow: 'hidden',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div className="admin-user-table-scroll" style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#475569' }}>
                    <th style={{ padding: '10px 14px' }}>USER IDENTITY</th>
                    <th style={{ padding: '10px 14px' }}>CONTACT</th>
                    <th style={{ padding: '10px 14px' }}>ORGANIZATION</th>
                    <th style={{ padding: '10px 14px' }}>ROLE</th>
                    <th style={{ padding: '10px 14px' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '28px', textAlign: 'center', color: '#64748B', fontSize: '12px' }}>
                        No users match the search criteria.
                      </td>
                    </tr>
                  ) : (
                    groupedUsers.flatMap(({ key, title, users }) => [
                      ...(title ? [
                        <tr key={`group-heading:${key}`} style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
                          <td colSpan={5} style={{ padding: 0 }}>
                            <button
                              type="button"
                              aria-expanded={!collapsedUserTeams.has(key)}
                              onClick={() => setCollapsedUserTeams((current) => {
                                const next = new Set(current);
                                if (next.has(key)) next.delete(key);
                                else next.add(key);
                                return next;
                              })}
                              style={{ width: '100%', padding: '9px 14px', border: 0, background: 'transparent', color: '#0B0F19', fontSize: '11px', fontWeight: 800, textAlign: 'left', cursor: 'pointer' }}
                            >
                              <span aria-hidden="true" style={{ display: 'inline-block', width: 16, color: '#64748B' }}>{collapsedUserTeams.has(key) ? '▸' : '▾'}</span>
                              {title} <span style={{ color: '#64748B', fontWeight: 600 }}>· {users.length} account{users.length === 1 ? '' : 's'}</span>
                            </button>
                          </td>
                        </tr>,
                      ] : []),
                      ...((title && collapsedUserTeams.has(key)) ? [] : users.map((u) => {
                      const col = roleColors[u.role] || { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' };
                      const whatsappNumber = normalizeWhatsAppNumber(u.phone);
                      const canWhatsApp = Boolean(whatsappNumber);
                      const whatsappMessage = `Hi ${u.fullName || 'there'}, VAYUTHON support is contacting you regarding your account.`;
                      return (
                        <tr key={u.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                          <td data-label="User identity" style={{ padding: '10px 14px', fontWeight: 700, color: '#0B0F19' }}>
                            <div className="admin-user-identity" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div className="admin-user-avatar" style={{
                                width: '26px',
                                height: '26px',
                                borderRadius: '50%',
                                background: '#0B0F19',
                                color: '#FFFFFF',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                fontSize: '11px',
                              }}>
                                {(u.fullName?.charAt(0) || 'U').toUpperCase()}
                              </div>
                              <div className="admin-user-identity-copy">
                                <div className="admin-user-name" style={{ fontSize: '12.5px' }}>{u.fullName}</div>
                              </div>
                            </div>
                          </td>

                          <td data-label="Contact" className="admin-user-contact-column" style={{ padding: '10px 14px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#475569' }}>
                            <div className="admin-user-contact">
                              <span>{u.email || '—'}</span>
                              {u.phone && <span className="admin-user-phone">{u.phone}</span>}
                            </div>
                          </td>

                          <td data-label="Organization" style={{ padding: '10px 14px', color: '#64748B', fontSize: '11.5px' }}>
                            {u.organization || '—'}
                          </td>

                          <td data-label="Role" style={{ padding: '10px 14px' }}>
                            <span style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: '4px',
                              background: col.bg,
                              color: col.text,
                              border: `1px solid ${col.border}`,
                              textTransform: 'uppercase',
                              fontFamily: "'JetBrains Mono', monospace",
                            }}>
                              {u.role}
                            </span>
                          </td>

                          <td data-label="Actions" className="admin-user-reassign-column" style={{ padding: '10px 14px' }}>
                            <div className="admin-user-actions">
                              {canWhatsApp ? (
                                <a className="admin-user-whatsapp" href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(whatsappMessage)}`} target="_blank" rel="noopener noreferrer" aria-label={`Message ${u.fullName} on WhatsApp`} title={`Message ${u.fullName} on WhatsApp (+${whatsappNumber})`}>
                                  <img src="/brand/whatsapp.svg" alt="" aria-hidden="true" />
                                </a>
                              ) : (
                                <button className="admin-user-whatsapp" type="button" disabled aria-label="No phone number available for WhatsApp Business" title="No usable phone number is recorded"><img src="/brand/whatsapp.svg" alt="" aria-hidden="true" /></button>
                              )}
                              <div className="admin-user-role-menu-wrap">
                                <button className="admin-user-more" type="button" aria-label={`More actions for ${u.fullName}`} aria-expanded={openUserRoleMenu === u.id} aria-haspopup="menu" onClick={(event) => toggleUserRoleMenu(event, u.id)}>⋮</button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })),
                    ])
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {openUserRoleMenu && typeof document !== 'undefined' && createPortal(
        <div className="admin-user-role-menu" role="menu" aria-label="User actions" style={{ position: 'fixed', top: userRoleMenuPosition.top, left: userRoleMenuPosition.left }}>
          <button type="button" role="menuitem" onClick={() => {
            const user = adminUsers.find((candidate) => candidate.id === openUserRoleMenu);
            if (user) { setRoleDialogUser(user); setRoleDialogSelection(user.role); }
            setOpenUserRoleMenu(null);
          }}><span>Change role</span><span aria-hidden="true">›</span></button>
          {token && adminUsers.some((user) => user.id === openUserRoleMenu && user.email && !['admin', 'super_admin'].includes(user.role)) && (
            <button type="button" role="menuitem" onClick={() => {
              const user = adminUsers.find((candidate) => candidate.id === openUserRoleMenu);
              if (user) setStaffGrantTarget({ id: user.id, email: user.email });
              setOpenUserRoleMenu(null);
            }}><span>Additional staff access</span><span aria-hidden="true">›</span></button>
          )}
        </div>,
        document.body,
      )}

      {activeSubView === 'users' && token && staffGrantTarget && (
        <StaffRoleGrants token={token} target={staffGrantTarget} onClose={() => { setStaffGrantTarget(null); userActionsTrigger.current?.focus(); }} />
      )}

      {roleDialogUser && <div className="admin-role-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRoleDialogUser(null); }}>
        <section className="admin-role-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-role-dialog-title">
          <div className="admin-role-dialog-head"><div><span>// ACCOUNT PERMISSIONS</span><h2 id="admin-role-dialog-title">Change user role</h2><p>Choose the access level for <strong>{roleDialogUser.fullName}</strong>.</p></div><button type="button" aria-label="Close dialog" onClick={() => setRoleDialogUser(null)}>×</button></div>
          <label className="admin-role-dialog-field">Role<select autoFocus value={roleDialogSelection} onChange={(event) => setRoleDialogSelection(event.target.value)}>
            {(['participant', 'captain', 'judge', 'mentor', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'admin', 'super_admin'] as const).map((role) => <option key={role} value={role}>{role.replace('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase())}</option>)}
          </select></label>
          <div className="admin-role-dialog-current">Current role: <strong>{String(roleDialogUser.role || '').replace('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase())}</strong></div>
          <div className="admin-role-dialog-actions"><button type="button" className="btn-builder-white" onClick={() => setRoleDialogUser(null)}>Cancel</button><button type="button" className="btn-builder" disabled={!roleDialogSelection || roleDialogSelection === roleDialogUser.role} onClick={() => { onRoleChange(roleDialogUser.id, roleDialogSelection); setRoleDialogUser(null); }}>Save role</button></div>
        </section>
      </div>}

      {addStaffOpen && typeof document !== 'undefined' && createPortal(
        <div className="admin-role-dialog-backdrop" onMouseDown={(event) => { if (!addingStaff && event.target === event.currentTarget) setAddStaffOpen(false); }}>
          <section className="admin-role-dialog admin-add-account-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-add-account-title">
            <div className="admin-role-dialog-head">
              <div><span>// USER MANAGEMENT</span><h2 id="admin-add-account-title">Create an account</h2><p>Add a participant or staff member and assign their portal role.</p></div>
              <button type="button" aria-label="Close dialog" disabled={addingStaff} onClick={() => setAddStaffOpen(false)}>×</button>
            </div>
            <form onSubmit={handleAddStaff} className="admin-add-account-form">
              <label className="admin-role-dialog-field">Full name<input autoFocus maxLength={100} minLength={2} required value={staffName} onChange={(event) => setStaffName(event.target.value)} placeholder="Enter full name" /></label>
              <label className="admin-role-dialog-field">Email address<input maxLength={150} required type="email" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} placeholder="name@example.com" /></label>
              <label className="admin-role-dialog-field">Temporary password<input maxLength={100} required minLength={8} type="password" value={staffPassword} onChange={(event) => setStaffPassword(event.target.value)} placeholder="At least 8 characters" /></label>
              <label className="admin-role-dialog-field">Portal role<select value={staffRole} onChange={(event) => setStaffRole(event.target.value as typeof staffRole)}>
                <option value="mentor">Mentor</option><option value="judge">Judge</option><option value="volunteer">Volunteer</option><option value="onboarder">Onboarder</option><option value="helpdesk">Helpdesk</option><option value="coordinator">Coordinator</option><option value="ambassador">Ambassador</option><option value="admin">Admin</option><option value="super_admin">Super Admin</option><option value="captain">Captain</option><option value="participant">Participant</option>
              </select></label>
              {staffRole === 'coordinator' && <label className="admin-role-dialog-field">Coordinator access<select value={staffCoordinatorWorkstream} onChange={(event) => setStaffCoordinatorWorkstream(event.target.value as typeof staffCoordinatorWorkstream)}><option value="operations">Operations</option><option value="content">Content</option><option value="both">Operations + content</option></select></label>}
              <div className="admin-role-dialog-actions"><button type="button" className="btn-builder-white" disabled={addingStaff} onClick={() => setAddStaffOpen(false)}>Cancel</button><button type="submit" className="btn-builder" disabled={addingStaff}>{addingStaff ? 'Creating account…' : 'Create account'}</button></div>
            </form>
          </section>
        </div>,
        document.body,
      )}

      {activeSubView === 'visitors' && <AdminVisitorPanel apiBase={apiBase} token={token || ''} view="list" />}
      {activeSubView === 'feedback' && <AdminFeedbackPanel apiBase={apiBase} token={token || ''} />}
      {(activeSubView === 'colleges' || activeSubView === 'leaderboard') && (
        <AdminLeaderboardPanel key={activeSubView} apiBase={apiBase} token={token || ''} workspace={activeSubView === 'colleges' ? 'directory' : 'rankings'} />
      )}
      {activeSubView === 'collections' && <AdminVisitorPanel apiBase={apiBase} token={token || ''} view="collections" />}

      {/* SUBVIEW 3: EVENT CONFIG */}
      {activeSubView === 'config' && <AdminConfigPanel apiBase={apiBase} token={token || ''} selectedTab={selectedTab} />}
      {activeSubView === 'payments' && <AdminPaymentsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'coupons' && <AdminCouponsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'upgrades' && <AdminRegistrationPlanUpgrades apiBase={apiBase} token={token || ''} squadId={linkedSquadId} />}
      {activeSubView === 'coordinatorOps' && <AdminCoordinatorOperationsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'complaints' && (
        <div className="dashboard-workspace">
          <nav className="admin-workspace-toolbar" aria-label="Complaints and incidents">
            <a className={!showIncidentQueue ? 'btn-builder' : 'btn-builder-white'} aria-current={!showIncidentQueue ? 'page' : undefined} href="#admin/complaints">Squad complaints</a>
            <a className={showIncidentQueue ? 'btn-builder' : 'btn-builder-white'} aria-current={showIncidentQueue ? 'page' : undefined} href="#admin/complaints?tab=incidents">Coordinator incidents</a>
          </nav>
          {showIncidentQueue
            ? <AdminIncidentQueue apiBase={apiBase} token={token || ''} />
            : <AdminComplaintsPanel apiBase={apiBase} token={token || ''} />}
        </div>
      )}

      {/* SUBVIEW 4: SCHEDULE ITINERARY */}
      {activeSubView === 'schedule' && <AdminSchedulePanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 5: PRIZES & PODIUMS */}
      {activeSubView === 'prizes' && <AdminPrizesPanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 6: SPONSORS & PARTNERS */}
      {activeSubView === 'sponsors' && <AdminSponsorsPanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 7: RULES & GUIDELINES */}
      {activeSubView === 'rules' && <AdminRulesPanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 8: ANNOUNCEMENTS & TICKER */}
      {activeSubView === 'announcements' && <AdminAnnouncementsPanel apiBase={apiBase} token={token || ''} />}

      {/* SUBVIEW 9: LIVE PRESENTATION & PEER RANKING */}
      {activeSubView === 'presentation' && <AdminPresentationPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'conduct' && <AdminConductPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'deliberation' && <AdminJuryWorkflow apiBase={apiBase} token={token || ''} initialTab={selectedTab === 'winners' ? 'winners' : 'floor'} />}
      {activeSubView === 'redemptions' && <AdminRedemptionsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'credentials' && <AdminCertificatesPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'referrals' && <AdminReferralsPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'attribution' && <AdminAttributionPanel apiBase={apiBase} token={token || ''} />}
      {activeSubView === 'submissions' && <AdminSubmissionReviewPanel apiBase={apiBase} token={token || ''} selectedTab={selectedTab} />}
    </div>
  );
}
