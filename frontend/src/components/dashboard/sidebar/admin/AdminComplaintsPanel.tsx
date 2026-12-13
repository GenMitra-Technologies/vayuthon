import ListPagination, { useListPagination } from '../../../ListPagination';
import DashboardLoader from '../../DashboardLoader';
import ActionDialog from '../../ActionDialog';
import React, { useState, useEffect } from 'react';
import type { SquadComplaint, CoordinatorActionRecord } from '../../types';

interface AdminComplaintsPanelProps {
  apiBase: string;
  token: string;
  view: 'complaints' | 'actions';
}

// Admin and squad complaint endpoints name the joined coordinator differently.
type AdminComplaint = SquadComplaint & { coordinator?: SquadComplaint['assigned_coordinator'] };

const CATEGORY_MAP: Record<string, { label: string; icon: string }> = {
  facility_power: { label: 'Facility & Power Desk', icon: '⚡' },
  wifi_connectivity: { label: 'Wi-Fi & Connectivity', icon: '📶' },
  mentorship: { label: 'Mentorship & Tech Help', icon: '💡' },
  food_refreshments: { label: 'Food & Catering', icon: '🍱' },
  coordinator_conduct: { label: 'Coordinator / Staff Conduct', icon: '🛡️' },
  judging_schedule: { label: 'Judging & Evaluation', icon: '⏱️' },
  safety_conduct: { label: 'Safety & Code of Conduct', icon: '🚨' },
  other: { label: 'General Concern', icon: '💬' },
};

export default function AdminComplaintsPanel({ apiBase, token, view }: AdminComplaintsPanelProps) {
  const [complaints, setComplaints] = useState<AdminComplaint[]>([]);
  const [coordinators, setCoordinators] = useState<any[]>([]);
  const [actions, setActions] = useState<CoordinatorActionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [success, setSuccess] = useState('');

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');

  // Modals / Action States
  const [assignModal, setAssignModal] = useState<SquadComplaint | null>(null);
  const [selectedCoordId, setSelectedCoordId] = useState('');
  const [coordInstructions, setCoordInstructions] = useState('');

  const [resolveModal, setResolveModal] = useState<SquadComplaint | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [actionTakenType, setActionTakenType] = useState('issue_resolved');
  const [internalAdminNotes, setInternalAdminNotes] = useState('');

  const [actionModal, setActionModal] = useState<{ complaint?: SquadComplaint; coordId?: string } | null>(null);
  const [targetCoordId, setTargetCoordId] = useState('');
  const [actionType, setActionType] = useState<'warning' | 'reassign_zone' | 'revoke_operations' | 'role_downgrade' | 'deactivate'>('warning');
  const [actionReason, setActionReason] = useState('');
  const [newZone, setNewZone] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    try {
      setError('');
      setLoading(true);
      const [compRes, coordRes, actRes] = await Promise.all([
        fetch(`${apiBase}/api/admin/complaints`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBase}/api/admin/coordinator-operations`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiBase}/api/admin/coordinator-actions`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      const compData = await compRes.json();
      const coordData = await coordRes.json();
      const actData = await actRes.json();

      if (!compRes.ok || !compData.success || !Array.isArray(compData.complaints)) {
        throw new Error('Unable to load squad complaints. Try again.');
      }
      if (!coordRes.ok || !coordData.success || !Array.isArray(coordData.coordinators)) {
        throw new Error('Unable to load the coordinator roster. Try again.');
      }
      if (!actRes.ok || !actData.success || !Array.isArray(actData.actions)) {
        throw new Error('Unable to load coordinator action history. Try again.');
      }
      setComplaints(compData.complaints);
      setCoordinators(coordData.coordinators);
      setActions(actData.actions);
    } catch (err: any) {
      setError(err.message || 'Unable to load complaints triage.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) loadData();
  }, [apiBase, token]);

  // Handle Assigning Coordinator
  const handleAssign = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!assignModal || saving) return;
    setSaving(true);
    setActionError('');
    try {
      const res = await fetch(`${apiBase}/api/admin/complaints/${assignModal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: 'assigned',
          assignedCoordinatorId: selectedCoordId || null,
          coordinatorInstructions: coordInstructions.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error);

      setSuccess(`Complaint assigned to coordinator.`);
      setAssignModal(null);
      setSelectedCoordId('');
      setCoordInstructions('');
      await loadData();
    } catch (err: any) {
      setActionError(err.message || 'Unable to assign coordinator.');
    } finally {
      setSaving(false);
    }
  };

  // Handle Resolving Complaint
  const handleResolve = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!resolveModal || saving) return;
    setSaving(true);
    setActionError('');
    try {
      const res = await fetch(`${apiBase}/api/admin/complaints/${resolveModal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: 'resolved',
          actionTakenType,
          resolutionNote: resolutionNote.trim(),
          internalAdminNotes: internalAdminNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error);

      setSuccess(`Complaint resolved and note sent to squad.`);
      setResolveModal(null);
      setResolutionNote('');
      setInternalAdminNotes('');
      await loadData();
    } catch (err: any) {
      setActionError(err.message || 'Unable to resolve complaint.');
    } finally {
      setSaving(false);
    }
  };

  // Handle Disciplinary Action Against Coordinator
  const handleCoordinatorAction = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!actionModal || saving) return;
    if (!targetCoordId) {
      setActionError('Select a target coordinator.');
      return;
    }
    if (actionReason.trim().length < 5) {
      setActionError('Please provide a reason with at least 5 characters.');
      return;
    }
    setSaving(true);
    setActionError('');
    try {
      const res = await fetch(`${apiBase}/api/admin/coordinators/${targetCoordId}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          actionType,
          reason: actionReason.trim(),
          complaintId: actionModal?.complaint?.id || undefined,
          newZone: actionType === 'reassign_zone' ? newZone.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error);

      // If tied to a complaint, update the complaint's action taken type
      if (actionModal?.complaint) {
        let actionTaken = 'coordinator_warned';
        if (actionType === 'revoke_operations' || actionType === 'deactivate') {
          actionTaken = 'coordinator_privileges_revoked';
        } else if (actionType === 'reassign_zone') {
          actionTaken = 'coordinator_reassigned';
        }

        await fetch(`${apiBase}/api/admin/complaints/${actionModal.complaint.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            actionTakenType: actionTaken,
            internalAdminNotes: `Action taken against coordinator: ${actionType} - ${actionReason}`,
          }),
        });
      }

      setSuccess(`Disciplinary action logged against coordinator.`);
      setActionModal(null);
      setActionReason('');
      setNewZone('');
      await loadData();
    } catch (err: any) {
      setActionError(err.message || 'Unable to log coordinator action.');
    } finally {
      setSaving(false);
    }
  };

  // Filtered Complaints
  const filteredComplaints = complaints.filter((c) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
    if (severityFilter !== 'all' && c.severity !== severityFilter) return false;
    return true;
  });

  const pages = useListPagination(filteredComplaints, JSON.stringify([statusFilter, categoryFilter, severityFilter]));
  const queueUnavailable = loading || Boolean(error);
  const openCount = complaints.filter((c) => c.status === 'open').length;
  const highPriorityCount = complaints.filter((c) =>
    (c.severity === 'critical' || c.severity === 'high') && c.status !== 'resolved',
  ).length;
  const conductCount = complaints.filter((c) => c.category === 'coordinator_conduct').length;

  return (
    <div className="dashboard-workspace">
      
      {/* Top Header & Metrics */}
      <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
        <h1 className="dashboard-panel-title">Squad Complaints & Coordinator Actions</h1>
        <p className="dashboard-panel-copy">Triage squad concerns, assign coordinators, and review disciplinary actions.</p>

        {/* Quick Metrics */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginTop: '20px' }}>
          <div style={{ padding: '14px 18px', background: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Open Concerns</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: openCount > 0 ? '#C2410C' : '#0F172A', marginTop: '4px' }}>
              {queueUnavailable ? '—' : openCount}
            </div>
          </div>
          <div style={{ padding: '14px 18px', background: highPriorityCount > 0 ? '#FEE2E2' : '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: highPriorityCount > 0 ? '#DC2626' : '#64748B', textTransform: 'uppercase' }}>Critical / High Priority</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: highPriorityCount > 0 ? '#DC2626' : '#0F172A', marginTop: '4px' }}>
              {queueUnavailable ? '—' : highPriorityCount}
            </div>
          </div>
          <div style={{ padding: '14px 18px', background: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Coordinator Conduct Reports</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4F46E5', marginTop: '4px' }}>
              {queueUnavailable ? '—' : conductCount}
            </div>
          </div>
          <div style={{ padding: '14px 18px', background: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Disciplinary Actions Taken</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px' }}>
              {queueUnavailable ? '—' : actions.length}
            </div>
          </div>
        </div>
      </section>

      {error && <p className="dashboard-alert" role="alert">{error}</p>}
      {success && <p role="status">{success}</p>}

      {/* COMPLAINTS TAB */}
      {view === 'complaints' && (
        <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
          
          {/* Filter Bar */}
          <div className="dashboard-queue-filters">
            <label className="dashboard-field">
              <span>Status</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="dashboard-control"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="escalated">Escalated</option>
              </select>
            </label>

            <label className="dashboard-field">
              <span>Category</span>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="dashboard-control"
              >
                <option value="all">All Categories</option>
                {Object.entries(CATEGORY_MAP).map(([key, info]) => (
                  <option key={key} value={key}>{info.icon} {info.label}</option>
                ))}
              </select>
            </label>

            <label className="dashboard-field">
              <span>Severity</span>
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="dashboard-control"
              >
                <option value="all">All Severities</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </label>

            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="btn-builder-white"
            >
              {error ? 'Try again' : 'Refresh complaints'}
            </button>
          </div>

          {!queueUnavailable && <ListPagination label="Squad complaints" pagination={pages} disabled={saving} />}
          {/* Complaints Table/Cards */}
          {loading ? (
            <DashboardLoader>Loading complaints queue…</DashboardLoader>
          ) : error ? null : filteredComplaints.length === 0 ? (
            <p className="dashboard-empty">No complaints match the selected filters.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {pages.items.map((item) => {
                const cat = CATEGORY_MAP[item.category] || { label: item.category, icon: '📌' };
                const isCritical = item.severity === 'critical';

                return (
                  <article
                    key={item.id}
                    style={{
                      border: isCritical ? '2px solid #DC2626' : '1.5px solid #0B0F19',
                      borderRadius: '10px',
                      padding: '18px 20px',
                      background: isCritical ? '#FFFDFD' : '#FFFFFF',
                      boxShadow: '3px 3px 0 #0B0F19',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    {/* Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '18px' }}>{cat.icon}</span>
                        <strong style={{ fontSize: '14px', color: '#0B0F19' }}>
                          {item.team?.team_name || 'Squad ' + item.id.slice(0, 4)}
                        </strong>
                        {item.zone_or_table && (
                          <span style={{ fontSize: '12px', background: '#F1F5F9', padding: '2px 8px', borderRadius: '4px', color: '#334155', fontWeight: 600 }}>
                            📍 {item.zone_or_table}
                          </span>
                        )}
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            textTransform: 'uppercase',
                            background: item.severity === 'critical' ? '#FEE2E2' : item.severity === 'high' ? '#FFEDD5' : '#F1F5F9',
                            color: item.severity === 'critical' ? '#DC2626' : item.severity === 'high' ? '#C2410C' : '#475569',
                          }}
                        >
                          {item.severity}
                        </span>
                      </div>

                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '3px 10px',
                          borderRadius: '9999px',
                          background: item.status === 'resolved' ? '#DCFCE7' : item.status === 'assigned' ? '#EEF2FF' : '#FEF3C7',
                          color: item.status === 'resolved' ? '#15803D' : item.status === 'assigned' ? '#4F46E5' : '#B45309',
                        }}
                      >
                        {item.status.replaceAll('_', ' ').toUpperCase()}
                      </span>
                    </div>

                    {/* Title & Description */}
                    <div>
                      <h3 style={{ fontSize: '16px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>
                        {item.title}
                      </h3>
                      <p style={{ fontSize: '13px', color: '#334155', lineHeight: 1.5, margin: 0 }}>
                        {item.description}
                      </p>
                    </div>

                    {/* Complainant details */}
                    <div style={{ fontSize: '11.5px', color: '#64748B', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                      <span>👤 Reported by: <strong>{item.complainant?.full_name || 'Builder'}</strong> ({item.complainant?.email})</span>
                      <span>🕒 {new Date(item.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</span>
                      {item.coordinator && (
                        <span style={{ color: '#4F46E5', fontWeight: 700 }}>
                          🎯 Assigned: {item.coordinator.full_name}
                        </span>
                      )}
                    </div>

                    {/* Resolution Note if resolved */}
                    {item.status === 'resolved' && (
                      <div style={{ background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '6px', padding: '10px 14px', fontSize: '12.5px', color: '#166534' }}>
                        <strong>Resolution Note (Visible to Squad):</strong> {item.resolution_note}
                        {item.action_taken_type && item.action_taken_type !== 'none' && (
                          <div style={{ fontSize: '11px', color: '#15803D', marginTop: '4px' }}>
                            Action Type: <code>{item.action_taken_type}</code>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Admin Action Buttons */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #F1F5F9' }}>
                      <button
                        type="button"
                        className="btn-builder-white"
                        style={{ fontSize: '12px', padding: '6px 14px' }}
                        onClick={() => {
                          setActionError('');
                          setAssignModal(item);
                          setSelectedCoordId(item.assigned_coordinator_id || '');
                          setCoordInstructions(item.coordinator_instructions || '');
                        }}
                      >
                        🎯 Assign to Coordinator
                      </button>

                      <button
                        type="button"
                        className="btn-builder-white"
                        style={{ fontSize: '12px', padding: '6px 14px', color: '#059669', borderColor: '#A7F3D0' }}
                        onClick={() => {
                          setActionError('');
                          setResolveModal(item);
                          setResolutionNote(item.resolution_note || '');
                          setActionTakenType(item.action_taken_type || 'issue_resolved');
                          setInternalAdminNotes(item.internal_admin_notes || '');
                        }}
                      >
                        ✓ Resolve & Reply
                      </button>

                      {/* Disciplinary / Conduct Action */}
                      <button
                        type="button"
                        className="btn-builder-white"
                        style={{ fontSize: '12px', padding: '6px 14px', color: '#DC2626', borderColor: '#FCA5A5' }}
                        onClick={() => {
                          setActionError('');
                          setActionType('warning');
                          setNewZone('');
                          setActionModal({ complaint: item, coordId: item.assigned_coordinator_id || '' });
                          setTargetCoordId(item.assigned_coordinator_id || (coordinators[0]?.id || ''));
                          setActionReason(`In relation to squad complaint: ${item.title}`);
                        }}
                      >
                        ⚠️ Action Against Coordinator
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* COORDINATOR ACTION LOG TAB */}
      {view === 'actions' && (
        <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h2 style={{ fontFamily: 'var(--font-display, sans-serif)', fontSize: '19px', fontWeight: 800, margin: 0, color: '#0B0F19' }}>
              Coordinator Disciplinary Actions & Warnings Log
            </h2>
            <button
              type="button"
              className="btn-builder-orange"
              style={{ fontSize: '12.5px', padding: '7px 16px' }}
              onClick={() => {
                setActionError('');
                setActionType('warning');
                setNewZone('');
                setActionModal({});
                setTargetCoordId(coordinators[0]?.id || '');
                setActionReason('');
              }}
              disabled={queueUnavailable}
            >
              + Log New Action Against Coordinator
            </button>
            <button type="button" onClick={loadData} disabled={loading} className="btn-builder-white">
              {error ? 'Try again' : 'Refresh action log'}
            </button>
          </div>

          {loading ? (
            <DashboardLoader>Loading coordinator action history…</DashboardLoader>
          ) : error ? null : actions.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', background: '#F8FAFC', borderRadius: '8px', border: '1px dashed #CBD5E1' }}>
              <div style={{ fontSize: '24px', marginBottom: '8px' }}>🛡️</div>
              <div style={{ fontWeight: 700, color: '#334155' }}>No disciplinary actions logged yet.</div>
              <div style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>All coordinator warnings, zone reassignments, and capability revocations are logged here.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {actions.map((act) => (
                <article
                  key={act.id}
                  style={{
                    border: '1.5px solid #0B0F19',
                    borderRadius: '8px',
                    padding: '16px 18px',
                    background: '#FFFFFF',
                    boxShadow: '2px 2px 0 #0B0F19',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          background: act.action_type === 'warning' ? '#FEF3C7' : '#FEE2E2',
                          color: act.action_type === 'warning' ? '#B45309' : '#DC2626',
                          marginRight: '8px',
                        }}
                      >
                        {act.action_type.replace('_', ' ')}
                      </span>
                      <strong style={{ fontSize: '14px', color: '#0B0F19' }}>
                        Coordinator: {act.coordinator?.full_name || 'Coordinator'} ({act.coordinator?.email})
                      </strong>
                    </div>
                    <span style={{ fontSize: '11px', color: '#64748B' }}>
                      {new Date(act.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>

                  <p style={{ fontSize: '13px', color: '#334155', margin: '10px 0 6px', lineHeight: 1.45 }}>
                    <strong>Reason:</strong> {act.reason}
                  </p>

                  {act.new_zone && (
                    <div style={{ fontSize: '12px', color: '#4F46E5', fontWeight: 600 }}>
                      📍 Reassigned to Zone: {act.new_zone}
                    </div>
                  )}

                  <div style={{ fontSize: '11px', color: '#94A3B8', marginTop: '6px' }}>
                    Action executed by Administrator: {act.admin?.full_name || 'Admin'}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ASSIGN MODAL */}
      {assignModal && (
        <ActionDialog
          title="Assign coordinator"
          description={<>Issue: <strong>{assignModal.title}</strong> ({assignModal.team?.team_name})</>}
          maxWidth="520px"
          busy={saving}
          onClose={() => setAssignModal(null)}
        >
          {actionError && <p className="dashboard-alert" role="alert">{actionError}</p>}
          <form onSubmit={handleAssign} className="dashboard-form">
            <div>
              <label htmlFor="complaint-selectedCoordId" className="dashboard-field">
                Select Operations Coordinator <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <select
                id="complaint-selectedCoordId"
                data-dialog-initial-focus
                value={selectedCoordId}
                onChange={(e) => setSelectedCoordId(e.target.value)}
                required
                className="dashboard-control"
              >
                <option value="">-- Choose Coordinator --</option>
                {coordinators.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="complaint-coordInstructions" className="dashboard-field">
                Instructions for Coordinator
              </label>
              <textarea
                id="complaint-coordInstructions"
                value={coordInstructions}
                onChange={(e) => setCoordInstructions(e.target.value)}
                placeholder="e.g. Go to Table 24 immediately, inspect socket, and fetch replacement surge box from logistics room."
                rows={3}
                className="dashboard-control"
              />
            </div>

            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={saving} onClick={() => setAssignModal(null)}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-builder-orange">
                {saving ? 'Assigning…' : 'Confirm Assignment'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}

      {/* RESOLVE MODAL */}
      {resolveModal && (
        <ActionDialog
          title="Resolve squad concern"
          description={<>Squad: <strong>{resolveModal.team?.team_name}</strong> · Issue: <em>{resolveModal.title}</em></>}
          maxWidth="540px"
          busy={saving}
          onClose={() => setResolveModal(null)}
        >
          {actionError && <p className="dashboard-alert" role="alert">{actionError}</p>}
          <form onSubmit={handleResolve} className="dashboard-form">
            <div>
              <label htmlFor="complaint-actionTakenType" className="dashboard-field">
                Action Taken Type
              </label>
              <select
                id="complaint-actionTakenType"
                data-dialog-initial-focus
                value={actionTakenType}
                onChange={(e) => setActionTakenType(e.target.value)}
                className="dashboard-control"
              >
                <option value="issue_resolved">Issue Resolved (Equipment / Facility fixed)</option>
                <option value="coordinator_warned">Coordinator Warned</option>
                <option value="coordinator_reassigned">Coordinator Reassigned</option>
                <option value="coordinator_privileges_revoked">Coordinator Privileges Revoked</option>
                <option value="false_alarm">False Alarm / Clarification Given</option>
              </select>
            </div>

            <div>
              <label htmlFor="complaint-resolutionNote" className="dashboard-field">
                Resolution Note (Visible to Squad) <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <textarea
                id="complaint-resolutionNote"
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Explain how the issue was resolved. This note is displayed directly in the squad's dashboard."
                rows={3}
                required
                className="dashboard-control"
              />
            </div>

            <div>
              <label htmlFor="complaint-internalAdminNotes" className="dashboard-field">
                Internal Admin Notes (Private)
              </label>
              <textarea
                id="complaint-internalAdminNotes"
                value={internalAdminNotes}
                onChange={(e) => setInternalAdminNotes(e.target.value)}
                placeholder="Confidential remarks for administrative and conduct logs."
                rows={2}
                className="dashboard-control"
              />
            </div>

            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={saving} onClick={() => setResolveModal(null)}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-builder-orange">
                {saving ? 'Resolving…' : 'Mark as Resolved'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}

      {/* DISCIPLINARY ACTION MODAL */}
      {actionModal && (
        <ActionDialog
          title="Take action against coordinator"
          description="Log a formal warning, reassign a shift, or revoke platform privileges."
          maxWidth="540px"
          busy={saving}
          onClose={() => setActionModal(null)}
        >
          {actionError && <p className="dashboard-alert" role="alert">{actionError}</p>}
          <form onSubmit={handleCoordinatorAction} className="dashboard-form">
            <div>
              <label htmlFor="complaint-targetCoordId" className="dashboard-field">
                Target Coordinator <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <select
                id="complaint-targetCoordId"
                data-dialog-initial-focus
                value={targetCoordId}
                onChange={(e) => setTargetCoordId(e.target.value)}
                required
                className="dashboard-control"
              >
                <option value="">-- Select Coordinator --</option>
                {coordinators.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="complaint-actionType" className="dashboard-field">
                Action Type <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <select
                id="complaint-actionType"
                value={actionType}
                onChange={(e) => setActionType(e.target.value as any)}
                className="dashboard-control"
              >
                <option value="warning">Formal Written Warning (Logged in audit history)</option>
                <option value="reassign_zone">Reassign Zone / Shift (Move away from affected area)</option>
                <option value="revoke_operations">Revoke Operations Capability (Immediate task lockout)</option>
                <option value="role_downgrade">Downgrade Role to Volunteer</option>
                <option value="deactivate">Deactivate Account</option>
              </select>
            </div>

            {actionType === 'reassign_zone' && (
              <div>
                <label htmlFor="complaint-newZone" className="dashboard-field">
                  New Reassigned Zone / Station <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <input
                  type="text"
                  id="complaint-newZone"
                  value={newZone}
                  onChange={(e) => setNewZone(e.target.value)}
                  placeholder="e.g. Zone D (Logistics Storage)"
                  required
                  className="dashboard-control"
                />
              </div>
            )}

            <div>
              <label htmlFor="complaint-actionReason" className="dashboard-field">
                Official Reason & Infraction Record <span style={{ color: '#DC2626' }}>*</span>
              </label>
              <textarea
                id="complaint-actionReason"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Detail the complaint or behavior observed, policy breached, and why this administrative action is taken."
                rows={3}
                required
                className="dashboard-control"
              />
            </div>

            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={saving} onClick={() => setActionModal(null)}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-builder-orange" style={{ background: '#DC2626', borderColor: '#0B0F19' }}>
                {saving ? 'Executing…' : 'Execute Action'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}

    </div>
  );
}
