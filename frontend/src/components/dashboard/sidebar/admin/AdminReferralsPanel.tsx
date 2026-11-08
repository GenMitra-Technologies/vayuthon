import React, { useState, useEffect } from 'react';
import ModalPortal from '../../ModalPortal';

interface AdminReferralsPanelProps {
  apiBase: string;
  token: string;
}

interface AmbassadorRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  college?: string | null;
  year?: string | null;
  type: 'student_ambassador' | 'influencer';
  social_handles?: Record<string, string>;
  audience_size?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  referral_code?: string | null;
  referralLink?: string | null;
  email_status?: 'pending' | 'sent' | 'failed';
  email_error?: string | null;
  email_sent_at?: string | null;
  paidCount: number;
  notes?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  referredSquads?: Array<{
    id: string;
    publicId?: string;
    teamName: string;
    captainName: string;
    captainEmail: string;
    captainPhone: string;
    status: string;
    paidAt?: string | null;
    amount?: number;
  }>;
  suspiciousFlags?: string[];
}

export default function AdminReferralsPanel({ apiBase, token }: AdminReferralsPanelProps) {
  const [overview, setOverview] = useState<any>(null);
  const [ambassadors, setAmbassadors] = useState<AmbassadorRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Settings State
  const [referralsEnabled, setReferralsEnabled] = useState(true);
  const [contestEndAt, setContestEndAt] = useState('');
  const [milestonesInput, setMilestonesInput] = useState('5, 10, 20');

  // Modal State for Reviewing / Viewing Squads
  const [selectedAmbassador, setSelectedAmbassador] = useState<AmbassadorRecord | null>(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [approvalNotes, setApprovalNotes] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectNotes, setRejectNotes] = useState('');
  const [shareNotesWithApplicant, setShareNotesWithApplicant] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [showSquadsModal, setShowSquadsModal] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    loadData();
  }, [token]);

  const loadData = async () => {
    if (!token) return;
    setLoading(true);
    setMsg(null);

    try {
      const [overRes, ambRes] = await Promise.all([
        fetch(`${apiBase}/api/admin/referrals/overview`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${apiBase}/api/admin/referrals/ambassadors`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const overData = await overRes.json();
      const ambData = await ambRes.json();

      if (overData.success) {
        setOverview(overData);
        setReferralsEnabled(overData.config?.referrals_enabled !== false);
        setContestEndAt(overData.config?.referrals_contest_end_at ? overData.config.referrals_contest_end_at.slice(0, 16) : '');
        if (Array.isArray(overData.config?.referrals_milestone_thresholds)) {
          setMilestonesInput(overData.config.referrals_milestone_thresholds.join(', '));
        }
      }

      if (ambData.success && Array.isArray(ambData.ambassadors)) {
        setAmbassadors(ambData.ambassadors);
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Error loading referral data.' });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setMsg(null);

    try {
      const parsedMilestones = milestonesInput
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !isNaN(n) && n > 0);

      const res = await fetch(`${apiBase}/api/admin/referrals/config`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          referrals_enabled: referralsEnabled,
          referrals_contest_end_at: contestEndAt ? new Date(contestEndAt).toISOString() : null,
          referrals_milestone_thresholds: parsedMilestones.length > 0 ? parsedMilestones : [5, 10, 20],
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update configuration.');

      setMsg({ type: 'success', text: 'Referral configuration saved successfully.' });
      loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Failed to save configuration.' });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedAmbassador) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/referrals/ambassadors/${selectedAmbassador.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'approved',
          customCode: customCode.trim() || undefined,
          notes: approvalNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Approval failed.');

      setShowApprovalModal(false);
      setSelectedAmbassador(null);
      setCustomCode('');
      setApprovalNotes('');
      setMsg({ type: 'success', text: `Ambassador approved with code ${data.ambassador?.referral_code}.` });
      loadData();
    } catch (err: any) {
      alert(`Approval error: ${err.message}`);
    }
  };

  const handleReject = async () => {
    if (!selectedAmbassador) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/referrals/ambassadors/${selectedAmbassador.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'rejected',
          notes: rejectNotes.trim() || undefined,
          shareNotesWithApplicant,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Rejection failed.');

      setShowRejectModal(false);
      setSelectedAmbassador(null);
      setRejectNotes('');
      setShareNotesWithApplicant(false);
      setMsg({ type: 'success', text: 'Ambassador application marked as rejected.' });
      loadData();
    } catch (err: any) {
      alert(`Rejection error: ${err.message}`);
    }
  };

  const handleResendEmail = async (amb: AmbassadorRecord) => {
    if (!token) return;
    setResendingId(amb.id);
    try {
      const res = await fetch(`${apiBase}/api/admin/referrals/ambassadors/${amb.id}/resend-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        setMsg({ type: 'success', text: `Status email resent successfully to ${amb.email}!` });
        loadData();
      } else {
        setMsg({ type: 'error', text: `Resend failed: ${data.error || 'Delivery failed'}` });
        loadData();
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: `Failed to resend email: ${err.message}` });
    } finally {
      setResendingId(null);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/referrals/export`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('CSV export failed.');

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vayuthon_ambassadors_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Export error: ${err.message}`);
    } finally {
      setExporting(false);
    }
  };

  const filteredAmbassadors = ambassadors.filter((amb) => {
    if (statusFilter !== 'all' && amb.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = amb.name?.toLowerCase().includes(q);
      const matchEmail = amb.email?.toLowerCase().includes(q);
      const matchCollege = amb.college?.toLowerCase().includes(q);
      const matchCode = amb.referral_code?.toLowerCase().includes(q);
      if (!matchName && !matchEmail && !matchCollege && !matchCode) return false;
    }
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', fontFamily: "'Inter', sans-serif" }}>
      {/* Notifications */}
      {msg && (
        <div style={{
          padding: '12px 16px',
          borderRadius: '8px',
          background: msg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1px solid ${msg.type === 'success' ? '#10B981' : '#F87171'}`,
          color: msg.type === 'success' ? '#065F46' : '#991B1B',
          fontSize: '13.5px',
          fontWeight: 600,
        }}>
          {msg.text}
        </div>
      )}

      {/* Overview Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Paid Squad Referrals
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.stats?.totalPaidSquadsReferred ?? 0}
          </div>
          <span style={{ fontSize: '11.5px', color: '#10B981', fontWeight: 600 }}>
            {overview?.stats?.totalAmbassadorReferrals ?? 0} via Ambassadors &bull; {overview?.stats?.totalSquadReferrals ?? 0} via Squads
          </span>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Active Ambassadors
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.stats?.ambassadorsApproved ?? 0}
          </div>
          <span style={{ fontSize: '11.5px', color: '#475569' }}>
            Approved with active referral links
          </span>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Pending Applications
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#FF5500', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.stats?.ambassadorsPending ?? 0}
          </div>
          <span style={{ fontSize: '11.5px', color: '#C2410C' }}>
            Awaiting administrator review
          </span>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: '2px 2px 0 #0B0F19' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Suspicious Signals
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: (overview?.suspiciousFlags?.length ?? 0) > 0 ? '#DC2626' : '#10B981', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.suspiciousFlags?.length ?? 0}
          </div>
          <span style={{ fontSize: '11.5px', color: '#64748B' }}>
            Clustered phones/payers detected
          </span>
        </div>
      </div>

      {/* Global Suspicious Signals Alert */}
      {(overview?.suspiciousFlags?.length ?? 0) > 0 && (
        <div style={{
          background: '#FEF2F2',
          border: '1.5px solid #F87171',
          borderRadius: '12px',
          padding: '14px 18px',
        }}>
          <strong style={{ color: '#991B1B', fontSize: '13.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>⚠️</span> Suspicious Attribution Patterns Detected
          </strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: '20px', fontSize: '12.5px', color: '#B91C1C', lineHeight: 1.5 }}>
            {overview.suspiciousFlags.map((flag: string, i: number) => (
              <li key={i}>{flag}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Admin Settings Card */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '14px',
        padding: '20px 24px',
        boxShadow: '2px 2px 0 #0B0F19',
      }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '16px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
          Referral System Controls & Contest Settings
        </h3>

        <form onSubmit={handleSaveConfig} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              REFERRAL SYSTEM STATUS
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={referralsEnabled}
                onChange={(e) => setReferralsEnabled(e.target.checked)}
                style={{ width: '16px', height: '16px' }}
              />
              <span>{referralsEnabled ? 'Active (Open & Tracking)' : 'Disabled (No attribution)'}</span>
            </label>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              CONTEST CUTOFF (PRIZE CUTOFF)
            </label>
            <input
              type="datetime-local"
              value={contestEndAt}
              onChange={(e) => setContestEndAt(e.target.value)}
              style={{ width: '100%', padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '12.5px' }}
            />
            <span style={{ fontSize: '11px', color: '#64748B' }}>Referrals confirmed after this don't count for prizes</span>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
              MILESTONE THRESHOLDS
            </label>
            <input
              value={milestonesInput}
              onChange={(e) => setMilestonesInput(e.target.value)}
              placeholder="5, 10, 20"
              style={{ width: '100%', padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '12.5px' }}
            />
            <span style={{ fontSize: '11px', color: '#64748B' }}>Comma-separated squad targets</span>
          </div>

          <div>
            <button
              type="submit"
              disabled={savingConfig}
              className="btn-builder-orange"
              style={{ padding: '8px 18px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', border: 'none' }}
            >
              {savingConfig ? 'Saving...' : 'Update Settings'}
            </button>
          </div>
        </form>

        {contestEndAt ? (
          <div style={{ marginTop: '14px', padding: '10px 14px', background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '8px', fontSize: '12.5px', color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>✓</span>
            <span><strong>Active Contest Cutoff:</strong> Referrals confirmed after <strong>{new Date(contestEndAt).toLocaleString()}</strong> will not count towards ambassador prize leaderboards or exports.</span>
          </div>
        ) : (
          <div style={{ marginTop: '14px', padding: '10px 14px', background: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: '8px', fontSize: '12.5px', color: '#92400E', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>⚠️</span>
            <span><strong>Warning: No Contest Cutoff Configured.</strong> All confirmed referrals indefinitely qualify for prizes and leaderboard standings. Set a contest cutoff before launching or concluding the campaign.</span>
          </div>
        )}
      </div>

      {/* Ambassador Directory & Pipeline */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '14px',
        padding: '20px 24px',
        boxShadow: '2px 2px 0 #0B0F19',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
              Ambassadors & Outreach Pipeline ({filteredAmbassadors.length})
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#64748B' }}>
              Approve campus applications, monitor dynamic paid referrals, and export audit sheets.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting}
              className="btn-builder-white"
              style={{ padding: '7px 14px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <span>📥</span>
              <span>{exporting ? 'Generating CSV...' : 'Export Referrals CSV'}</span>
            </button>

            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="btn-builder-white"
              style={{ padding: '7px 12px', fontSize: '12px', cursor: 'pointer' }}
            >
              ⟳ Refresh
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
          <div style={{ display: 'flex', gap: '6px' }}>
            {(['all', 'pending', 'approved', 'rejected'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                style={{
                  padding: '5px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: statusFilter === tab ? '1px solid #0B0F19' : '1px solid #E2E8F0',
                  background: statusFilter === tab ? '#0B0F19' : '#FFFFFF',
                  color: statusFilter === tab ? '#FFFFFF' : '#475569',
                  textTransform: 'capitalize',
                }}
              >
                {tab}
              </button>
            ))}
          </div>

          <input
            type="text"
            placeholder="Search name, email, college, code…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ padding: '6px 12px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '12.5px', width: '220px' }}
          />
        </div>

        {/* Table */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', color: '#475569', fontWeight: 700, textTransform: 'uppercase', fontSize: '11px' }}>
                <th style={{ padding: '10px 12px' }}>Ambassador</th>
                <th style={{ padding: '10px 12px' }}>Track & College</th>
                <th style={{ padding: '10px 12px' }}>Status</th>
                <th style={{ padding: '10px 12px' }}>Email</th>
                <th style={{ padding: '10px 12px' }}>Referral Code</th>
                <th style={{ padding: '10px 12px', textAlign: 'center' }}>Paid Squads</th>
                <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAmbassadors.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>
                    No ambassador records matching filter.
                  </td>
                </tr>
              ) : (
                filteredAmbassadors.map((amb) => {
                  const hasSuspicious = (amb.suspiciousFlags?.length ?? 0) > 0;
                  return (
                    <tr key={amb.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '10px 12px' }}>
                        <strong style={{ color: '#0F172A', display: 'block' }}>{amb.name}</strong>
                        <span style={{ color: '#64748B', fontSize: '11.5px' }}>{amb.email} &bull; {amb.phone}</span>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          display: 'inline-block',
                          fontSize: '10.5px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: amb.type === 'student_ambassador' ? '#EFF6FF' : '#FAF5FF',
                          color: amb.type === 'student_ambassador' ? '#1D4ED8' : '#7E22CE',
                          marginBottom: '2px',
                        }}>
                          {amb.type === 'student_ambassador' ? 'Student Ambassador' : 'Creator / Influencer'}
                        </span>
                        <div style={{ color: '#475569', fontSize: '12px' }}>
                          {amb.college || amb.audience_size || '—'} {amb.year ? `(${amb.year})` : ''}
                        </div>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          display: 'inline-block',
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          background: amb.status === 'approved' ? '#ECFDF5' : amb.status === 'rejected' ? '#FEF2F2' : '#FFFBEB',
                          color: amb.status === 'approved' ? '#059669' : amb.status === 'rejected' ? '#DC2626' : '#D97706',
                          border: `1px solid ${amb.status === 'approved' ? '#A7F3D0' : amb.status === 'rejected' ? '#FECACA' : '#FDE68A'}`,
                          textTransform: 'uppercase',
                        }}>
                          {amb.status}
                        </span>
                        {hasSuspicious && (
                          <span title={amb.suspiciousFlags?.join('\n')} style={{ display: 'inline-block', marginLeft: '6px', cursor: 'help', fontSize: '13px' }}>
                            ⚠️
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {amb.email_status === 'sent' && (
                          <span style={{ color: '#059669', fontSize: '11px', fontWeight: 700 }}>
                            ✓ Sent
                          </span>
                        )}
                        {amb.email_status === 'failed' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                            <span style={{ color: '#DC2626', fontSize: '11px', fontWeight: 700 }} title={amb.email_error || 'Delivery failed'}>
                              ⚠️ Failed
                            </span>
                            <button
                              type="button"
                              disabled={resendingId === amb.id}
                              onClick={() => handleResendEmail(amb)}
                              style={{ fontSize: '10px', padding: '1px 6px', background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '4px', color: '#B91C1C', cursor: 'pointer' }}
                            >
                              {resendingId === amb.id ? 'Sending...' : 'Resend'}
                            </button>
                          </div>
                        )}
                        {(!amb.email_status || amb.email_status === 'pending') && (
                          <span style={{ color: '#64748B', fontSize: '11px' }}>Pending</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {amb.referral_code ? (
                          <code style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                            {amb.referral_code}
                          </code>
                        ) : (
                          <span style={{ color: '#94A3B8' }}>Unassigned</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                        <span style={{ fontSize: '15px', fontWeight: 800, color: amb.paidCount > 0 ? '#10B981' : '#64748B' }}>
                          {amb.paidCount}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          {amb.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAmbassador(amb);
                                  setCustomCode('');
                                  setApprovalNotes('');
                                  setShowApprovalModal(true);
                                }}
                                style={{ padding: '4px 10px', fontSize: '11.5px', fontWeight: 700, background: '#10B981', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAmbassador(amb);
                                  setRejectNotes('');
                                  setShowRejectModal(true);
                                }}
                                style={{ padding: '4px 10px', fontSize: '11.5px', fontWeight: 700, background: '#EF4444', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {amb.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAmbassador(amb);
                                setShowSquadsModal(true);
                              }}
                              style={{ padding: '4px 10px', fontSize: '11.5px', fontWeight: 600, background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: '6px', cursor: 'pointer' }}
                            >
                              View Squads ({amb.paidCount})
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* APPROVAL MODAL */}
      <ModalPortal
        isOpen={showApprovalModal}
        onClose={() => setShowApprovalModal(false)}
        maxWidth="540px"
        ariaLabel={`Approve Ambassador: ${selectedAmbassador?.name || ''}`}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0B0F19' }}>
            Approve Ambassador: {selectedAmbassador?.name}
          </h3>
          <button
            type="button"
            onClick={() => setShowApprovalModal(false)}
            style={{ background: 'none', border: 'none', fontSize: '18px', fontWeight: 800, cursor: 'pointer', color: '#64748B', padding: '4px 8px' }}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '13px', overflowY: 'auto' }}>
          <p style={{ margin: 0, color: '#475569' }}>
            Approving will activate this ambassador and generate their official referral code and shareable link.
          </p>

          <div>
            <label style={{ display: 'block', fontWeight: 700, marginBottom: '4px' }}>
              Custom Referral Code (Optional, leave blank to auto-generate):
            </label>
            <input
              value={customCode}
              onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
              placeholder={selectedAmbassador?.type === 'influencer' ? 'e.g. INF-CREATOR' : 'e.g. AMB-CAMPUS'}
              style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', boxSizing: 'border-box' }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 700, marginBottom: '4px' }}>
              Internal Notes (Optional):
            </label>
            <textarea
              rows={2}
              value={approvalNotes}
              onChange={(e) => setApprovalNotes(e.target.value)}
              placeholder="e.g. Verified student council member"
              style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
            <button
              type="button"
              onClick={() => setShowApprovalModal(false)}
              style={{ padding: '8px 16px', background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: '6px', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApprove}
              style={{ padding: '8px 18px', background: '#10B981', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
            >
              Confirm Approval →
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* REJECT MODAL */}
      <ModalPortal
        isOpen={showRejectModal}
        onClose={() => setShowRejectModal(false)}
        maxWidth="520px"
        ariaLabel={`Reject Application: ${selectedAmbassador?.name || ''}`}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0B0F19' }}>
            Reject Application: {selectedAmbassador?.name}
          </h3>
          <button
            type="button"
            onClick={() => setShowRejectModal(false)}
            style={{ background: 'none', border: 'none', fontSize: '18px', fontWeight: 800, cursor: 'pointer', color: '#64748B', padding: '4px 8px' }}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '13px', overflowY: 'auto' }}>
          <p style={{ margin: 0, color: '#475569' }}>
            Are you sure you want to reject this ambassador application?
          </p>

          <div>
            <label style={{ display: 'block', fontWeight: 700, marginBottom: '4px' }}>
              Rejection Reason / Notes:
            </label>
            <textarea
              rows={3}
              value={rejectNotes}
              onChange={(e) => setRejectNotes(e.target.value)}
              placeholder="e.g. Incomplete details, duplicate account, etc."
              style={{ width: '100%', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', boxSizing: 'border-box' }}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px', color: '#334155' }}>
            <input
              type="checkbox"
              checked={shareNotesWithApplicant}
              onChange={(e) => setShareNotesWithApplicant(e.target.checked)}
              style={{ width: '15px', height: '15px' }}
            />
            <span>Include review notes in polite rejection email sent to applicant</span>
          </label>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
            <button
              type="button"
              onClick={() => setShowRejectModal(false)}
              style={{ padding: '8px 16px', background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: '6px', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReject}
              style={{ padding: '8px 18px', background: '#EF4444', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
            >
              Confirm Rejection
            </button>
          </div>
        </div>
      </ModalPortal>

      {/* SQUADS MODAL */}
      <ModalPortal
        isOpen={showSquadsModal}
        onClose={() => setShowSquadsModal(false)}
        maxWidth="640px"
        ariaLabel={`Referred Squads: ${selectedAmbassador?.name || ''}`}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', flexShrink: 0 }}>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0B0F19' }}>
            Referred Squads: {selectedAmbassador?.name} ({selectedAmbassador?.paidCount ?? 0} Paid)
          </h3>
          <button
            type="button"
            onClick={() => setShowSquadsModal(false)}
            style={{ background: 'none', border: 'none', fontSize: '18px', fontWeight: 800, cursor: 'pointer', color: '#64748B', padding: '4px 8px' }}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', overflowY: 'auto' }}>
          {selectedAmbassador?.suspiciousFlags && selectedAmbassador.suspiciousFlags.length > 0 && (
            <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '8px', padding: '10px 14px', color: '#991B1B' }}>
              <strong>⚠️ Suspicious Patterns Detected:</strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: '18px', fontSize: '12px' }}>
                {selectedAmbassador.suspiciousFlags.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
          )}

          {(!selectedAmbassador?.referredSquads || selectedAmbassador.referredSquads.length === 0) ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#64748B' }}>
              No squads have completed payment using this code yet.
            </div>
          ) : (
            <div style={{ maxHeight: '350px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                    <th style={{ padding: '8px 10px' }}>Squad Name</th>
                    <th style={{ padding: '8px 10px' }}>Captain</th>
                    <th style={{ padding: '8px 10px' }}>Status</th>
                    <th style={{ padding: '8px 10px' }}>Paid At</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedAmbassador.referredSquads.map((squad) => (
                    <tr key={squad.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 10px' }}>
                        <strong>{squad.teamName}</strong>
                        {squad.publicId && <span style={{ color: '#64748B', display: 'block', fontSize: '11px' }}>{squad.publicId}</span>}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        {squad.captainName}
                        <span style={{ color: '#64748B', display: 'block', fontSize: '11px' }}>{squad.captainEmail}</span>
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <span style={{ color: '#059669', fontWeight: 700, textTransform: 'uppercase', fontSize: '11px' }}>
                          {squad.status}
                        </span>
                      </td>
                      <td style={{ padding: '8px 10px', color: '#64748B' }}>
                        {squad.paidAt ? new Date(squad.paidAt).toLocaleString('en-IN') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
            <button
              type="button"
              onClick={() => setShowSquadsModal(false)}
              style={{ padding: '8px 18px', background: '#0B0F19', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
            >
              Close
            </button>
          </div>
        </div>
      </ModalPortal>
    </div>
  );
}

