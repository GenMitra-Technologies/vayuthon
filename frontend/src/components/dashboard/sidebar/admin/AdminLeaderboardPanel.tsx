import React, { useState, useEffect } from 'react';

interface College {
  id: string;
  name: string;
  city?: string;
  state?: string;
  studentStrength?: number;
  sizeCategory?: 'large' | 'small';
  status: 'approved' | 'pending';
  logoUrl?: string;
  aliases?: string[];
  createdAt?: string;
}

interface LeaderboardConfig {
  sizeThreshold: number;
  pointsPerVerifiedParticipant: number;
  pointsPerIdeaSubmission: number;
  pointsPerAttendanceConfirmation: number;
  minVerifiedToAppear: number;
  frozen: boolean;
  frozenAt?: string | null;
}

interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  performedBy: string;
  reason?: string;
  details?: any;
  createdAt: string;
}

interface AdminLeaderboardPanelProps {
  apiBase: string;
  token: string;
}

export default function AdminLeaderboardPanel({ apiBase, token }: AdminLeaderboardPanelProps) {
  const [activeTab, setActiveTab] = useState<'colleges' | 'registrations' | 'config' | 'audit'>('colleges');
  const [colleges, setColleges] = useState<College[]>([]);
  const [collegeFilter, setCollegeFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [collegeSearch, setCollegeSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Config state
  const [config, setConfig] = useState<LeaderboardConfig>({
    sizeThreshold: 2000,
    pointsPerVerifiedParticipant: 1,
    pointsPerIdeaSubmission: 5,
    pointsPerAttendanceConfirmation: 3,
    minVerifiedToAppear: 1,
    frozen: false,
  });

  // Audit state
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Registrations state
  const [participants, setParticipants] = useState<any[]>([]);
  const [participantFilter, setParticipantFilter] = useState<'all' | 'unverified' | 'verified' | 'revoked'>('all');
  const [revokingParticipant, setRevokingParticipant] = useState<any | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  // Modals & form state
  const [editingCollege, setEditingCollege] = useState<College | null>(null);
  const [mergingSourceId, setMergingSourceId] = useState('');
  const [mergingTargetId, setMergingTargetId] = useState('');
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);
  const [backfillReport, setBackfillReport] = useState<any | null>(null);
  const [weeklySocialScope, setWeeklySocialScope] = useState('overall');
  const [socialPostData, setSocialPostData] = useState<any | null>(null);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const fetchColleges = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        if (data.success) setColleges(data.colleges || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/config`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.config) setConfig(data.config);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/audit`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        if (data.success) setAuditLogs(data.auditLogs || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchRegistrations = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/registrations`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        const teams = data.registrations || [];
        const flattened: any[] = [];
        teams.forEach((t: any) => {
          (t.participants || []).forEach((p: any) => {
            flattened.push({
              ...p,
              teamId: t.id,
              teamName: t.teamName,
              teamStatus: t.status,
            });
          });
        });
        setParticipants(flattened);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (activeTab === 'colleges') fetchColleges();
    if (activeTab === 'config') fetchConfig();
    if (activeTab === 'audit') fetchAuditLogs();
    if (activeTab === 'registrations') fetchRegistrations();
  }, [activeTab]);

  const handleApproveCollege = async (col: College) => {
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/${col.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ status: 'approved' }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Approved "${col.name}" for public rankings!` });
        fetchColleges();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Approval failed' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleSaveCollegeEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCollege) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/${editingCollege.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          name: editingCollege.name,
          city: editingCollege.city,
          state: editingCollege.state,
          studentStrength: editingCollege.studentStrength ? Number(editingCollege.studentStrength) : undefined,
          logoUrl: editingCollege.logoUrl,
          aliases: editingCollege.aliases,
          status: editingCollege.status,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Updated "${editingCollege.name}" successfully!` });
        setEditingCollege(null);
        fetchColleges();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Failed to update college' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleMergeColleges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergingSourceId || !mergingTargetId) {
      setStatusMsg({ type: 'error', text: 'Select both source and target colleges' });
      return;
    }
    if (mergingSourceId === mergingTargetId) {
      setStatusMsg({ type: 'error', text: 'Source and target colleges must be different' });
      return;
    }

    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/merge`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          sourceCollegeId: mergingSourceId,
          targetCollegeId: mergingTargetId,
          reason: 'Admin duplicate consolidation',
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({
          type: 'success',
          text: `Merged colleges! Repointed ${data.repointedParticipantsCount || 0} participants.`,
        });
        setShowMergeModal(false);
        setMergingSourceId('');
        setMergingTargetId('');
        fetchColleges();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Merge failed' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleImportCSV = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) {
      setStatusMsg({ type: 'error', text: 'Paste CSV content first' });
      return;
    }
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/import`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ csv: csvText }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({
          type: 'success',
          text: `Import complete: ${data.importedCount} colleges added/updated.`,
        });
        setShowImportModal(false);
        setCsvText('');
        fetchColleges();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Import failed' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleBackfill = async () => {
    if (!confirm('Run automatic backfill to link existing registrations to colleges?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/backfill`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setBackfillReport(data.report);
        setStatusMsg({
          type: 'success',
          text: `Backfill finished: Matched ${data.report.matchedCount}, Unmatched ${data.report.unmatchedCount}.`,
        });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/config`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: 'Leaderboard settings updated and audit logged!' });
        fetchConfig();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Update failed' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleToggleFreeze = async () => {
    const nextFrozen = !config.frozen;
    if (!confirm(`Are you sure you want to ${nextFrozen ? 'FREEZE' : 'UNFREEZE'} the live leaderboard?`)) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/config`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ frozen: nextFrozen }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Leaderboard is now ${nextFrozen ? 'FROZEN' : 'ACTIVE'}!` });
        fetchConfig();
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleTriggerSnapshot = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/snapshot`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Manual snapshot generated for ${data.snapshotDate}!` });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleRevokeRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokingParticipant || !revokeReason.trim()) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/registrations/${revokingParticipant.id}/revoke`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ reason: revokeReason.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Registration revoked and deducted from leaderboard.` });
        setRevokingParticipant(null);
        setRevokeReason('');
        fetchRegistrations();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Revoke failed' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleRestoreRegistration = async (participantId: string) => {
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/registrations/${participantId}/restore`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ reason: 'Admin restored after verification appeal' }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Registration restored and added back to leaderboard.` });
        fetchRegistrations();
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleGenerateSocialPost = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/weekly-social?scope=${weeklySocialScope}`, {
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setSocialPostData(data);
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const filteredColleges = colleges.filter((c) => {
    const matchesFilter = collegeFilter === 'all' || c.status === collegeFilter;
    const q = collegeSearch.toLowerCase().trim();
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.city && c.city.toLowerCase().includes(q)) ||
      (c.state && c.state.toLowerCase().includes(q));
    return matchesFilter && matchesSearch;
  });

  const filteredParticipants = participants.filter((p) => {
    const status = p.verification_status || (p.verificationStatus ? p.verificationStatus : 'verified');
    if (participantFilter === 'all') return true;
    return status === participantFilter;
  });

  return (
    <div style={{ padding: '4px 0' }}>
      {/* Status banner */}
      {statusMsg && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: statusMsg.type === 'success' ? '#ECFDF5' : '#FEE2E2',
            border: `1.5px solid ${statusMsg.type === 'success' ? '#A7F3D0' : '#FCA5A5'}`,
            color: statusMsg.type === 'success' ? '#065F46' : '#991B1B',
            fontSize: '13.5px',
            fontWeight: 600,
          }}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 800 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Sub-tab navigation */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '22px', borderBottom: '1px solid #E2E8F0', paddingBottom: '12px', flexWrap: 'wrap' }}>
        {[
          { id: 'colleges', label: '🏛️ Colleges Directory', count: colleges.length },
          { id: 'registrations', label: '🛡️ Anti-Fraud & Registrations', count: participants.length },
          { id: 'config', label: '⚙️ Scoring & Controls' },
          { id: 'audit', label: '📜 Audit Log', count: auditLogs.length },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: 700,
              borderRadius: '6px',
              border: activeTab === tab.id ? '2px solid #0B0F19' : '1px solid #CBD5E1',
              background: activeTab === tab.id ? '#0B0F19' : '#FFFFFF',
              color: activeTab === tab.id ? '#FFFFFF' : '#0B0F19',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span
                style={{
                  fontSize: '11px',
                  fontFamily: "'JetBrains Mono', monospace",
                  background: activeTab === tab.id ? '#FF5500' : '#F1F5F9',
                  color: activeTab === tab.id ? '#FFFFFF' : '#475569',
                  padding: '1px 6px',
                  borderRadius: '9999px',
                }}
              >
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab 1: Colleges Directory */}
      {activeTab === 'colleges' && (
        <div>
          {/* Action Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="Search colleges..."
                value={collegeSearch}
                onChange={(e) => setCollegeSearch(e.target.value)}
                className="form-input"
                style={{ padding: '7px 12px', fontSize: '12.5px', width: '220px' }}
              />
              <select
                value={collegeFilter}
                onChange={(e) => setCollegeFilter(e.target.value as any)}
                className="form-input"
                style={{ padding: '7px 12px', fontSize: '12.5px', background: '#FFFFFF' }}
              >
                <option value="all">All Statuses ({colleges.length})</option>
                <option value="approved">Approved Only</option>
                <option value="pending">Pending Review Only</option>
              </select>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowMergeModal(true)}
                className="btn-builder-white"
                style={{ fontSize: '12px', padding: '7px 14px', cursor: 'pointer' }}
              >
                🔀 Merge Duplicates
              </button>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="btn-builder-white"
                style={{ fontSize: '12px', padding: '7px 14px', cursor: 'pointer' }}
              >
                📥 Bulk Import CSV
              </button>
              <button
                type="button"
                onClick={handleBackfill}
                className="btn-builder-white"
                style={{ fontSize: '12px', padding: '7px 14px', cursor: 'pointer' }}
              >
                ⚡ Backfill Registrations
              </button>
            </div>
          </div>

          {/* Backfill Report Preview */}
          {backfillReport && (
            <div style={{ background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '14px', marginBottom: '18px', fontSize: '12.5px' }}>
              <strong style={{ color: '#0B0F19' }}>Backfill Match Summary:</strong>{' '}
              {backfillReport.matchedCount} matched, {backfillReport.unmatchedCount} unmatched.
              {backfillReport.unmatchedRows?.length > 0 && (
                <div style={{ marginTop: '8px' }}>
                  <span style={{ color: '#DC2626', fontWeight: 600 }}>Unmatched text for review:</span>
                  <ul style={{ margin: '4px 0 0', paddingLeft: '20px', color: '#64748B' }}>
                    {backfillReport.unmatchedRows.slice(0, 5).map((r: any, i: number) => (
                      <li key={i}>{r.collegeText} ({r.participantEmail})</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Colleges Table */}
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px' }}>STATUS</th>
                  <th style={{ padding: '10px 14px' }}>COLLEGE NAME</th>
                  <th style={{ padding: '10px 14px' }}>LOCATION</th>
                  <th style={{ padding: '10px 14px' }}>STUDENTS</th>
                  <th style={{ padding: '10px 14px' }}>SIZE</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredColleges.map((col) => (
                  <tr key={col.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '13px' }}>
                    <td style={{ padding: '12px 14px' }}>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '4px',
                          fontFamily: "'JetBrains Mono', monospace",
                          background: col.status === 'approved' ? '#ECFDF5' : '#FFFBEB',
                          color: col.status === 'approved' ? '#059669' : '#D97706',
                          border: `1px solid ${col.status === 'approved' ? '#A7F3D0' : '#FDE68A'}`,
                        }}
                      >
                        {col.status.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 600, color: '#0B0F19' }}>
                      {col.name}
                      {col.aliases && col.aliases.length > 0 && (
                        <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 400 }}>
                          Aliases: {col.aliases.join(', ')}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px', color: '#64748B' }}>
                      {[col.city, col.state].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td style={{ padding: '12px 14px', fontFamily: "'JetBrains Mono', monospace" }}>
                      {col.studentStrength ? col.studentStrength.toLocaleString() : '—'}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <span
                        style={{
                          fontSize: '10px',
                          fontFamily: "'JetBrains Mono', monospace",
                          textTransform: 'uppercase',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: col.sizeCategory === 'large' ? '#EEF2FF' : '#F1F5F9',
                          color: col.sizeCategory === 'large' ? '#4F46E5' : '#475569',
                        }}
                      >
                        {col.sizeCategory || '—'}
                      </span>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        {col.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleApproveCollege(col)}
                            className="btn-builder-orange"
                            style={{ fontSize: '11px', padding: '4px 8px', cursor: 'pointer', border: 'none' }}
                          >
                            ✓ Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingCollege(col)}
                          className="btn-builder-white"
                          style={{ fontSize: '11px', padding: '4px 8px', cursor: 'pointer' }}
                        >
                          ✎ Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Edit College Modal */}
          {editingCollege && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
              <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', boxShadow: '6px 6px 0 #0B0F19', maxWidth: '480px', width: '100%', padding: '24px' }}>
                <h3 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 800 }}>Edit College</h3>
                <form onSubmit={handleSaveCollegeEdit}>
                  <div style={{ marginBottom: '12px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>COLLEGE NAME</label>
                    <input
                      type="text"
                      required
                      value={editingCollege.name}
                      onChange={(e) => setEditingCollege({ ...editingCollege, name: e.target.value })}
                      className="form-input"
                      style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>CITY</label>
                      <input
                        type="text"
                        value={editingCollege.city || ''}
                        onChange={(e) => setEditingCollege({ ...editingCollege, city: e.target.value })}
                        className="form-input"
                        style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>STATE</label>
                      <input
                        type="text"
                        value={editingCollege.state || ''}
                        onChange={(e) => setEditingCollege({ ...editingCollege, state: e.target.value })}
                        className="form-input"
                        style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>STUDENT STRENGTH</label>
                      <input
                        type="number"
                        placeholder="e.g. 3500"
                        value={editingCollege.studentStrength || ''}
                        onChange={(e) => setEditingCollege({ ...editingCollege, studentStrength: e.target.value ? Number(e.target.value) : undefined })}
                        className="form-input"
                        style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>STATUS</label>
                      <select
                        value={editingCollege.status}
                        onChange={(e) => setEditingCollege({ ...editingCollege, status: e.target.value as any })}
                        className="form-input"
                        style={{ width: '100%', padding: '8px 10px', fontSize: '13px', background: '#FFFFFF' }}
                      >
                        <option value="approved">Approved</option>
                        <option value="pending">Pending</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button type="button" onClick={() => setEditingCollege(null)} className="btn-builder-white" style={{ padding: '8px 14px', fontSize: '12px' }}>
                      Cancel
                    </button>
                    <button type="submit" className="btn-builder-orange" style={{ padding: '8px 16px', fontSize: '12px', border: 'none' }}>
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Merge Duplicates Modal */}
          {showMergeModal && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
              <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', boxShadow: '6px 6px 0 #0B0F19', maxWidth: '500px', width: '100%', padding: '24px' }}>
                <h3 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800 }}>Merge Duplicate Colleges</h3>
                <p style={{ fontSize: '12.5px', color: '#64748B', margin: '0 0 16px', lineHeight: 1.5 }}>
                  The source college will be archived, all its registrations will be re-pointed to the target college, and aliases will be combined automatically.
                </p>
                <form onSubmit={handleMergeColleges}>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px', color: '#DC2626' }}>
                      SOURCE COLLEGE TO ABSORB / ARCHIVE:
                    </label>
                    <select
                      required
                      value={mergingSourceId}
                      onChange={(e) => setMergingSourceId(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', padding: '8px 10px', fontSize: '13px', background: '#FFFFFF' }}
                    >
                      <option value="">-- Select Source College --</option>
                      {colleges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({[c.city, c.state].filter(Boolean).join(', ')})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ marginBottom: '18px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px', color: '#059669' }}>
                      TARGET COLLEGE TO PRESERVE:
                    </label>
                    <select
                      required
                      value={mergingTargetId}
                      onChange={(e) => setMergingTargetId(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', padding: '8px 10px', fontSize: '13px', background: '#FFFFFF' }}
                    >
                      <option value="">-- Select Target College --</option>
                      {colleges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({[c.city, c.state].filter(Boolean).join(', ')})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button type="button" onClick={() => setShowMergeModal(false)} className="btn-builder-white" style={{ padding: '8px 14px', fontSize: '12px' }}>
                      Cancel
                    </button>
                    <button type="submit" className="btn-builder-orange" style={{ padding: '8px 16px', fontSize: '12px', border: 'none' }}>
                      Merge Colleges
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Bulk Import CSV Modal */}
          {showImportModal && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
              <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', boxShadow: '6px 6px 0 #0B0F19', maxWidth: '540px', width: '100%', padding: '24px' }}>
                <h3 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800 }}>Bulk Import Colleges from CSV</h3>
                <p style={{ fontSize: '12px', color: '#64748B', margin: '0 0 14px' }}>
                  Paste CSV lines with headers: <code>name,city,state,student_strength</code>
                </p>
                <form onSubmit={handleImportCSV}>
                  <textarea
                    rows={8}
                    required
                    placeholder="name,city,state,student_strength&#10;Chalapathi University,Guntur,Andhra Pradesh,4500&#10;IIT Madras,Chennai,Tamil Nadu,10000"
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="form-textarea"
                    style={{ width: '100%', fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', marginBottom: '14px' }}
                  />
                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button type="button" onClick={() => setShowImportModal(false)} className="btn-builder-white" style={{ padding: '8px 14px', fontSize: '12px' }}>
                      Cancel
                    </button>
                    <button type="submit" className="btn-builder-orange" style={{ padding: '8px 16px', fontSize: '12px', border: 'none' }}>
                      Import CSV
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Anti-Fraud & Registrations */}
      {activeTab === 'registrations' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <select
                value={participantFilter}
                onChange={(e) => setParticipantFilter(e.target.value as any)}
                className="form-input"
                style={{ padding: '7px 12px', fontSize: '12.5px', background: '#FFFFFF' }}
              >
                <option value="all">All Verification Statuses ({participants.length})</option>
                <option value="verified">Verified Only</option>
                <option value="unverified">Unverified Only</option>
                <option value="revoked">Revoked Only</option>
              </select>
            </div>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              ℹ️ Disposable email domains are auto-flagged; college domains auto-verify.
            </div>
          </div>

          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '740px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px' }}>STATUS</th>
                  <th style={{ padding: '10px 14px' }}>PARTICIPANT</th>
                  <th style={{ padding: '10px 14px' }}>COLLEGE</th>
                  <th style={{ padding: '10px 14px' }}>SQUAD</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredParticipants.map((p, idx) => {
                  const status = p.verification_status || (p.verificationStatus ? p.verificationStatus : 'verified');
                  return (
                    <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '13px' }}>
                      <td style={{ padding: '12px 14px' }}>
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontFamily: "'JetBrains Mono', monospace",
                            background:
                              status === 'verified'
                                ? '#ECFDF5'
                                : status === 'revoked'
                                ? '#FEE2E2'
                                : '#FFFBEB',
                            color:
                              status === 'verified'
                                ? '#059669'
                                : status === 'revoked'
                                ? '#DC2626'
                                : '#D97706',
                            border: `1px solid ${
                              status === 'verified'
                                ? '#A7F3D0'
                                : status === 'revoked'
                                ? '#FCA5A5'
                                : '#FDE68A'
                            }`,
                          }}
                        >
                          {status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ fontWeight: 700, color: '#0B0F19' }}>{p.name}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {p.email} • {p.phone}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', color: '#334155' }}>
                        {p.college || '—'}
                      </td>
                      <td style={{ padding: '12px 14px', color: '#64748B' }}>
                        {p.teamName || '—'}
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        {status === 'revoked' ? (
                          <button
                            type="button"
                            onClick={() => handleRestoreRegistration(p.id)}
                            className="btn-builder-white"
                            style={{ fontSize: '11px', padding: '4px 8px', cursor: 'pointer' }}
                          >
                            ↩ Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRevokingParticipant(p);
                              setRevokeReason('');
                            }}
                            style={{
                              fontSize: '11px',
                              padding: '4px 8px',
                              cursor: 'pointer',
                              background: '#FEE2E2',
                              color: '#DC2626',
                              border: '1px solid #FCA5A5',
                              borderRadius: '4px',
                              fontWeight: 700,
                            }}
                          >
                            ✕ Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Revoke Modal */}
          {revokingParticipant && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
              <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', boxShadow: '6px 6px 0 #0B0F19', maxWidth: '460px', width: '100%', padding: '24px' }}>
                <h3 style={{ margin: '0 0 10px', fontSize: '16px', fontWeight: 800, color: '#DC2626' }}>
                  Revoke Participant Registration
                </h3>
                <p style={{ fontSize: '12.5px', color: '#64748B', margin: '0 0 14px', lineHeight: 1.5 }}>
                  Revoking <strong>{revokingParticipant.name}</strong> ({revokingParticipant.email}) will immediately subtract their point contribution from their college's leaderboard score and write an immutable audit log.
                </p>
                <form onSubmit={handleRevokeRegistration}>
                  <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                      REVOCATION REASON *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="e.g. Disposable temporary email address detected, fraudulent duplicate account, or failed identity verification."
                      value={revokeReason}
                      onChange={(e) => setRevokeReason(e.target.value)}
                      className="form-textarea"
                      style={{ width: '100%', fontSize: '12.5px' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button type="button" onClick={() => setRevokingParticipant(null)} className="btn-builder-white" style={{ padding: '8px 14px', fontSize: '12px' }}>
                      Cancel
                    </button>
                    <button
                      type="submit"
                      style={{
                        padding: '8px 16px',
                        fontSize: '12px',
                        background: '#DC2626',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '6px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Confirm Revocation
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Config & Controls */}
      {activeTab === 'config' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
          {/* Config Settings Form */}
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '24px', boxShadow: '4px 4px 0 #0B0F19' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 800 }}>Leaderboard Point System</h3>
            <form onSubmit={handleSaveConfig}>
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                  LARGE / SMALL COLLEGE THRESHOLD (STUDENTS)
                </label>
                <input
                  type="number"
                  required
                  value={config.sizeThreshold}
                  onChange={(e) => setConfig({ ...config, sizeThreshold: Number(e.target.value) })}
                  className="form-input"
                  style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    PTS PER VERIFIED BUILDER
                  </label>
                  <input
                    type="number"
                    required
                    value={config.pointsPerVerifiedParticipant}
                    onChange={(e) => setConfig({ ...config, pointsPerVerifiedParticipant: Number(e.target.value) })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    PTS PER IDEA SUBMISSION
                  </label>
                  <input
                    type="number"
                    required
                    value={config.pointsPerIdeaSubmission}
                    onChange={(e) => setConfig({ ...config, pointsPerIdeaSubmission: Number(e.target.value) })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '18px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    PTS PER ATTENDANCE
                  </label>
                  <input
                    type="number"
                    required
                    value={config.pointsPerAttendanceConfirmation}
                    onChange={(e) => setConfig({ ...config, pointsPerAttendanceConfirmation: Number(e.target.value) })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    MIN VERIFIED TO APPEAR
                  </label>
                  <input
                    type="number"
                    required
                    value={config.minVerifiedToAppear}
                    onChange={(e) => setConfig({ ...config, minVerifiedToAppear: Number(e.target.value) })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <button type="submit" className="btn-builder-orange" style={{ width: '100%', padding: '10px', fontSize: '13px', border: 'none', cursor: 'pointer' }}>
                Save Configuration Changes
              </button>
            </form>
          </div>

          {/* Leaderboard Actions & Social Generator */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Freeze & Snapshot Card */}
            <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '22px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <h3 style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 800 }}>Operations & Controls</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: '#F8FAFC', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '13px', color: '#0B0F19' }}>
                      Status: {config.frozen ? '❄️ FROZEN' : '🔥 LIVE'}
                    </div>
                    {config.frozenAt && (
                      <div style={{ fontSize: '11px', color: '#64748B' }}>
                        Frozen at: {new Date(config.frozenAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleFreeze}
                    style={{
                      padding: '6px 14px',
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      borderRadius: '6px',
                      border: '1.5px solid #0B0F19',
                      background: config.frozen ? '#059669' : '#DC2626',
                      color: '#FFFFFF',
                    }}
                  >
                    {config.frozen ? 'Unfreeze Now' : 'Freeze Leaderboard'}
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={handleTriggerSnapshot}
                    className="btn-builder-white"
                    style={{ flex: 1, padding: '9px 12px', fontSize: '12px', cursor: 'pointer' }}
                  >
                    📸 Trigger Snapshot Now
                  </button>
                  <a
                    href={`${apiBase}/api/admin/leaderboard/export`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-builder-white"
                    style={{ flex: 1, padding: '9px 12px', fontSize: '12px', textAlign: 'center', textDecoration: 'none' }}
                  >
                    📊 Export CSV
                  </a>
                </div>
              </div>
            </div>

            {/* Social Post Generator */}
            <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '22px', boxShadow: '4px 4px 0 #0B0F19' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800 }}>Weekly Social Post Data</h3>
              <p style={{ fontSize: '12px', color: '#64748B', margin: '0 0 12px' }}>
                Generate Top 10 rankings copy for WhatsApp groups, LinkedIn, and Instagram.
              </p>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                <select
                  value={weeklySocialScope}
                  onChange={(e) => setWeeklySocialScope(e.target.value)}
                  className="form-input"
                  style={{ flex: 1, padding: '7px 10px', fontSize: '12px', background: '#FFFFFF' }}
                >
                  <option value="overall">Overall Leaderboard</option>
                  <option value="large">Large Colleges</option>
                  <option value="small">Small Colleges</option>
                  <option value="per_capita">Per Capita</option>
                  <option value="rising">Rising (7-Day Gain)</option>
                </select>
                <button
                  type="button"
                  onClick={handleGenerateSocialPost}
                  className="btn-builder-orange"
                  style={{ padding: '7px 14px', fontSize: '12px', border: 'none', cursor: 'pointer' }}
                >
                  Generate Post
                </button>
              </div>

              {socialPostData && (
                <div>
                  <textarea
                    rows={6}
                    readOnly
                    value={socialPostData.postText}
                    className="form-textarea"
                    style={{ width: '100%', fontSize: '11.5px', fontFamily: "'JetBrains Mono', monospace", marginBottom: '8px' }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(socialPostData.postText);
                      setStatusMsg({ type: 'success', text: 'Social post text copied to clipboard!' });
                    }}
                    className="btn-builder-white"
                    style={{ width: '100%', padding: '6px', fontSize: '11.5px', cursor: 'pointer' }}
                  >
                    📋 Copy Post to Clipboard
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Audit Log */}
      {activeTab === 'audit' && (
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                <th style={{ padding: '10px 14px', width: '160px' }}>TIMESTAMP</th>
                <th style={{ padding: '10px 14px', width: '160px' }}>ACTION</th>
                <th style={{ padding: '10px 14px', width: '180px' }}>PERFORMED BY</th>
                <th style={{ padding: '10px 14px' }}>REASON / DETAILS</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>
                    No audit records logged yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '12.5px' }}>
                    <td style={{ padding: '10px 14px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <span
                        style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontFamily: "'JetBrains Mono', monospace",
                          background: '#EEF2FF',
                          color: '#4F46E5',
                        }}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px', fontWeight: 600, color: '#0B0F19' }}>
                      {log.performedBy}
                    </td>
                    <td style={{ padding: '10px 14px', color: '#334155' }}>
                      {log.reason || JSON.stringify(log.details) || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
