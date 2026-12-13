import ListPagination, { useListPagination } from '../../../ListPagination';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ActionDialog from '../../ActionDialog';
import StaffRoleGrants from '../StaffRoleGrants';
import { roleColors } from './admin-record-colors';
import type { SquadRegistration } from './admin-roster-types';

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

function normalizeAccountPhone(rawPhone: unknown): string {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 10 ? digits : '';
}

interface AdminAccountsProps {
  adminUsers: any[];
  adminRegistrations: SquadRegistration[];
  isSuperAdmin: boolean;
  apiBase: string;
  token?: string | null;
  onRoleChange: (userId: string, newRole: string) => Promise<void>;
  onRefresh?: () => void;
  onLoginAsAccount?: (account: any) => void;
}

export default function AdminAccounts({ isSuperAdmin, ...props }: AdminAccountsProps) {
  if (!isSuperAdmin) return props.token ? <StaffRoleGrants token={props.token} /> : null;
  return <AccountDirectory {...props} />;
}

function AccountDirectory({
  adminUsers, adminRegistrations, apiBase, token, onRoleChange, onRefresh, onLoginAsAccount,
}: Omit<AdminAccountsProps, 'isSuperAdmin'>) {
  const [searchUser, setSearchUser] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [openUserRoleMenu, setOpenUserRoleMenu] = useState<string | null>(null);
  const [userRoleMenuPosition, setUserRoleMenuPosition] = useState({ top: 0, left: 0 });
  const userActionsTrigger = useRef<HTMLButtonElement>(null);
  const [staffGrantTarget, setStaffGrantTarget] = useState<{ id: string; email: string } | null>(null);
  const [roleDialogUser, setRoleDialogUser] = useState<any | null>(null);
  const [roleDialogSelection, setRoleDialogSelection] = useState('');
  const [collapsedUserTeams, setCollapsedUserTeams] = useState<Set<string>>(() => new Set());
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'super_admin' | 'admin' | 'judge' | 'mentor' | 'volunteer' | 'onboarder' | 'helpdesk' | 'coordinator' | 'ambassador' | 'captain' | 'participant'>('mentor');
  const [staffCoordinatorWorkstream, setStaffCoordinatorWorkstream] = useState<'operations' | 'content' | 'both'>('operations');
  const [addingStaff, setAddingStaff] = useState(false);
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [dialogError, setDialogError] = useState('');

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

  const roleCounts: Record<string, number> = {};
  adminUsers.forEach((user) => {
    const role = (user.role || 'participant').toLowerCase();
    roleCounts[role] = (roleCounts[role] || 0) + 1;
  });

  const teamsByUserEmail = new Map<string, SquadRegistration>();
  const teamsByUserId = new Map<string, SquadRegistration | null>();
  const teamsByUserPhone = new Map<string, SquadRegistration | null>();
  const addTeamUserId = (userId: unknown, team: SquadRegistration) => {
    const normalized = String(userId || '').trim();
    if (!normalized) return;
    const existing = teamsByUserId.get(normalized);
    teamsByUserId.set(normalized, teamsByUserId.has(normalized) && existing?.id !== team.id ? null : team);
  };
  const addTeamPhone = (phone: unknown, team: SquadRegistration) => {
    const normalized = normalizeAccountPhone(phone);
    if (!normalized) return;
    const existing = teamsByUserPhone.get(normalized);
    teamsByUserPhone.set(normalized, teamsByUserPhone.has(normalized) && existing?.id !== team.id ? null : team);
  };
  adminRegistrations.forEach((team) => {
    (team.participants || []).forEach((participant: any) => {
      addTeamUserId(participant.userId, team);
      if (participant.email) teamsByUserEmail.set(participant.email.toLowerCase().trim(), team);
      addTeamPhone(participant.phone, team);
    });
    addTeamUserId(team.captain?.userId, team);
    if (team.captain?.email) teamsByUserEmail.set(team.captain.email.toLowerCase().trim(), team);
    addTeamPhone(team.captain?.phone, team);
  });

  const teamForUser = (user: any) => (user.id ? teamsByUserId.get(user.id) || undefined : undefined)
    || (user.email ? teamsByUserEmail.get(user.email.toLowerCase().trim()) : undefined)
    || (normalizeAccountPhone(user.phone) ? teamsByUserPhone.get(normalizeAccountPhone(user.phone)) || undefined : undefined);

  const q = searchUser.toLowerCase().trim();
  const searching = q.length > 0;
  const queryDigits = /^[+()\d.\s-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const normalizedQueryPhone = queryDigits ? normalizeAccountPhone(queryDigits) : '';
  // Search the complete directory before paginating the matching rows.
  const filteredUsers = adminUsers.filter((u) => {
    const team = teamForUser(u);
    const matchesSearch =
      !q ||
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      String(u.phone || '').toLowerCase().includes(q) ||
      Boolean(queryDigits && (
        String(u.phone || '').replace(/\D/g, '').includes(queryDigits)
        || (normalizedQueryPhone && normalizeAccountPhone(u.phone) === normalizedQueryPhone)
      )) ||
      (u.role || '').toLowerCase().includes(q) ||
      (u.organization || '').toLowerCase().includes(q) ||
      (team?.teamName || '').toLowerCase().includes(q) ||
      (team?.publicId || '').toLowerCase().includes(q);

    const matchesRole = roleFilter === 'all' || (u.role || '').toLowerCase() === roleFilter;

    return matchesSearch && matchesRole;
  });

  const userGroups = new Map<string, { key: string; title?: string; team: SquadRegistration | null; users: any[] }>();
  filteredUsers.forEach((u) => {
    const role = (u.role || 'participant').toLowerCase();
    const team = teamForUser(u) || null;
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
    const key = role === 'admin' || role === 'super_admin'
      ? staffGroup!.key
      : team
        ? `team:${team.id}`
        : standaloneParticipant
          ? `individual-top:${u.id}`
          : staffGroup?.key || `user:${u.id}`;
    const group = userGroups.get(key) || { key, title: staffGroup?.title || (team ? team.teamName : undefined), team, users: [] };
    group.users.push(u);
    userGroups.set(key, group);
  });
  const groupedUsers = [...userGroups.values()].sort((a, b) => {
    const order = (group: typeof a) => group.key.startsWith('individual-top:') ? 0 : group.key.startsWith('team:') ? 1 : group.key.startsWith('staff:') ? 2 : 3;
    return order(a) - order(b);
  });

  const pages = useListPagination(groupedUsers.flatMap(group => group.users), JSON.stringify([searchUser, roleFilter]));
  const visibleUserIds = new Set(pages.items.map(user => user.id));
  const pageGroups = groupedUsers.map(group => ({
    ...group, groupTotal: group.users.length, users: group.users.filter(user => visibleUserIds.has(user.id)),
    collapsed: !searching && collapsedUserTeams.has(group.key),
  })).filter(group => group.users.length);

  const handleAddStaff = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (addingStaff) return;
    if (!token) {
      setDialogError('Your session has expired.');
      return;
    }
    setDialogError('');
    setAddingStaff(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fullName: staffName, email: staffEmail, phone: staffPhone, password: staffPassword, role: staffRole, coordinatorWorkstream: staffRole === 'coordinator' ? staffCoordinatorWorkstream : undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to add staff account.');
      setStaffName(''); setStaffEmail(''); setStaffPhone(''); setStaffPassword(''); setStaffCoordinatorWorkstream('operations');
      setAddStaffOpen(false);
      onRefresh?.();
    } catch (error: any) {
      setDialogError(error.message || 'Unable to add staff account.');
    } finally {
      setAddingStaff(false);
    }
  };

  const saveRole = async (event: React.SubmitEvent) => {
    event.preventDefault();
    if (!roleDialogUser || savingRole || roleDialogSelection === roleDialogUser.role) return;
    setDialogError('');
    setSavingRole(true);
    try {
      await onRoleChange(roleDialogUser.id, roleDialogSelection);
      setRoleDialogUser(null);
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : 'Unable to change role.');
    } finally {
      setSavingRole(false);
    }
  };

  return (
    <>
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
          <button type="button" aria-haspopup="dialog" onClick={() => { setDialogError(''); setAddStaffOpen(true); }} className="btn-builder">Add account</button>
          <div style={{ display: 'flex', flex: '1 1 300px' }}>
            <input
              type="text"
              aria-label="Search all accounts"
              placeholder="Search by name, email, phone, team, role, or college..."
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
            {(['super_admin', 'admin', 'judge', 'reviewer', 'mentor', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'captain', 'participant'] as const).map((r) => (
              <option key={r} value={r}>{r.replace('_', ' ').toUpperCase()}</option>
            ))}
          </select>
        </div>
        <div className="admin-user-role-counts" aria-label="User counts by role">
          {(['judge', 'reviewer', 'mentor', 'captain', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'participant'] as const).map((role) => (
            <span key={role} style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '5px 8px', border: `1px solid ${(roleColors[role] || roleColors.participant).border}`, borderRadius: '7px', background: (roleColors[role] || roleColors.participant).bg, color: (roleColors[role] || roleColors.participant).text, fontSize: '10px', fontWeight: 700, lineHeight: 1, flex: '0 0 auto' }}>
              {role.replace('_', ' ').toUpperCase()}
              <strong style={{ display: 'inline-grid', placeItems: 'center', minWidth: '19px', height: '19px', padding: '0 4px', borderRadius: '5px', background: '#FFFFFFB8', color: (roleColors[role] || roleColors.participant).text, fontSize: '10px' }}>{roleCounts[role] || 0}</strong>
            </span>
          ))}
        </div>

        {searching && (
          <p role="status" className="dashboard-panel-copy">
            {filteredUsers.length} {filteredUsers.length === 1 ? 'match' : 'matches'} across all account pages{roleFilter === 'all' ? '' : ' for the selected role'}.
          </p>
        )}
        <ListPagination label="Accounts" pagination={{ ...pages, goTo: next => {
          setOpenUserRoleMenu(null);
          pages.goTo(next);
        } }} />
        {/* User Table Card */}
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '12px',
          overflow: 'hidden',
          boxShadow: '3px 3px 0 #0B0F19',
        }}>
          <div className="admin-user-table-scroll" style={{ overflowX: 'auto' }}>
            <table className="admin-user-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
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
                  pageGroups.flatMap(({ key, title, users, groupTotal, collapsed }) => [
                    ...(title ? [
                      <tr key={`group-heading:${key}`} style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
                        <td colSpan={5} style={{ padding: 0 }}>
                          <button
                            type="button"
                            aria-expanded={!collapsed}
                            disabled={searching}
                            onClick={() => setCollapsedUserTeams((current) => {
                              const next = new Set(current);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            })}
                            style={{ width: '100%', padding: '9px 14px', border: 0, background: 'transparent', color: '#0B0F19', fontSize: '11px', fontWeight: 800, textAlign: 'left', cursor: 'pointer' }}
                          >
                            <span aria-hidden="true" style={{ display: 'inline-block', width: 16, color: '#64748B' }}>{collapsed ? '▸' : '▾'}</span>
                            {title} <span style={{ color: '#64748B', fontWeight: 600 }}>· {groupTotal} account{groupTotal === 1 ? '' : 's'}</span>
                          </button>
                        </td>
                      </tr>,
                    ] : []),
                    ...((title && collapsed) ? [] : users.map((u) => {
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

    {openUserRoleMenu && typeof document !== 'undefined' && createPortal(
      <div className="admin-user-role-menu" role="menu" aria-label="User actions" style={{ position: 'fixed', top: userRoleMenuPosition.top, left: userRoleMenuPosition.left }}>
        <button type="button" role="menuitem" onClick={() => {
          const user = adminUsers.find((candidate) => candidate.id === openUserRoleMenu);
          if (user) {
            userActionsTrigger.current?.focus();
            setDialogError('');
            setRoleDialogUser(user);
            setRoleDialogSelection(user.role);
          }
          setOpenUserRoleMenu(null);
        }}><span>Change role</span><span aria-hidden="true">›</span></button>
        {onLoginAsAccount && adminUsers.some((user) => user.id === openUserRoleMenu && user.email && !['admin', 'super_admin'].includes(user.role)) && (
          <button type="button" role="menuitem" onClick={() => {
            const user = adminUsers.find((candidate) => candidate.id === openUserRoleMenu);
            if (user) {
              userActionsTrigger.current?.focus();
              onLoginAsAccount(user);
            }
            setOpenUserRoleMenu(null);
          }}><span>Login Account</span><span aria-hidden="true">›</span></button>
        )}
        {token && adminUsers.some((user) => user.id === openUserRoleMenu && user.email) && (
          <button type="button" role="menuitem" onClick={() => {
            const user = adminUsers.find((candidate) => candidate.id === openUserRoleMenu);
            if (user) {
              userActionsTrigger.current?.focus();
              setStaffGrantTarget({ id: user.id, email: user.email });
            }
            setOpenUserRoleMenu(null);
          }}><span>Manage additional roles</span><span aria-hidden="true">›</span></button>
        )}
      </div>,
      document.body,
    )}

    {token && staffGrantTarget && (
      <StaffRoleGrants token={token} target={staffGrantTarget} onClose={() => { setStaffGrantTarget(null); userActionsTrigger.current?.focus(); }} />
    )}

    {roleDialogUser && (
      <ActionDialog
        title="Change user role"
        description={<>Choose the access level for <strong>{roleDialogUser.fullName}</strong>.</>}
        maxWidth="440px"
        busy={savingRole}
        onClose={() => setRoleDialogUser(null)}
      >
        {dialogError && <p className="dashboard-alert" role="alert">{dialogError}</p>}
        <form className="dashboard-form" onSubmit={saveRole}>
          <label className="dashboard-field">Role
            <select className="dashboard-control" data-dialog-initial-focus value={roleDialogSelection} onChange={(event) => setRoleDialogSelection(event.target.value)}>
              {(['participant', 'captain', 'judge', 'reviewer', 'mentor', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador', 'admin', 'super_admin'] as const).map((role) => <option key={role} value={role}>{role.replace('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase())}</option>)}
            </select>
          </label>
          <p className="dashboard-panel-copy">Current role: <strong>{String(roleDialogUser.role || '').replace('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase())}</strong></p>
          <div className="dashboard-form-actions">
            <button type="button" className="btn-builder-white" disabled={savingRole} onClick={() => setRoleDialogUser(null)}>Cancel</button>
            <button type="submit" className="btn-builder-orange" disabled={savingRole || !roleDialogSelection || roleDialogSelection === roleDialogUser.role}>{savingRole ? 'Saving role…' : 'Save role'}</button>
          </div>
        </form>
      </ActionDialog>
    )}

    {addStaffOpen && (
      <ActionDialog
        title="Create an account"
        description="Add a participant or staff member and assign their portal role."
        maxWidth="520px"
        busy={addingStaff}
        onClose={() => setAddStaffOpen(false)}
      >
        {dialogError && <p className="dashboard-alert" role="alert">{dialogError}</p>}
          <form onSubmit={handleAddStaff} className="admin-add-account-form">
            <label className="admin-role-dialog-field">Full name<input data-dialog-initial-focus maxLength={100} minLength={2} required value={staffName} onChange={(event) => setStaffName(event.target.value)} placeholder="Enter full name" /></label>
            <label className="admin-role-dialog-field">Email address<input maxLength={150} required type="email" value={staffEmail} onChange={(event) => setStaffEmail(event.target.value)} placeholder="name@example.com" /></label>
            <label className="admin-role-dialog-field">Mobile number<input required type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} pattern="[6-9][0-9]{9}" value={staffPhone} onChange={(event) => setStaffPhone(event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="9876543210" /></label>
            <label className="admin-role-dialog-field">Temporary password<input maxLength={100} required minLength={8} type="password" value={staffPassword} onChange={(event) => setStaffPassword(event.target.value)} placeholder="At least 8 characters" /></label>
            <label className="admin-role-dialog-field">Portal role<select value={staffRole} onChange={(event) => setStaffRole(event.target.value as typeof staffRole)}>
              <option value="mentor">Mentor</option><option value="judge">Judge</option><option value="reviewer">Reviewer</option><option value="volunteer">Volunteer</option><option value="onboarder">Onboarder</option><option value="helpdesk">Helpdesk</option><option value="coordinator">Coordinator</option><option value="ambassador">Ambassador</option><option value="admin">Admin</option><option value="super_admin">Super Admin</option><option value="captain">Captain</option><option value="participant">Participant</option>
            </select></label>
            {staffRole === 'coordinator' && <label className="admin-role-dialog-field">Coordinator access<select value={staffCoordinatorWorkstream} onChange={(event) => setStaffCoordinatorWorkstream(event.target.value as typeof staffCoordinatorWorkstream)}><option value="operations">Operations</option><option value="content">Content</option><option value="both">Operations + content</option></select></label>}
            <div className="admin-role-dialog-actions"><button type="button" className="btn-builder-white" disabled={addingStaff} onClick={() => setAddStaffOpen(false)}>Cancel</button><button type="submit" className="btn-builder" disabled={addingStaff}>{addingStaff ? 'Creating account…' : 'Create account'}</button></div>
          </form>
      </ActionDialog>
    )}
    </>
  );
}
