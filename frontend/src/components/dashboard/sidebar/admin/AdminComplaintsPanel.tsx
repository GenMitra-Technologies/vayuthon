import React, { useState, useEffect } from 'react';
import type { SquadComplaint, CoordinatorActionRecord } from '../../types';

interface AdminComplaintsPanelProps {
  apiBase: string;
  token: string;
}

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

export default function AdminComplaintsPanel({ apiBase, token }: AdminComplaintsPanelProps) {
  const [activeTab, setActiveTab] = useState<'complaints' | 'actions'>('complaints');
  const [complaints, setComplaints] = useState<SquadComplaint[]>([]);
  const [coordinators, setCoordinators] = useState<any[]>([]);
  const [actions, setActions] = useState<CoordinatorActionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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

      if (compData.success) setComplaints(compData.complaints || []);
      if (coordData.success) setCoordinators(coordData.coordinators || []);
      if (actData.success) setActions(actData.actions || []);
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
  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModal) return;
    setSaving(true);
    setError('');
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
      setError(err.message || 'Unable to assign coordinator.');
    } finally {
      setSaving(false);
    }
  };

  // Handle Resolving Complaint
  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveModal) return;
    setSaving(true);
    setError('');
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
      setError(err.message || 'Unable to resolve complaint.');
    } finally {
      setSaving(false);
    }
  };

  // Handle Disciplinary Action Against Coordinator
  const handleCoordinatorAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCoordId) {
      setError('Select a target coordinator.');
      return;
    }
    if (actionReason.trim().length < 5) {
      setError('Please provide a reason with at least 5 characters.');
      return;
    }
    setSaving(true);
    setError('');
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
      setError(err.message || 'Unable to log coordinator action.');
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

  const openCount = complaints.filter((c) => c.status === 'open').length;
  const criticalCount = complaints.filter((c) => c.severity === 'critical' && c.status !== 'resolved').length;
  const conductCount = complaints.filter((c) => c.category === 'coordinator_conduct').length;

  return (
    <div className="dashboard-workspace" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Top Header & Metrics */}
      <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: '11px', fontWeight: 800, color: '#DC2626', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '4px' }}>
              // LIVE CONTROL DESK
            </div>
            <h1 style={{ fontFamily: 'var(--font-display, sans-serif)', fontSize: '24px', fontWeight: 900, color: '#0B0F19', margin: '0 0 6px' }}>
              Squad Complaints & Coordinator Actions
            </h1>
            <p style={{ fontSize: '13.5px', color: '#475569', margin: 0 }}>
              Live triage of squad concerns, coordinator assignments, and administrative enforcement.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className={activeTab === 'complaints' ? 'btn-builder-orange' : 'btn-builder-white'}
              onClick={() => setActiveTab('complaints')}
              style={{ fontSize: '13px', padding: '8px 16px' }}
            >
              Complaints Queue ({complaints.length})
            </button>
            <button
              type="button"
              className={activeTab === 'actions' ? 'btn-builder-orange' : 'btn-builder-white'}
              onClick={() => setActiveTab('actions')}
              style={{ fontSize: '13px', padding: '8px 16px' }}
            >
              Coordinator Action Log ({actions.length})
            </button>
          </div>
        </div>

        {/* Quick Metrics */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginTop: '20px' }}>
          <div style={{ padding: '14px 18px', background: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Open Concerns</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: openCount > 0 ? '#C2410C' : '#0F172A', marginTop: '4px' }}>
              {openCount}
            </div>
          </div>
          <div style={{ padding: '14px 18px', background: criticalCount > 0 ? '#FEE2E2' : '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: criticalCount > 0 ? '#DC2626' : '#64748B', textTransform: 'uppercase' }}>Critical / High Priority</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: criticalCount > 0 ? '#DC2626' : '#0F172A', marginTop: '4px' }}>
              {criticalCount}
            </div>
          </div>
          <div style={{ padding: '14px 18px', background: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Coordinator Conduct Reports</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#4F46E5', marginTop: '4px' }}>
              {conductCount}
            </div>
          </div>
          <div style={{ padding: '14px 18px', background: '#F8FAFC', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Disciplinary Actions Taken</div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#0F172A', marginTop: '4px' }}>
              {actions.length}
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div style={{ background: '#FEE2E2', border: '1.5px solid #F87171', color: '#B91C1C', padding: '12px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '13.5px' }}>
          ⚠️ {error}
        </div>
      )}

      {success && (
        <div style={{ background: '#ECFDF5', border: '1.5px solid #34D399', color: '#065F46', padding: '12px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '13.5px' }}>
          ✓ {success}
        </div>
      )}

      {/* COMPLAINTS TAB */}
      {activeTab === 'complaints' && (
        <section className="dashboard-panel" style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '4px 4px 0 #0B0F19', padding: '24px 28px' }}>
          
          {/* Filter Bar */}
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '20px', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', marginRight: '6px' }}>Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ padding: '6px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600 }}
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>

            <div>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', marginRight: '6px' }}>Category:</span>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                style={{ padding: '6px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600 }}
              >
                <option value="all">All Categories</option>
                {Object.entries(CATEGORY_MAP).map(([key, info]) => (
                  <option key={key} value={key}>{info.icon} {info.label}</option>
                ))}
              </select>
            </div>

            <div>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#64748B', marginRight: '6px' }}>Severity:</span>
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                style={{ padding: '6px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '12.5px', fontWeight: 600 }}
              >
                <option value="all">All Severities</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>

            <button
              type="button"
              onClick={loadData}
              className="btn-builder-white"
              style={{ marginLeft: 'auto', fontSize: '12px', padding: '6px 12px' }}
            >
              ↻ Refresh
            </button>
          </div>

          {/* Complaints Table/Cards */}
          {loading ? (
            <div style={{ textAlign: 'center', padding: '36px', color: '#64748B' }}>Loading complaints queue…</div>
          ) : filteredComplaints.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', background: '#F8FAFC', borderRadius: '8px', border: '1px dashed #CBD5E1' }}>
              <div style={{ fontSize: '24px', marginBottom: '8px' }}>✓</div>
              <div style={{ fontWeight: 700, color: '#334155' }}>No complaints match the selected filters.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredComplaints.map((item) => {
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
                        {item.status.toUpperCase()}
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
                      {item.assigned_coordinator && (
                        <span style={{ color: '#4F46E5', fontWeight: 700 }}>
                          🎯 Assigned: {item.assigned_coordinator.full_name}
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
      {activeTab === 'actions' && (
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
                setActionModal({});
                setTargetCoordId(coordinators[0]?.id || '');
                setActionReason('');
              }}
            >
              + Log New Action Against Coordinator
            </button>
          </div>

          {actions.length === 0 ? (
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
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', maxWidth: '520px', width: '100%', padding: '24px 28px', boxShadow: '6px 6px 0 #0B0F19' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 900 }}>Assign Coordinator to Concern</h3>
            <p style={{ fontSize: '13px', color: '#475569', marginBottom: '16px' }}>
              Issue: <strong>{assignModal.title}</strong> ({assignModal.team?.team_name})
            </p>

            <form onSubmit={handleAssign} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Select Operations Coordinator <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <select
                  value={selectedCoordId}
                  onChange={(e) => setSelectedCoordId(e.target.value)}
                  required
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                >
                  <option value="">-- Choose Coordinator --</option>
                  {coordinators.map((c) => (
                    <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Instructions for Coordinator
                </label>
                <textarea
                  value={coordInstructions}
                  onChange={(e) => setCoordInstructions(e.target.value)}
                  placeholder="e.g. Go to Table 24 immediately, inspect socket, and fetch replacement surge box from logistics room."
                  rows={3}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn-builder-white" onClick={() => setAssignModal(null)}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-builder-orange">
                  {saving ? 'Assigning…' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESOLVE MODAL */}
      {resolveModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', maxWidth: '540px', width: '100%', padding: '24px 28px', boxShadow: '6px 6px 0 #0B0F19' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 900 }}>Resolve Squad Concern</h3>
            <p style={{ fontSize: '13px', color: '#475569', marginBottom: '16px' }}>
              Squad: <strong>{resolveModal.team?.team_name}</strong> · Issue: <em>{resolveModal.title}</em>
            </p>

            <form onSubmit={handleResolve} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Action Taken Type
                </label>
                <select
                  value={actionTakenType}
                  onChange={(e) => setActionTakenType(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                >
                  <option value="issue_resolved">Issue Resolved (Equipment / Facility fixed)</option>
                  <option value="coordinator_warned">Coordinator Warned</option>
                  <option value="coordinator_reassigned">Coordinator Reassigned</option>
                  <option value="coordinator_privileges_revoked">Coordinator Privileges Revoked</option>
                  <option value="false_alarm">False Alarm / Clarification Given</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Resolution Note (Visible to Squad) <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <textarea
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Explain how the issue was resolved. This note is displayed directly in the squad's dashboard."
                  rows={3}
                  required
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Internal Admin Notes (Private)
                </label>
                <textarea
                  value={internalAdminNotes}
                  onChange={(e) => setInternalAdminNotes(e.target.value)}
                  placeholder="Confidential remarks for administrative and conduct logs."
                  rows={2}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn-builder-white" onClick={() => setResolveModal(null)}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-builder-orange">
                  {saving ? 'Resolving…' : 'Mark as Resolved'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DISCIPLINARY ACTION MODAL */}
      {actionModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}>
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', maxWidth: '540px', width: '100%', padding: '24px 28px', boxShadow: '6px 6px 0 #0B0F19' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: '18px', fontWeight: 900, color: '#DC2626' }}>
              Execute Action Against Coordinator
            </h3>
            <p style={{ fontSize: '13px', color: '#475569', marginBottom: '16px' }}>
              Enforce coordinator accountability, log formal warnings, reassign shifts, or revoke platform privileges.
            </p>

            <form onSubmit={handleCoordinatorAction} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Target Coordinator <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <select
                  value={targetCoordId}
                  onChange={(e) => setTargetCoordId(e.target.value)}
                  required
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                >
                  <option value="">-- Select Coordinator --</option>
                  {coordinators.map((c) => (
                    <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Action Type <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as any)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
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
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    New Reassigned Zone / Station <span style={{ color: '#DC2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    placeholder="e.g. Zone D (Logistics Storage)"
                    required
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  Official Reason & Infraction Record <span style={{ color: '#DC2626' }}>*</span>
                </label>
                <textarea
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Detail the complaint or behavior observed, policy breached, and why this administrative action is taken."
                  rows={3}
                  required
                  style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1.5px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="btn-builder-white" onClick={() => setActionModal(null)}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-builder-orange" style={{ background: '#DC2626', borderColor: '#0B0F19' }}>
                  {saving ? 'Executing…' : 'Execute Action'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
