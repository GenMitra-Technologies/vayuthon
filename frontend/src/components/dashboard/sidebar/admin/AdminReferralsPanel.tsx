import ActionDialog from '../../ActionDialog';
import ConfirmActionDialog from '../../ConfirmActionDialog';
import React, { useState, useEffect, useRef } from 'react';
import AdminReferralDetails from './AdminReferralDetails';
import { createPortal } from 'react-dom';
import ModalPortal from '../../ModalPortal';
import { formatEventTime } from '../../submission-window';
import { parseIstDateTimeLocal, toIstDateTimeLocal } from './ist-date-time';

interface AdminReferralsPanelProps {
  apiBase: string;
  token: string;
  initialTab?: 'ambassadors';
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
  status: 'pending' | 'approved' | 'rejected' | 'suspended' | 'disqualified';
  status_reason?: string | null;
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
  milestoneEvents?: Array<{ id: string; threshold: number; reachedAt: string; stillQualifies: boolean; noLongerQualifies: boolean; rewardLabel: string; rewardGiven: boolean; rewardGivenAt?: string | null; rewardGivenBy?: string | null; emailStatus: string }>;
}

type ReferralsTab = 'referrals' | 'ambassadors' | 'milestones' | 'exclusions';

export default function AdminReferralsPanel({ apiBase, token, initialTab }: AdminReferralsPanelProps) {
  const [activeTab, setActiveTab] = useState<ReferralsTab>(initialTab || 'referrals');
  const [overview, setOverview] = useState<any>(null);
  const [ambassadors, setAmbassadors] = useState<AmbassadorRecord[]>([]);
  const [exclusions, setExclusions] = useState<any[]>([]);
  const [milestoneFilter, setMilestoneFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadFailures, setLoadFailures] = useState<string[]>([]);
  const [ambassadorsLoaded, setAmbassadorsLoaded] = useState(false);
  const [exclusionsLoaded, setExclusionsLoaded] = useState(false);
  const latestLoad = useRef(0);
  const overviewUnavailable = loadFailures.includes('referral overview');
  const [savingConfig, setSavingConfig] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'suspended' | 'disqualified'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Settings State
  const [referralsEnabled, setReferralsEnabled] = useState(true);
  const [contestEndAt, setContestEndAt] = useState('');
  const savedContestEndAt = overview?.config?.referrals_contest_end_at ?? null;
  const [milestones, setMilestones] = useState<Array<{ threshold: number; reward_label: string }>>([5, 10, 20].map((threshold) => ({ threshold, reward_label: '' })));
  const [squadThreshold, setSquadThreshold] = useState(3);
  const [publicTopSquadsEnabled, setPublicTopSquadsEnabled] = useState(false);
  const [applicationAckEnabled, setApplicationAckEnabled] = useState(true);
  const [milestoneEmailsEnabled, setMilestoneEmailsEnabled] = useState(true);
  const [selfServiceResetEnabled, setSelfServiceResetEnabled] = useState(false);
  const [resetLink, setResetLink] = useState<{ name: string; url: string; generatedAt: string; generatedBy: string } | null>(null);
  const [action, setAction] = useState<
    | { kind: 'status'; ambassador: AmbassadorRecord; status: 'approved' | 'suspended' | 'disqualified' }
    | { kind: 'exclude'; squad: NonNullable<AmbassadorRecord['referredSquads']>[number] }
    | { kind: 'freeze' }
    | null
  >(null);
  const [actionReason, setActionReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const openAction = (next: NonNullable<typeof action>) => {
    setActionReason('');
    setActionError('');
    setAction(next);
  };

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
  const [ambassadorActionsMenu, setAmbassadorActionsMenu] = useState<{ id: string; top: number; left: number } | null>(null);

  useEffect(() => {
    if (!ambassadorActionsMenu) return;
    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && (target.closest('.ambassador-actions-trigger') || target.closest('.ambassador-actions-menu'))) return;
      setAmbassadorActionsMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setAmbassadorActionsMenu(null); };
    const closeOnScroll = () => setAmbassadorActionsMenu(null);
    document.addEventListener('pointerdown', closeFromOutside);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeOnScroll, true);
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [ambassadorActionsMenu]);

  const toggleAmbassadorActions = (event: React.MouseEvent<HTMLButtonElement>, amb: AmbassadorRecord) => {
    if (ambassadorActionsMenu?.id === amb.id) { setAmbassadorActionsMenu(null); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 174;
    const menuHeight = amb.status === 'approved' ? 190 : amb.status === 'pending' ? 106 : 64;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const top = rect.bottom + menuHeight + 8 <= window.innerHeight ? rect.bottom + 5 : Math.max(8, rect.top - menuHeight - 5);
    setAmbassadorActionsMenu({ id: amb.id, top, left });
  };

  useEffect(() => {
    setOverview(null);
    setAmbassadors([]);
    setExclusions([]);
    setAmbassadorsLoaded(false);
    setExclusionsLoaded(false);
    void loadData();
    return () => { latestLoad.current++; };
  }, [apiBase, token]);

  const loadData = async (clearMessage = true) => {
    if (!token) return;
    const requestId = ++latestLoad.current;
    setLoading(true);
    if (clearMessage) setMsg(null);

    const read = async (path: string) => {
      const res = await fetch(`${apiBase}/api/admin/referrals/${path}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('Referral read failed.');
      const data = await res.json();
      if (data?.success !== true) throw new Error('Referral response was not successful.');
      return data;
    };
    const [overviewResult, ambassadorResult, exclusionResult] = await Promise.allSettled([
      read('overview'), read('ambassadors'), read('exclusions'),
    ]);
    if (requestId !== latestLoad.current) return;

    const failures: string[] = [];
    if (overviewResult.status === 'fulfilled' && overviewResult.value.config) {
      const overData = overviewResult.value;
      setOverview(overData);
      setReferralsEnabled(overData.config.referrals_enabled !== false);
      setContestEndAt(toIstDateTimeLocal(overData.config.referrals_contest_end_at));
      if (Array.isArray(overData.config.referrals_milestone_thresholds)) setMilestones(overData.config.referrals_milestone_thresholds.map((item: any) => typeof item === 'number' ? { threshold: item, reward_label: '' } : { threshold: Number(item.threshold), reward_label: String(item.reward_label || '') }));
      setSquadThreshold(Number(overData.config.referrals_top_squad_threshold) || 3);
      setPublicTopSquadsEnabled(overData.config.public_top_referring_squads_enabled === true);
      setApplicationAckEnabled(overData.config.ambassador_application_ack_enabled !== false);
      setMilestoneEmailsEnabled(overData.config.ambassador_milestone_emails_enabled !== false);
      setSelfServiceResetEnabled(overData.config.ambassador_self_service_password_reset_enabled === true);
    } else failures.push('referral overview');

    if (ambassadorResult.status === 'fulfilled' && Array.isArray(ambassadorResult.value.ambassadors)) {
      setAmbassadors(ambassadorResult.value.ambassadors);
      setAmbassadorsLoaded(true);
    } else failures.push('ambassador records');

    if (exclusionResult.status === 'fulfilled' && Array.isArray(exclusionResult.value.exclusions)) {
      setExclusions(exclusionResult.value.exclusions);
      setExclusionsLoaded(true);
    } else failures.push('excluded referrals');

    setLoadFailures(failures);
    setLoading(false);
  };

  const handleSaveConfig = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (!overview?.config || savingConfig || loading || overviewUnavailable) return;
    setSavingConfig(true);
    setMsg(null);

    try {
      const cutoff = contestEndAt === toIstDateTimeLocal(savedContestEndAt)
        ? savedContestEndAt : parseIstDateTimeLocal(contestEndAt);
      if (contestEndAt && !cutoff) throw new Error('Enter a valid contest cutoff in India Standard Time (IST).');
      const parsedMilestones = milestones
        .map((item) => ({ threshold: Number(item.threshold), reward_label: item.reward_label.trim() }))
        .filter((item) => Number.isSafeInteger(item.threshold) && item.threshold > 0);
      if (!parsedMilestones.length || new Set(parsedMilestones.map((item) => item.threshold)).size !== parsedMilestones.length) throw new Error('Add at least one milestone and keep all thresholds unique positive integers.');

      const res = await fetch(`${apiBase}/api/admin/referrals/config`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          referrals_enabled: referralsEnabled,
          referrals_contest_end_at: cutoff,
          referrals_milestone_thresholds: parsedMilestones.length > 0 ? parsedMilestones : [5, 10, 20],
          referrals_top_squad_threshold: squadThreshold,
          public_top_referring_squads_enabled: publicTopSquadsEnabled,
          ambassador_application_ack_enabled: applicationAckEnabled,
          ambassador_milestone_emails_enabled: milestoneEmailsEnabled,
          ambassador_self_service_password_reset_enabled: selfServiceResetEnabled,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update configuration.');

      setMsg({ type: 'success', text: 'Referral configuration saved successfully.' });
      await loadData(false);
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
      setMsg({ type: 'success', text: `Ambassador approved with code ${data.ambassador?.referral_code}.${data.existingAuthUserLinked ? ' Existing Supabase account linked; its password was left unchanged. A one-time recovery/setup link was sent in the approval email.' : ' A one-time password setup link was sent in the approval email.'}` });
      loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: `Approval error: ${err.message}` });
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
      setMsg({ type: 'error', text: `Rejection error: ${err.message}` });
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
        setMsg({ type: 'success', text: `Email resent successfully to ${amb.email}!` });
        loadData();
      } else {
        setMsg({ type: 'error', text: `Resend failed: ${data.error || data.emailError || 'Delivery failed'}` });
        loadData();
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: `Failed to resend email: ${err.message}` });
    } finally {
      setResendingId(null);
    }
  };

  const handlePasswordReset = async (amb: AmbassadorRecord) => {
    const response = await fetch(`${apiBase}/api/admin/referrals/ambassadors/${amb.id}/reset-password`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` },
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Could not generate password reset link.');
    setResetLink({ name: amb.name, url: result.resetLink, generatedAt: result.generatedAt, generatedBy: result.generatedBy });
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
      setMsg({ type: 'error', text: `Export error: ${err.message}` });
    } finally {
      setExporting(false);
    }
  };

  const handleStatusAction = async (amb: AmbassadorRecord, action: 'suspended' | 'disqualified' | 'approved', reason: string) => {
    const response = await fetch(`${apiBase}/api/admin/referrals/ambassadors/${amb.id}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, notes: reason || undefined }),
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Could not update ambassador status.');
    setMsg({ type: 'success', text: `${amb.name} is now ${action}.` });
    await loadData(false);
  };

  const handleFreezeStandings = async () => {
    const response = await fetch(`${apiBase}/api/admin/referrals/freeze`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true }) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Could not freeze standings.');
    setMsg({ type: 'success', text: 'Final standings snapshot created. Earlier snapshots remain in history.' });
    await loadData(false);
  };

  const handleMilestoneExport = async () => {
    const response = await fetch(`${apiBase}/api/admin/referrals/milestones/export`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) { setMsg({ type: 'error', text: 'Milestone export failed.' }); return; }
    const url = URL.createObjectURL(await response.blob());
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'vayuthon_referral_milestones.csv'; anchor.click(); URL.revokeObjectURL(url);
  };

  const setRewardGiven = async (eventId: string, rewardGiven: boolean) => {
    const response = await fetch(`${apiBase}/api/admin/referrals/milestones/${eventId}/reward`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ rewardGiven }) });
    const data = await response.json();
    if (!response.ok || !data.success) { setMsg({ type: 'error', text: data.error || 'Could not update reward tracking.' }); return; }
    await loadData();
  };

  const resendMilestoneEmail = async (eventId: string) => {
    const response = await fetch(`${apiBase}/api/admin/referrals/milestones/${eventId}/resend`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    setMsg({ type: data.success ? 'success' : 'error', text: data.success ? 'Milestone email resent.' : data.error || 'Milestone email resend failed.' });
    await loadData();
  };

  const excludeReferral = async (squad: NonNullable<AmbassadorRecord['referredSquads']>[number], reason: string) => {
    const response = await fetch(`${apiBase}/api/admin/referrals/teams/${squad.id}/exclusion`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ excluded: true, reason }) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Could not exclude referral.');
    setShowSquadsModal(false); setMsg({ type: 'success', text: `${squad.teamName} excluded from referral counts.` }); await loadData(false);
  };

  const restoreExclusion = async (teamId: string) => {
    const response = await fetch(`${apiBase}/api/admin/referrals/teams/${teamId}/exclusion`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ excluded: false }) });
    const data = await response.json();
    if (!response.ok || !data.success) { setMsg({ type: 'error', text: data.error || 'Could not restore referral.' }); return; }
    setMsg({ type: 'success', text: 'Referral restored to eligible counts.' }); await loadData();
  };

  const requiresReason = action?.kind === 'exclude' || (action?.kind === 'status' && action.status !== 'approved');
  const submitAction = async () => {
    if (!action || actionBusy || (requiresReason && !actionReason.trim())) return;
    setActionBusy(true);
    setActionError('');
    try {
      if (action.kind === 'freeze') await handleFreezeStandings();
      if (action.kind === 'status') await handleStatusAction(action.ambassador, action.status, actionReason.trim());
      if (action.kind === 'exclude') await excludeReferral(action.squad, actionReason.trim());
      setAction(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not complete the action.');
    } finally {
      setActionBusy(false);
    }
  };

  const filteredAmbassadors = ambassadors.filter((amb) => {
    if (statusFilter !== 'all' && amb.status !== statusFilter) return false;
    if (milestoneFilter !== 'all' && !amb.milestoneEvents?.some((event) => event.threshold === Number(milestoneFilter))) return false;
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

  const pendingCount = ambassadors.filter((a) => a.status === 'pending').length;
  const allMilestoneEvents = ambassadors.flatMap((amb) =>
    (amb.milestoneEvents || []).map((event) => ({
      ...event,
      ambassadorName: amb.name,
      ambassadorType: amb.type,
    }))
  );

  const tabs: Array<{ id: ReferralsTab; label: string; count?: number; badge?: string }> = [
    { id: 'referrals', label: '🔗 Referrals & Rules', count: overview?.stats?.totalPaidSquadsReferred },
    { id: 'ambassadors', label: '🎓 Ambassadors & Pipeline', count: ambassadorsLoaded ? ambassadors.length : undefined, badge: pendingCount > 0 ? `${pendingCount} PENDING` : undefined },
    { id: 'milestones', label: '🏆 Milestones & Rewards', count: ambassadorsLoaded ? allMilestoneEvents.length : undefined },
    { id: 'exclusions', label: '🛡️ Excluded Referrals', count: exclusionsLoaded ? exclusions.length : undefined },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, currentIndex: number) => {
    let nextIndex = currentIndex;
    if (e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else {
      return;
    }
    e.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) {
      setActiveTab(nextTab.id);
      document.getElementById(`referrals-tab-${nextTab.id}`)?.focus();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', fontFamily: "'Inter', sans-serif" }}>
      {/* Notifications */}
      {loadFailures.length > 0 && <section className="admin-referral-details">
        <p role="alert">Couldn’t load {loadFailures.join(', ')}. Previously loaded information may be out of date.</p>
        <button type="button" className="btn-builder-white" disabled={loading} onClick={() => void loadData(false)}>Retry referral data</button>
      </section>}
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

      {resetLink && <section style={{ padding: 14, borderRadius: 10, border: '1px solid #FDBA74', background: '#FFF7ED' }}>
        <div style={{ fontWeight: 800, marginBottom: 6 }}>Password reset link for {resetLink.name}</div>
        <p style={{ margin: '0 0 8px', color: '#64748B', fontSize: 12 }}>Generated {new Date(resetLink.generatedAt).toLocaleString()} by {resetLink.generatedBy}. This link is shown once; copy it now and send it privately.</p>
        <div style={{ display: 'flex', gap: 8 }}><input readOnly value={resetLink.url} onFocus={(event) => event.currentTarget.select()} aria-label="One-time ambassador password reset link" style={{ minWidth: 0, flex: 1, padding: 8, border: '1px solid #CBD5E1', borderRadius: 6 }} /><button type="button" onClick={() => void navigator.clipboard.writeText(resetLink.url)} style={{ padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: 6, background: '#FFFFFF', fontWeight: 700, cursor: 'pointer' }}>Copy link</button><button type="button" onClick={() => setResetLink(null)} aria-label="Hide reset link" style={{ padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: 6, background: '#FFFFFF', cursor: 'pointer' }}>Hide</button></div>
      </section>}

      {/* Overview Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '12px' }}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('referrals')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('referrals'); } }}
          style={{ background: '#FFFFFF', border: activeTab === 'referrals' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: activeTab === 'referrals' ? '3px 3px 0 #0B0F19' : '2px 2px 0 #CBD5E1', cursor: 'pointer', transition: 'all 0.15s ease' }}
        >
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Paid Squad Referrals
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.stats?.totalPaidSquadsReferred ?? '—'}
          </div>
          <span style={{ fontSize: '11.5px', color: '#10B981', fontWeight: 600 }}>
            {overview?.stats?.totalAmbassadorReferrals ?? '—'} via Ambassadors &bull; {overview?.stats?.totalSquadReferrals ?? '—'} via Squads
          </span>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('ambassadors')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('ambassadors'); } }}
          style={{ background: '#FFFFFF', border: activeTab === 'ambassadors' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: activeTab === 'ambassadors' ? '3px 3px 0 #0B0F19' : '2px 2px 0 #CBD5E1', cursor: 'pointer', transition: 'all 0.15s ease' }}
        >
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Active Ambassadors
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.stats?.ambassadorsApproved ?? (ambassadorsLoaded ? ambassadors.filter(ambassador => ambassador.status === 'approved').length : '—')}
          </div>
          <span style={{ fontSize: '11.5px', color: '#475569' }}>
            Approved with active referral links
          </span>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('ambassadors')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('ambassadors'); } }}
          style={{ background: '#FFFFFF', border: activeTab === 'ambassadors' && pendingCount > 0 ? '1.5px solid #EA580C' : '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: '2px 2px 0 #CBD5E1', cursor: 'pointer', transition: 'all 0.15s ease' }}
        >
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Pending Applications
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#FF5500', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.stats?.ambassadorsPending ?? (ambassadorsLoaded ? pendingCount : '—')}
          </div>
          <span style={{ fontSize: '11.5px', color: '#C2410C' }}>
            Awaiting administrator review
          </span>
        </div>

        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '16px 20px', boxShadow: '2px 2px 0 #CBD5E1' }}>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748B', fontFamily: "'JetBrains Mono', monospace", textTransform: 'uppercase' }}>
            Suspicious Signals
          </span>
          <div style={{ fontSize: '28px', fontWeight: 800, color: (overview?.suspiciousFlags?.length ?? 0) > 0 ? '#DC2626' : '#10B981', fontFamily: "'Space Grotesk', sans-serif", margin: '4px 0' }}>
            {overview?.suspiciousFlags?.length ?? '—'}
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

      {/* Sub-tab navigation matching other admin panels */}
      <div
        className="dashboard-tab-row admin-referrals-tabs"
        role="tablist"
        aria-label="Referrals & Ambassadors sections"
        style={{
          borderBottom: '1px solid #E2E8F0',
          paddingBottom: '12px',
        }}
      >
        {tabs.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`referrals-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`referrals-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              style={{
                padding: '8px 16px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: '6px',
                border: isSelected ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                background: isSelected ? '#0B0F19' : '#FFFFFF',
                color: isSelected ? '#FFFFFF' : '#334155',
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
                    padding: '1px 6px',
                    borderRadius: '9999px',
                    background: isSelected ? '#FF5500' : '#F1F5F9',
                    color: isSelected ? '#FFFFFF' : '#475569',
                    fontWeight: 800,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  {tab.count}
                </span>
              )}
              {tab.badge && (
                <span
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    background: isSelected ? '#B91C1C' : '#FEF2F2',
                    color: isSelected ? '#FFFFFF' : '#DC2626',
                    border: isSelected ? '1px solid #991B1B' : '1px solid #FECACA',
                    fontWeight: 800,
                    fontFamily: "'JetBrains Mono', monospace",
                    textTransform: 'uppercase',
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: REFERRALS & CONTEST RULES */}
      {activeTab === 'referrals' && (
        <div id="referrals-panel-referrals" role="tabpanel" aria-labelledby="referrals-tab-referrals" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <AdminReferralDetails rows={overview?.paidReferrals} loading={loading} />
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

            <form onSubmit={handleSaveConfig} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '16px', alignItems: 'end' }}>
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
                <label htmlFor="referral-contest-cutoff" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>
                  CONTEST CUTOFF (PRIZE CUTOFF) · IST
                </label>
                <input
                  id="referral-contest-cutoff"
                  type="datetime-local"
                  disabled={savingConfig || loading || !overview?.config || overviewUnavailable}
                  value={contestEndAt}
                  onChange={(e) => setContestEndAt(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: '6px', fontSize: '12.5px' }}
                />
                <span style={{ fontSize: '11px', color: '#64748B' }}>Times are in India Standard Time (UTC+05:30). Referrals confirmed after the saved cutoff don’t count for prizes.</span>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>MILESTONES AND OPTIONAL REWARD LABELS</label>
                <div style={{ display: 'grid', gap: 8 }}>
                  {milestones.map((milestone, index) => <div key={index} style={{ display: 'grid', gridTemplateColumns: '120px minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
                    <label style={{ fontSize: 11, color: '#64748B' }}>Paid squads
                      <input type="number" min="1" step="1" value={milestone.threshold || ''} onChange={(event) => setMilestones((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, threshold: Number(event.target.value) } : row))} style={{ display: 'block', width: '100%', padding: '7px 8px', border: '1px solid #CBD5E1', borderRadius: 6 }} />
                    </label>
                    <label style={{ fontSize: 11, color: '#64748B' }}>Reward label (optional)
                      <input maxLength={160} value={milestone.reward_label} onChange={(event) => setMilestones((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, reward_label: event.target.value } : row))} placeholder="Leave blank to promise no reward" style={{ display: 'block', width: '100%', padding: '7px 8px', border: '1px solid #CBD5E1', borderRadius: 6 }} />
                    </label>
                    <button type="button" disabled={milestones.length <= 1} onClick={() => setMilestones((rows) => rows.filter((_, rowIndex) => rowIndex !== index))} style={{ padding: '7px 9px', border: '1px solid #CBD5E1', borderRadius: 6, background: '#FFFFFF', cursor: 'pointer' }} aria-label="Remove milestone">Remove</button>
                  </div>)}
                  <button type="button" onClick={() => setMilestones((rows) => [...rows, { threshold: 1, reward_label: '' }])} style={{ justifySelf: 'start', padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: 6, background: '#FFFFFF', cursor: 'pointer', fontWeight: 700 }}>+ Add milestone</button>
                </div>
                <span style={{ fontSize: '11px', color: '#64748B' }}>A blank reward label is a progress target only and is not promised in public copy or email.</span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px' }}>TOP REFERRER THRESHOLD</label>
                <input type="number" min="1" step="1" value={squadThreshold} onChange={(event) => setSquadThreshold(Number(event.target.value) || 1)} style={{ width: '100%', padding: '7px 10px', border: '1px solid #CBD5E1', borderRadius: 6 }} />
                <span style={{ fontSize: 11, color: '#64748B' }}>Paid referrals required for the squad badge.</span>
              </div>

              <div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                  <input type="checkbox" checked={publicTopSquadsEnabled} onChange={(event) => setPublicTopSquadsEnabled(event.target.checked)} />
                  Enable public Top Referring Squads list
                </label>
                <span style={{ display: 'block', fontSize: 11, color: '#64748B' }}>Squads can opt out. Existing squads default to hidden.</span>
              </div>

              <div style={{ gridColumn: '1 / -1', display: 'grid', gap: 8, padding: 12, border: '1px solid #E2E8F0', borderRadius: 8 }}>
                <strong style={{ fontSize: 12 }}>Ambassador email and access controls</strong>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}><input type="checkbox" checked={applicationAckEnabled} onChange={(event) => setApplicationAckEnabled(event.target.checked)} /> Send application acknowledgement emails</label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}><input type="checkbox" checked={milestoneEmailsEnabled} onChange={(event) => setMilestoneEmailsEnabled(event.target.checked)} /> Send automatic milestone emails</label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}><input type="checkbox" checked={selfServiceResetEnabled} onChange={(event) => setSelfServiceResetEnabled(event.target.checked)} /> Allow self-service ambassador password reset (limited to one email per hour)</label>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={savingConfig || loading || !overview?.config || overviewUnavailable}
                  className="btn-builder-orange"
                  style={{ padding: '8px 18px', fontSize: '13px', fontWeight: 700, cursor: 'pointer', border: 'none' }}
                >
                  {savingConfig ? 'Saving...' : 'Update Settings'}
                </button>
              </div>
            </form>

            {savedContestEndAt ? (
              <div style={{ marginTop: '14px', padding: '10px 14px', background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '8px', fontSize: '12.5px', color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>✓</span>
                <span><strong>Active Contest Cutoff:</strong> Referrals confirmed after <strong>{formatEventTime(savedContestEndAt)}</strong> will not count towards ambassador prize leaderboards or exports.</span>
              </div>
            ) : (
              <div style={{ marginTop: '14px', padding: '10px 14px', background: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: '8px', fontSize: '12.5px', color: '#92400E', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>⚠️</span>
                <span><strong>Warning: No Contest Cutoff Configured.</strong> All confirmed referrals indefinitely qualify for prizes and leaderboard standings. Set a contest cutoff before launching or concluding the campaign.</span>
              </div>
            )}
          </div>

          <section style={{ padding: 18, background: overview?.needsFinalSnapshot ? '#FFFBEB' : '#FFFFFF', border: `1px solid ${overview?.needsFinalSnapshot ? '#FCD34D' : '#CBD5E1'}`, borderRadius: 12 }}>
            {overview?.needsFinalSnapshot && <p role="alert" style={{ margin: '0 0 10px', color: '#92400E', fontWeight: 700 }}>The contest end date has passed and final standings have not been frozen.</p>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div><strong>Final standings</strong><div style={{ fontSize: 12, color: '#64748B', marginTop: 3 }}>{overview?.snapshotHistory?.length || 0} snapshot entries in history. Re-freezing preserves earlier snapshots.</div></div>
              <button type="button" disabled={loading || !overview?.config || overviewUnavailable} onClick={() => openAction({ kind: 'freeze' })} style={{ padding: '8px 12px', border: '1px solid #CBD5E1', borderRadius: 7, background: '#0B0F19', color: '#FFFFFF', fontWeight: 700, cursor: 'pointer' }}>{overview?.hasFinalSnapshot ? 'Freeze new snapshot' : 'Freeze final standings'}</button>
            </div>
          </section>

          {exclusions.length > 0 && (
            <div style={{ padding: '14px 18px', background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <strong style={{ color: '#991B1B', fontSize: '13px' }}>🛡️ {exclusions.length} Squad Referral{exclusions.length === 1 ? '' : 's'} Excluded from Attribution</strong>
                <div style={{ fontSize: '12px', color: '#B91C1C', marginTop: 2 }}>Excluded referrals do not count toward ambassador tallies or milestone prizes.</div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('exclusions')}
                style={{ padding: '6px 12px', background: '#FFFFFF', border: '1px solid #FCA5A5', borderRadius: 6, color: '#991B1B', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                View Excluded Referrals →
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AMBASSADORS & PIPELINE */}
      {activeTab === 'ambassadors' && (
        <div id="referrals-panel-ambassadors" role="tabpanel" aria-labelledby="referrals-tab-ambassadors">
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
                  onClick={() => void loadData()}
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
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {(['all', 'pending', 'approved', 'rejected', 'suspended', 'disqualified'] as const).map((tab) => (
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
              <select value={milestoneFilter} onChange={(event) => setMilestoneFilter(event.target.value)} aria-label="Filter by milestone reached" style={{ padding: '6px 10px', border: '1px solid #CBD5E1', borderRadius: 6, fontSize: 12.5 }}>
                <option value="all">All milestone statuses</option>
                {(overview?.config?.referrals_milestone_thresholds || []).map((milestone: any) => <option key={milestone.threshold ?? milestone} value={milestone.threshold ?? milestone}>{milestone.threshold ?? milestone} paid squads reached</option>)}
              </select>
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
                    <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAmbassadors.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>
                        {!ambassadorsLoaded ? (loading ? 'Loading ambassadors…' : 'Ambassador records are unavailable.') : 'No ambassador records matching filter.'}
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
                            <div className="admin-referral-count">
                              {amb.status === 'approved' ? <button type="button" className="btn-builder-white admin-referral-count-button"
                                aria-label={`View paid referrals for ${amb.name}: ${amb.paidCount}`}
                                onClick={() => { setSelectedAmbassador(amb); setShowSquadsModal(true); }}>
                                {amb.paidCount} paid {amb.paidCount === 1 ? 'squad' : 'squads'}
                              </button> : <span>{amb.paidCount} paid {amb.paidCount === 1 ? 'squad' : 'squads'}</span>}
                            </div>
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
                                {amb.email_error && (
                                  <span style={{ color: '#991B1B', fontSize: '11px', overflowWrap: 'anywhere' }}>{amb.email_error}</span>
                                )}
                                {['pending', 'approved', 'rejected'].includes(amb.status) && (
                                  <button
                                    type="button"
                                    disabled={resendingId === amb.id}
                                    onClick={() => handleResendEmail(amb)}
                                    style={{ fontSize: '10px', padding: '1px 6px', background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: '4px', color: '#B91C1C', cursor: 'pointer' }}
                                  >
                                    {resendingId === amb.id ? 'Sending...' : 'Resend'}
                                  </button>
                                )}
                              </div>
                            )}
                            {(!amb.email_status || amb.email_status === 'pending') && (
                              <span style={{ color: '#64748B', fontSize: '11px' }}>Pending</span>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px' }}>
                            {amb.referral_code ? (
                              <code style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: '4px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                {amb.referral_code}
                              </code>
                            ) : (
                              <span style={{ color: '#94A3B8' }}>Unassigned</span>
                            )}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', justifyContent: 'flex-end' }}>
                              {amb.status === 'rejected' ? <span style={{ color: '#94A3B8' }}>—</span> : <>
                              <button
                                type="button"
                                className="admin-user-more ambassador-actions-trigger"
                                aria-label={`Actions for ${amb.name}`}
                                aria-haspopup="menu"
                                aria-expanded={ambassadorActionsMenu?.id === amb.id}
                                aria-controls={`ambassador-actions-${amb.id}`}
                                onClick={(event) => toggleAmbassadorActions(event, amb)}
                              >
                                <span aria-hidden="true">⚙</span>
                              </button>
                              {ambassadorActionsMenu?.id === amb.id && createPortal(
                                <div id={`ambassador-actions-${amb.id}`} className="admin-user-role-menu ambassador-actions-menu" role="menu" aria-label={`Actions for ${amb.name}`} style={{ position: 'fixed', top: ambassadorActionsMenu.top, left: ambassadorActionsMenu.left }}>
                                  <div className="admin-user-role-menu-title">Ambassador actions</div>
                                  {amb.status === 'pending' && <>
                                    <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); setSelectedAmbassador(amb); setCustomCode(''); setApprovalNotes(''); setShowApprovalModal(true); }}><span>Approve</span><span aria-hidden="true">›</span></button>
                                    <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); setSelectedAmbassador(amb); setRejectNotes(''); setShowRejectModal(true); }}><span>Reject</span><span aria-hidden="true">›</span></button>
                                  </>}
                                  {amb.status === 'approved' && <>
                                    <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); setSelectedAmbassador(amb); setShowSquadsModal(true); }}><span>View Squads ({amb.paidCount})</span><span aria-hidden="true">›</span></button>
                                    <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); void handlePasswordReset(amb).catch((err) => setMsg({ type: 'error', text: err.message })); }}><span>Reset password</span><span aria-hidden="true">›</span></button>
                                    <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); openAction({ kind: 'status', ambassador: amb, status: 'suspended' }); }}><span>Suspend</span><span aria-hidden="true">›</span></button>
                                    <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); openAction({ kind: 'status', ambassador: amb, status: 'disqualified' }); }}><span>Disqualify</span><span aria-hidden="true">›</span></button>
                                  </>}
                                  {(amb.status === 'suspended' || amb.status === 'disqualified') && <button type="button" role="menuitem" onClick={() => { setAmbassadorActionsMenu(null); openAction({ kind: 'status', ambassador: amb, status: 'approved' }); }}><span>Reactivate</span><span aria-hidden="true">›</span></button>}
                                </div>,
                                document.body,
                              )}
                              </>}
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
        </div>
      )}

      {/* TAB 3: MILESTONES & REWARDS */}
      {activeTab === 'milestones' && (
        <div id="referrals-panel-milestones" role="tabpanel" aria-labelledby="referrals-tab-milestones">
          <section style={{ padding: 20, background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, boxShadow: '2px 2px 0 #0B0F19' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                  Milestone Events and Reward Fulfillment ({allMilestoneEvents.length})
                </h3>
                <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 3 }}>
                  Events remain in audit history when refunds cause a milestone to stop qualifying.
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleMilestoneExport()}
                className="btn-builder-white"
                style={{ padding: '7px 14px', fontSize: '12px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <span>📥</span>
                <span>Export Milestone CSV</span>
              </button>
            </div>

            {allMilestoneEvents.length === 0 ? (
              <div style={{ padding: '36px 20px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '8px', border: '1px dashed #CBD5E1' }}>
                <p style={{ margin: '0 0 6px', fontWeight: 700, color: '#334155' }}>No milestone reward events recorded yet.</p>
                <p style={{ margin: 0, fontSize: '12px' }}>When approved ambassadors achieve 5, 10, or 20 paid squad referrals, reached milestones appear here for reward tracking and fulfillment.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ textAlign: 'left', background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', color: '#475569', fontWeight: 700, textTransform: 'uppercase', fontSize: '11px' }}>
                      <th style={{ padding: 10 }}>Ambassador</th>
                      <th style={{ padding: 10 }}>Milestone</th>
                      <th style={{ padding: 10 }}>Reached</th>
                      <th style={{ padding: 10 }}>Qualification</th>
                      <th style={{ padding: 10 }}>Reward Given</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allMilestoneEvents.map((event) => (
                      <tr key={event.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                        <td style={{ padding: 10 }}>
                          <strong>{event.ambassadorName}</strong> <span style={{ color: '#64748B', fontSize: '11.5px' }}>({event.ambassadorType})</span>
                        </td>
                        <td style={{ padding: 10 }}>
                          <span style={{ fontWeight: 700 }}>{event.threshold} squads</span>
                          {event.rewardLabel && <span style={{ color: '#475569' }}> &bull; {event.rewardLabel}</span>}
                        </td>
                        <td style={{ padding: 10 }}>
                          <div>{new Date(event.reachedAt).toLocaleDateString('en-IN')}</div>
                          <span style={{ fontSize: '11px', color: event.emailStatus === 'failed' ? '#DC2626' : '#059669', fontWeight: 600 }}>email {event.emailStatus}</span>
                          {event.emailStatus === 'failed' && (
                            <button type="button" onClick={() => void resendMilestoneEmail(event.id)} style={{ display: 'inline-block', marginLeft: 6, padding: '2px 6px', border: '1px solid #FCA5A5', borderRadius: 4, color: '#991B1B', background: '#FEF2F2', fontSize: '11px', cursor: 'pointer' }}>Resend email</button>
                          )}
                        </td>
                        <td style={{ padding: 10, color: event.noLongerQualifies ? '#B91C1C' : '#047857', fontWeight: 700 }}>
                          {event.noLongerQualifies ? 'No longer qualifies' : 'Still qualifies'}
                        </td>
                        <td style={{ padding: 10 }}>
                          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                            <input type="checkbox" checked={event.rewardGiven} onChange={(change) => void setRewardGiven(event.id, change.target.checked)} />
                            <span>{event.rewardGiven ? `Given ${event.rewardGivenAt ? new Date(event.rewardGivenAt).toLocaleDateString('en-IN') : ''} by ${event.rewardGivenBy || 'admin'}` : 'Not given'}</span>
                          </label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: EXCLUDED REFERRALS */}
      {activeTab === 'exclusions' && (
        <div id="referrals-panel-exclusions" role="tabpanel" aria-labelledby="referrals-tab-exclusions">
          <section style={{ padding: 20, background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 14, boxShadow: '2px 2px 0 #0B0F19' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                  Excluded Squad Referrals ({exclusions.length})
                </h3>
                <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 3 }}>
                  Disqualified or excluded squad attributions. Excluded referrals do not count toward leaderboards or milestone prizes.
                </div>
              </div>
            </div>

            {exclusions.length === 0 ? (
              <div style={{ padding: '36px 20px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '8px', border: '1px dashed #CBD5E1' }}>
                <p style={{ margin: '0 0 6px', fontWeight: 700, color: '#334155' }}>No squad referrals currently excluded.</p>
                <p style={{ margin: 0, fontSize: '12px' }}>Referrals can be audited and excluded from attribution directly via any ambassador's "View Squads" modal in the Ambassadors tab.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ textAlign: 'left', background: '#FEF2F2', borderBottom: '1px solid #FECACA', color: '#991B1B', fontWeight: 700, textTransform: 'uppercase', fontSize: '11px' }}>
                      <th style={{ padding: 10 }}>Squad</th>
                      <th style={{ padding: 10 }}>Reason</th>
                      <th style={{ padding: 10 }}>Excluded By / At</th>
                      <th style={{ padding: 10, textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exclusions.map((record) => (
                      <tr key={record.id} style={{ borderBottom: '1px solid #FEE2E2' }}>
                        <td style={{ padding: 10 }}>
                          <strong>{record.teams?.team_name || record.team_id}</strong>
                          {record.teams?.public_id && <span style={{ color: '#64748B', display: 'block', fontSize: '11px' }}>{record.teams.public_id}</span>}
                        </td>
                        <td style={{ padding: 10, color: '#991B1B' }}>{record.reason}</td>
                        <td style={{ padding: 10, color: '#64748B', fontSize: '11.5px' }}>{record.excluded_by} &bull; {new Date(record.excluded_at).toLocaleString('en-IN')}</td>
                        <td style={{ padding: 10, textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={() => void restoreExclusion(record.team_id)}
                            style={{ padding: '5px 12px', border: '1px solid #CBD5E1', borderRadius: 6, background: '#FFFFFF', fontWeight: 700, fontSize: '11.5px', cursor: 'pointer' }}
                          >
                            Restore
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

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
            <div style={{ maxHeight: '350px', overflow: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                    <th style={{ padding: '8px 10px' }}>Squad Name</th>
                    <th style={{ padding: '8px 10px' }}>Captain</th>
                    <th style={{ padding: '8px 10px' }}>Status</th>
                    <th style={{ padding: '8px 10px' }}>Paid At</th>
                    <th style={{ padding: '8px 10px' }}>Admin</th>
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
                        {squad.paidAt ? formatEventTime(squad.paidAt) : '—'}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <button type="button" onClick={() => openAction({ kind: 'exclude', squad })} style={{ padding: '5px 8px', border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#991B1B', borderRadius: 6, fontSize: 11, cursor: 'pointer' }}>Exclude</button>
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
      {action && requiresReason && (
        <ActionDialog
          title={action.kind === 'exclude' ? `Exclude ${action.squad.teamName}?` : action.kind === 'status' ? `${action.status === 'suspended' ? 'Suspend' : 'Disqualify'} ${action.ambassador.name}?` : ''}
          busy={actionBusy}
          onClose={() => setAction(null)}
        >
          <form className="dashboard-form" onSubmit={(event) => { event.preventDefault(); void submitAction(); }}>
            <label className="dashboard-field">
              <span>Reason</span>
              <textarea className="dashboard-control dashboard-textarea" data-dialog-initial-focus required disabled={actionBusy}
                value={actionReason} onChange={(event) => setActionReason(event.target.value)} />
            </label>
            {actionError && <p className="dashboard-alert" role="alert">{actionError}</p>}
            <div className="dashboard-form-actions">
              <button type="button" className="btn-builder-white" disabled={actionBusy} onClick={() => setAction(null)}>Cancel</button>
              <button type="submit" className="dashboard-danger-button" disabled={actionBusy || !actionReason.trim()}>
                {actionBusy ? 'Saving…' : 'Confirm'}
              </button>
            </div>
          </form>
        </ActionDialog>
      )}
      {action && !requiresReason && (
        <ConfirmActionDialog
          title={action.kind === 'status' ? `Reactivate ${action.ambassador.name}?` : 'Freeze ambassador standings?'}
          description={action.kind === 'status' ? 'A fresh private dashboard link will be sent.' : 'This creates an immutable snapshot. Earlier snapshots remain in history and the new snapshot is published after the contest ends.'}
          confirmLabel={action.kind === 'status' ? 'Reactivate' : 'Freeze standings'}
          busy={actionBusy}
          error={actionError}
          onClose={() => setAction(null)}
          onConfirm={() => void submitAction()}
        />
      )}
    </div>
  );
}

