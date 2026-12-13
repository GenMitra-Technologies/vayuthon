import { REGISTRATION_PLANS } from '../../../../../../shared/registration-plans';
import ListPagination, { useListPagination } from '../../../ListPagination';
import React, { useEffect, useState } from 'react';
import { mediumColors } from './admin-record-colors';
import type { SquadRegistration } from './admin-roster-types';

type TableEdit = { teamId: string; value: string; conflict?: string; error?: string };

const registrationPlans = Object.values(REGISTRATION_PLANS);

function recordedPlan(squad: SquadRegistration): string | undefined {
  return squad.plan || squad.payment?.plan
    || registrationPlans.find((plan) => plan.price === squad.originalPrice)?.id;
}

function isConfirmed(squad: SquadRegistration) {
  return ['confirmed', 'checked_in'].includes(squad.status)
    || ['success', 'paid', 'captured'].includes(squad.payment?.status || '');
}

function useArrivalDay(eventStartDay?: string | null) {
  const [now, setNow] = useState(Date.now);
  const midnight = eventStartDay && /^\d{4}-\d{2}-\d{2}$/.test(eventStartDay)
    ? Date.parse(`${eventStartDay}T00:00:00+05:30`)
    : NaN;

  useEffect(() => {
    if (!Number.isFinite(midnight)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      const current = Date.now();
      setNow(current);
      if (current < midnight) timer = setTimeout(update, Math.min(midnight - current, 86_400_000));
    };
    update();
    return () => clearTimeout(timer);
  }, [midnight]);

  return now >= midnight;
}

function squadBadge(squad: SquadRegistration, showArrival: boolean) {
  if (['cancelled', 'canceled', 'withdrawn', 'refunded'].includes(squad.status)) {
    return { label: squad.status, positive: false };
  }
  if (!isConfirmed(squad)) return { label: squad.status || 'Pending', positive: false };
  if (!showArrival) return { label: 'Confirmed', positive: true };
  const count = squad.checkedInCount;
  if (squad.status === 'checked_in' || (count && count >= squad.participantCount && squad.participantCount > 0)) {
    return { label: 'Checked in', positive: true };
  }
  if (count) return { label: 'Partially checked in', positive: false };
  return count === 0
    ? { label: 'Pending arrival', positive: false }
    : { label: 'Confirmed', positive: true };
}

function RegistrationPlanCounts({ squads }: { squads: SquadRegistration[] }) {
  const counts = new Map(registrationPlans.map((plan) => [plan.id as string, {
    name: plan.name, total: 0, confirmed: 0,
  }]));
  const other = { name: 'Other / not recorded', total: 0, confirmed: 0 };
  for (const squad of squads) {
    const plan = recordedPlan(squad);
    const count = (plan ? counts.get(plan) : undefined) ?? other;
    count.total++;
    if (isConfirmed(squad)) count.confirmed++;
  }
  const groups = [...counts.values(), ...(other.total ? [other] : [])];

  return (
    <section className="admin-squad-plan-counts" aria-labelledby="admin-squad-plan-counts-title">
      <h3 id="admin-squad-plan-counts-title">Registrations by plan</h3>
      <p>Counts cover the full list, before search or filters.</p>
      <dl>
        {groups.map(({ name, total, confirmed }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd><strong>{total}</strong> {total === 1 ? 'squad' : 'squads'} <span>· {confirmed} confirmed</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface AdminSquadRosterProps {
  adminRegistrations: SquadRegistration[];
  readOnly?: boolean;
  eventStartDay?: string | null;
  activeSubView: 'squads' | 'seating';
  linkedSquadId: string | null;
  apiBase: string;
  token?: string | null;
  onRefresh?: () => void;
  onTableSaved: (teamId: string, tableNumber: string | null) => void;
  statusFilter: string;
  setStatusFilter: (value: string) => void;
}

export default function AdminSquadRoster({
  adminRegistrations, readOnly = false, eventStartDay, activeSubView, linkedSquadId, apiBase, token,
  onRefresh, onTableSaved, statusFilter, setStatusFilter,
}: AdminSquadRosterProps) {
  const isSeating = activeSubView === 'seating';
  const showArrival = useArrivalDay(isSeating || readOnly ? null : eventStartDay);
  const [searchSquad, setSearchSquad] = useState('');
  const [mediumFilter, setMediumFilter] = useState<string>('all');
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [tableEdit, setTableEdit] = useState<TableEdit | null>(null);
  const [savingTable, setSavingTable] = useState(false);
  const [tableNotice, setTableNotice] = useState('');
  const [assignmentEmail, setAssignmentEmail] = useState('');
  const [assignmentType, setAssignmentType] = useState<'mentor' | 'jury'>('mentor');
  const [assigningTeamId, setAssigningTeamId] = useState<string | null>(null);
  const [removingAssignmentId, setRemovingAssignmentId] = useState<string | null>(null);
  const [copiedTeamId, setCopiedTeamId] = useState<string | null>(null);

  const saveTable = async (edit: TableEdit, teamName: string) => {
    if (readOnly) return;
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
    const phones = [t.captain?.phone, ...(t.participants || []).map((participant) => participant.phone)];
    const searchableDetails = [
      t.publicId,
      t.teamName,
      t.problemStatement,
      t.captain?.name,
      t.captain?.email,
      ...phones,
      ...(t.participants || []).flatMap((participant) => [
        participant.name,
        participant.email,
        participant.college,
        participant.degree,
      ]),
    ];
    const queryDigits = /^[+()\d.\s-]+$/.test(q) ? q.replace(/\D/g, '') : '';
    const matchesSearch = !q || searchableDetails.some((field) => field?.toLowerCase().includes(q))
      || Boolean(queryDigits && phones.some((phone) => phone?.replace(/\D/g, '').includes(queryDigits)));

    const matchesMedium = mediumFilter === 'all' || (t.medium || '').toLowerCase() === mediumFilter;
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'confirmed' ? isConfirmed(t) : !isConfirmed(t));

    return matchesSearch && matchesMedium && matchesStatus && (!isSeating || !unassignedOnly || !t.tableNumber?.trim());
  });

  const pages = useListPagination(filteredSquads, JSON.stringify([activeSubView, searchSquad, mediumFilter, statusFilter, unassignedOnly, readOnly]));
  const displayedSquads = linkedSquadId
    ? adminRegistrations.filter((team) => team.id === linkedSquadId)
    : pages.items;

  const closeSquad = () => {
    setTableEdit(null);
    if (linkedSquadId) window.location.hash = `admin/${activeSubView}`;
  };

  const handleStaffAssignment = async (event: React.SubmitEvent, teamId: string) => {
    event.preventDefault();
    if (readOnly || !token) return;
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
    if (readOnly || !token) return;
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {!isSeating && !linkedSquadId && <RegistrationPlanCounts squads={adminRegistrations} />}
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
            aria-label="Search squads"
            placeholder="Search Team ID, squad, name, email, phone, college..."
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

        <div className="admin-squad-filter-group" role="group" aria-label="Track">
          <span className="admin-squad-filter-label">Track</span>
          {(['all', 'software', 'hardware', 'hybrid'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mediumFilter === m}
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

        </div>
        <div className="admin-squad-filter-group" role="group" aria-label="Status">
          <span className="admin-squad-filter-label">Status</span>
          {(['all', 'confirmed', 'pending'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={statusFilter === s}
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

      {!linkedSquadId && <ListPagination label={isSeating ? "Seating" : "Squads"} pagination={pages} disabled={savingTable} />}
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
                  <th style={{ padding: '10px 14px' }}>PLAN</th>
                  <th style={{ padding: '10px 14px' }}>ROSTER</th>
                  <th style={{ padding: '10px 14px' }}>STATUS</th>
                  <th style={{ padding: '10px 14px' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {displayedSquads.map((team) => {
                  const med = (team.medium || 'software').toLowerCase();
                  const medStyle = mediumColors[med] || mediumColors.software;
                  const plan = recordedPlan(team);
                  const badge = squadBadge(team, showArrival);
                  const includesMeals = plan === 'team_pass_meals';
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
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            border: `1px solid ${includesMeals ? '#A7F3D0' : '#CBD5E1'}`,
                            borderRadius: '5px',
                            padding: '3px 7px',
                            background: includesMeals ? '#ECFDF5' : '#F8FAFC',
                            color: includesMeals ? '#047857' : '#475569',
                            fontSize: '10.5px',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                          }}>
                            {registrationPlans.find((entry) => entry.id === plan)?.name ?? plan ?? 'Not recorded'}
                          </span>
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
                            background: badge.positive ? '#ECFDF5' : '#FEF3C7',
                            color: badge.positive ? '#059669' : '#D97706',
                            border: badge.positive ? '1px solid #A7F3D0' : '1px solid #FDE68A',
                          }}>
                            {badge.label}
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
                            <div className="admin-squad-id-card">
                              <div>
                                <div className="admin-squad-detail-label">Team ID</div>
                                <code>{team.publicId || 'Public ID unavailable'}</code>
                              </div>
                              <button type="button" className="btn-builder-white" onClick={async () => {
                                try {
                                  if (!team.publicId) throw new Error('Public ID unavailable');
                                  await navigator.clipboard.writeText(team.publicId);
                                  setCopiedTeamId(team.id);
                                  window.setTimeout(() => setCopiedTeamId(current => current === team.id ? null : current), 1600);
                                } catch {
                                  setTableNotice('Could not copy the public Team ID. Select and copy it manually.');
                                }
                              }}>{copiedTeamId === team.id ? 'Copied' : 'Copy ID'}</button>
                            </div>
                            <div className="admin-squad-expanded-problem admin-squad-table-allocation">
                              <div className="admin-squad-table-allocation-summary">
                                <div>
                                  <div className="admin-squad-detail-label">Table allocation</div>
                                  <p>{team.tableNumber?.trim() || 'Unassigned'}</p>
                                </div>
                                {!isSeating && !readOnly && (
                                  <a className="btn-builder-white" href={`#admin/seating?squad=${encodeURIComponent(team.id)}`}>Manage seating</a>
                                )}
                                {isSeating && !readOnly && tableEdit?.teamId !== team.id && (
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
                              {isSeating && !readOnly && tableEdit && tableEdit.teamId === team.id && (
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
                              {!readOnly && team.plan === 'team_pass' && (
                                <a className="btn-builder-white" href={`#admin/upgrades?squad=${encodeURIComponent(team.id)}`}>Review plan upgrade</a>
                              )}
                            </div>
                            <div className="admin-squad-expanded-problem">
                              <div>PROBLEM STATEMENT</div>
                              <p>{team.problemStatement || 'No problem statement provided.'}</p>
                            </div>
                            <div style={{ fontSize: '11px', fontWeight: 800, marginBottom: '6px', color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                              ROSTER MEMBERS ({participants.length}):
                              {' '}
                              {!readOnly && <a href={`/desk/consent?squad=${encodeURIComponent(team.id)}`}>Open squad in Desk Consent</a>}
                            </div>
                            <div className="admin-squad-roster-grid">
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
                                  <div className="admin-squad-member-heading">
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
                            <div className="admin-squad-assignments-grid">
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
                                {!readOnly && <a href={`#admin/deliberation?tab=assignments&squad=${encodeURIComponent(team.id)}`}>View judge assignments</a>}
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
                            {!readOnly && <form onSubmit={(event) => handleStaffAssignment(event, team.id)} style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #E2E8F0', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                              <strong style={{ fontSize: '11px' }}>Assign staff</strong>
                              <input maxLength={150} required type="email" value={assignmentEmail} onChange={(e) => setAssignmentEmail(e.target.value)} placeholder="Mentor or judge email" style={{ flex: '1 1 190px', padding: '7px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '11px' }} />
                              <select value={assignmentType} onChange={(e) => setAssignmentType(e.target.value as 'mentor' | 'jury')} style={{ padding: '7px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '11px' }}>
                                <option value="mentor">Mentor</option><option value="jury">Jury</option>
                              </select>
                              <button type="submit" disabled={assigningTeamId === team.id} className="btn-builder" style={{ padding: '7px 10px', cursor: 'pointer', fontSize: '11px' }}>{assigningTeamId === team.id ? 'Assigning…' : 'Assign'}</button>
                            </form>}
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
  );
}
