import React, { useState, useEffect } from 'react';
import AdminCollegeRequests from './AdminCollegeRequests';

interface College {
  id: string;
  name: string;
  city?: string;
  state?: string;
  studentStrength?: number;
  sizeCategory?: 'large' | 'small';
  status: 'approved' | 'pending';
  partnerStatus?: 'interested' | 'onboarding' | 'confirmed' | 'declined';
  principalName?: string;
  principalDesignation?: string;
  coordinatorName?: string;
  coordinatorEmail?: string;
  coordinatorPhone?: string;
  logoConsent?: boolean;
  circularIssued?: boolean;
  kitSent?: boolean;
  coordinatorAccessToken?: string;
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
  publicDisplayMode?: 'recognition' | 'full_ranking';
  publicDisplayLabel?: string;
  showRankNumbersInTop10?: boolean;
  spotlightCollegeId?: string | null;
  spotlightHeadline?: string | null;
  spotlightText?: string | null;
  spotlightImageUrl?: string | null;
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
  const [activeTab, setActiveTab] = useState<
    'colleges' | 'pipeline' | 'requests' | 'awards' | 'internal_rankings' | 'registrations' | 'config' | 'audit'
  >('colleges');
  const [contactRequestsCount, setContactRequestsCount] = useState<number>(0);
  const [colleges, setColleges] = useState<College[]>([]);
  const [collegeFilter, setCollegeFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegePage, setCollegePage] = useState(1);
  const [pipelinePage, setPipelinePage] = useState(1);
  const [analyticsPage, setAnalyticsPage] = useState(1);
  const [registrationsPage, setRegistrationsPage] = useState(1);
  const PAGE_SIZE = 10;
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
    publicDisplayMode: 'recognition',
    publicDisplayLabel: 'Campus Spotlight',
    showRankNumbersInTop10: true,
  });

  // Helpdesk Contacts Config state
  const [helpdeskConfig, setHelpdeskConfig] = useState<any>({
    status: 'will_be_added_soon',
    is_published: false,
    message: 'Verified institutional convener desk contacts will be announced soon upon final committee appointment.',
    convenor_name: '',
    convenor_title: '',
    host_email: '',
    host_phone: '',
    organizer: 'GenMitra Innovations LLP',
    organizer_email: 'vayuthon@genmitra.com',
    organizer_phone: '',
  });

  // Awards state
  const [awardCategories, setAwardCategories] = useState<any[]>([]);
  const [awardsList, setAwardsList] = useState<any[]>([]);
  const [awardsCoverage, setAwardsCoverage] = useState<{ total_colleges: number; covered_colleges: any[]; uncovered_colleges: any[] }>({
    total_colleges: 0,
    covered_colleges: [],
    uncovered_colleges: [],
  });
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedAwardCatId, setSelectedAwardCatId] = useState('');
  const [selectedAwardCollegeId, setSelectedAwardCollegeId] = useState('');
  const [awardNote, setAwardNote] = useState('');

  // Internal Rankings state
  const [internalRankings, setInternalRankings] = useState<any[]>([]);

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

  const fetchCredibility = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/credibility`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.credibility?.verified_contacts) {
          setHelpdeskConfig(data.credibility.verified_contacts);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAwardsData = async () => {
    try {
      const [catRes, awRes, covRes] = await Promise.all([
        fetch(`${apiBase}/api/admin/awards/categories`, { headers: authHeaders }),
        fetch(`${apiBase}/api/admin/awards`, { headers: authHeaders }),
        fetch(`${apiBase}/api/admin/awards/coverage`, { headers: authHeaders }),
      ]);
      if (catRes.ok) {
        const d = await catRes.json();
        if (d.success) setAwardCategories(d.categories || []);
      }
      if (awRes.ok) {
        const d = await awRes.json();
        if (d.success) setAwardsList(d.awards || []);
      }
      if (covRes.ok) {
        const d = await covRes.json();
        if (d.success && d.coverage) {
          const cov = d.coverage;
          setAwardsCoverage({
            total_colleges: cov.total_colleges ?? cov.totalCount ?? 0,
            covered_colleges: cov.covered_colleges ?? cov.coveredColleges ?? [],
            uncovered_colleges: cov.uncovered_colleges ?? cov.uncoveredColleges ?? [],
          });
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchInternalRankings = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/leaderboard/internal`, { headers: authHeaders });
      if (res.ok) {
        const d = await res.json();
        if (d.success) setInternalRankings(d.rankings || []);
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

  const fetchContactRequestsCount = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/college-contact-requests`, { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.requests)) {
          const pending = data.requests.filter((r: any) => r.status === 'pending').length;
          setContactRequestsCount(pending);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchContactRequestsCount();
  }, []);

  useEffect(() => {
    if (activeTab === 'colleges' || activeTab === 'pipeline') fetchColleges();
    if (activeTab === 'requests') fetchContactRequestsCount();
    if (activeTab === 'awards') fetchAwardsData();
    if (activeTab === 'internal_rankings') fetchInternalRankings();
    if (activeTab === 'config') {
      fetchConfig();
      fetchCredibility();
    }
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

  const handleUpdatePartnerStatus = async (collegeId: string, partnerStatus: string) => {
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/${collegeId}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ partnerStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Updated partner status to ${partnerStatus}!` });
        fetchColleges();
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleToggleKitSent = async (college: College) => {
    try {
      const res = await fetch(`${apiBase}/api/admin/colleges/${college.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ kitSent: !college.kitSent }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: `Toggled kit sent status for ${college.name}!` });
        fetchColleges();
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
          partnerStatus: editingCollege.partnerStatus,
          principalName: editingCollege.principalName,
          coordinatorName: editingCollege.coordinatorName,
          coordinatorEmail: editingCollege.coordinatorEmail,
          coordinatorPhone: editingCollege.coordinatorPhone,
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

  const handleCalculateAutoAwards = async () => {
    try {
      const res = await fetch(`${apiBase}/api/admin/awards/calculate-auto`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({
          type: 'success',
          text: `Auto awards calculated! Identified leaders across ${data.results?.length || 0} categories.`,
        });
        fetchAwardsData();
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handleAssignAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAwardCatId || !selectedAwardCollegeId) {
      setStatusMsg({ type: 'error', text: 'Select both award category and college' });
      return;
    }
    try {
      const res = await fetch(`${apiBase}/api/admin/awards/assign`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          category_id: selectedAwardCatId,
          college_id: selectedAwardCollegeId,
          note: awardNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: 'Award successfully assigned!' });
        setShowAssignModal(false);
        setAwardNote('');
        fetchAwardsData();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Assign failed' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err.message });
    }
  };

  const handlePublishAwards = async () => {
    if (!confirm('Publish all assigned awards to the public awards page?')) return;
    try {
      const res = await fetch(`${apiBase}/api/admin/awards/publish`, {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({ type: 'success', text: 'Awards published to public page!' });
        fetchAwardsData();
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

  const handleSaveHelpdesk = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${apiBase}/api/admin/credibility/verified_contacts`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ content: helpdeskConfig }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusMsg({
          type: 'success',
          text: helpdeskConfig.is_published
            ? 'Verified convener helpdesk contacts published to event credibility page!'
            : 'Helpdesk contacts saved in "Will be added soon" mode (safe).',
        });
        fetchCredibility();
      } else {
        setStatusMsg({ type: 'error', text: data.error || 'Failed to update helpdesk settings' });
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

  const totalCollegePages = Math.max(1, Math.ceil(filteredColleges.length / PAGE_SIZE));
  const currentCollegePage = Math.min(collegePage, totalCollegePages);
  const paginatedColleges = filteredColleges.slice(
    (currentCollegePage - 1) * PAGE_SIZE,
    currentCollegePage * PAGE_SIZE
  );

  const totalPipelinePages = Math.max(1, Math.ceil(colleges.length / PAGE_SIZE));
  const currentPipelinePage = Math.min(pipelinePage, totalPipelinePages);
  const paginatedPipeline = colleges.slice(
    (currentPipelinePage - 1) * PAGE_SIZE,
    currentPipelinePage * PAGE_SIZE
  );

  const totalAnalyticsPages = Math.max(1, Math.ceil(internalRankings.length / PAGE_SIZE));
  const currentAnalyticsPage = Math.min(analyticsPage, totalAnalyticsPages);
  const paginatedAnalytics = internalRankings.slice(
    (currentAnalyticsPage - 1) * PAGE_SIZE,
    currentAnalyticsPage * PAGE_SIZE
  );

  const totalRegistrationsPages = Math.max(1, Math.ceil(participants.length / PAGE_SIZE));
  const currentRegistrationsPage = Math.min(registrationsPage, totalRegistrationsPages);
  const paginatedParticipants = participants.slice(
    (currentRegistrationsPage - 1) * PAGE_SIZE,
    currentRegistrationsPage * PAGE_SIZE
  );

  const renderPagination = (
    current: number,
    total: number,
    count: number,
    label: string,
    onPage: (p: number) => void
  ) => {
    if (count === 0) return null;
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: '16px',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ fontSize: '12.5px', color: '#64748B', fontWeight: 600 }}>
          Showing {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, count)} of {count} {label}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            disabled={current <= 1}
            onClick={() => onPage(Math.max(1, current - 1))}
            className="btn-builder-white"
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              cursor: current <= 1 ? 'not-allowed' : 'pointer',
              opacity: current <= 1 ? 0.5 : 1,
              fontWeight: 700,
            }}
          >
            ← Previous
          </button>
          <span style={{ fontSize: '12px', fontWeight: 700, padding: '0 6px', color: '#0B0F19' }}>
            Page {current} of {total}
          </span>
          <button
            type="button"
            disabled={current >= total}
            onClick={() => onPage(Math.min(total, current + 1))}
            className="btn-builder-white"
            style={{
              padding: '6px 12px',
              fontSize: '12px',
              cursor: current >= total ? 'not-allowed' : 'pointer',
              opacity: current >= total ? 0.5 : 1,
              fontWeight: 700,
            }}
          >
            Next →
          </button>
        </div>
      </div>
    );
  };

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

      {/* Mode Banner Indicator */}
      <div
        style={{
          background: config.publicDisplayMode === 'recognition' ? '#EEF2FF' : '#FEF3C7',
          border: `1.5px solid ${config.publicDisplayMode === 'recognition' ? '#C7D2FE' : '#FDE68A'}`,
          borderRadius: '10px',
          padding: '12px 16px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '18px' }}>{config.publicDisplayMode === 'recognition' ? '🛡️' : '⚔️'}</span>
          <div>
            <strong style={{ fontSize: '13px', color: '#0B0F19' }}>
              Public Display Mode: {config.publicDisplayMode === 'recognition' ? 'Partner Recognition (Top 10 Spotlight + Wall)' : 'Full Competitive Ranking'}
            </strong>
            <div style={{ fontSize: '11.5px', color: '#475569' }}>
              {config.publicDisplayMode === 'recognition'
                ? 'Safe mode active: Non-top-10 ranks hidden; no loser comparisons; partner wall active.'
                : 'Warning: Public users can see full ranks and lower-tier standings.'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('config')}
          style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', padding: '6px 12px', borderRadius: '6px', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
        >
          ⚙️ Change Mode
        </button>
      </div>

      {/* Sub-tab navigation */}
      <div className="dashboard-tab-row admin-leaderboard-tabs" role="tablist" aria-label="Leaderboard sections" style={{ marginBottom: '22px', borderBottom: '1px solid #E2E8F0', paddingBottom: '12px' }}>
        {[
          { id: 'colleges', label: '🏛️ Colleges Directory', count: colleges.length },
          { id: 'pipeline', label: '🤝 Partner Pipeline' },
          { id: 'requests', label: '📬 College Contact & SPOC Change Requests', count: contactRequestsCount },
          { id: 'awards', label: '🏆 Awards & 100% Coverage', count: awardsList.length },
          { id: 'internal_rankings', label: '🔒 Internal Analytics' },
          { id: 'registrations', label: '🛡️ Anti-Fraud & Registrations', count: participants.length },
          { id: 'config', label: '⚙️ Settings & Spotlight' },
          { id: 'audit', label: '📜 Audit Log', count: auditLogs.length },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            style={{
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: 700,
              borderRadius: '6px',
              border: activeTab === tab.id ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
              background: activeTab === tab.id ? '#0B0F19' : '#FFFFFF',
              color: activeTab === tab.id ? '#FFFFFF' : '#334155',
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
                  background: activeTab === tab.id ? '#FF5500' : '#F1F5F9',
                  color: activeTab === tab.id ? '#FFFFFF' : '#475569',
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              {(['all', 'approved', 'pending'] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => {
                    setCollegeFilter(filter);
                    setCollegePage(1);
                  }}
                  style={{
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 700,
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    background: collegeFilter === filter ? '#0B0F19' : '#FFFFFF',
                    color: collegeFilter === filter ? '#FFFFFF' : '#0B0F19',
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                  }}
                >
                  {filter}
                </button>
              ))}
            </div>

            <div style={{ minWidth: '240px' }}>
              <input
                type="text"
                placeholder="Search colleges..."
                value={collegeSearch}
                onChange={(e) => {
                  setCollegeSearch(e.target.value);
                  setCollegePage(1);
                }}
                className="form-input"
                style={{ width: '100%', padding: '6px 10px', fontSize: '13px' }}
              />
            </div>
          </div>

          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px' }}>COLLEGE NAME</th>
                  <th style={{ padding: '10px 14px' }}>LOCATION</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>SIZE</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>STATUS</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredColleges.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '36px 14px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                      No colleges found matching "{collegeFilter}"{collegeSearch.trim() ? ` with "${collegeSearch.trim()}"` : ''}.
                    </td>
                  </tr>
                ) : (
                  paginatedColleges.map((col) => (
                    <tr key={col.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '13px' }}>
                      <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0B0F19' }}>{col.name}</td>
                      <td style={{ padding: '12px 14px', color: '#64748B' }}>{[col.city, col.state].filter(Boolean).join(', ') || '—'}</td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>{col.sizeCategory?.toUpperCase() || '—'}</td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                        <span
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: col.status === 'approved' ? '#ECFDF5' : '#FEF3C7',
                            color: col.status === 'approved' ? '#047857' : '#B45309',
                          }}
                        >
                          {col.status.toUpperCase()}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        {col.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleApproveCollege(col)}
                            className="btn-builder-orange"
                            style={{ fontSize: '11px', padding: '4px 8px', marginRight: '6px', cursor: 'pointer' }}
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingCollege(col)}
                          className="btn-builder-white"
                          style={{ fontSize: '11px', padding: '4px 8px', cursor: 'pointer' }}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {renderPagination(currentCollegePage, totalCollegePages, filteredColleges.length, 'colleges', setCollegePage)}
        </div>
      )}

      {/* Tab 2: Partner Pipeline */}
      {activeTab === 'pipeline' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 800 }}>Institutional Partner Pipeline</h3>
              <div style={{ fontSize: '12px', color: '#64748B' }}>
                Track onboarding status, Institution SPOCs, OD circular releases, and kit dispatches.
              </div>
            </div>
            <a
              href={`${apiBase}/api/admin/leaderboard/pipeline`}
              target="_blank"
              rel="noreferrer"
              className="btn-builder-white"
              style={{ fontSize: '12px', padding: '6px 12px', textDecoration: 'none' }}
            >
              📥 Export Pipeline JSON
            </a>
          </div>

          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '850px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px' }}>COLLEGE</th>
                  <th style={{ padding: '10px 14px' }}>PARTNER STATUS</th>
                  <th style={{ padding: '10px 14px' }}>SPOC & PRINCIPAL</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>CIRCULAR</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>KIT SENT</th>
                  <th style={{ padding: '10px 14px', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {colleges.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '36px 14px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                      No colleges in partner pipeline.
                    </td>
                  </tr>
                ) : (
                  paginatedPipeline.map((col) => (
                    <tr key={col.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '12.5px' }}>
                      <td style={{ padding: '12px 14px' }}>
                        <strong style={{ color: '#0B0F19' }}>{col.name}</strong>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>{[col.city, col.state].filter(Boolean).join(', ')}</div>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <select
                          value={col.partnerStatus || 'interested'}
                          onChange={(e) => handleUpdatePartnerStatus(col.id, e.target.value)}
                          style={{ fontSize: '11.5px', padding: '4px 6px', borderRadius: '4px', border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                        >
                          <option value="interested">Interested</option>
                          <option value="onboarding">Onboarding</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="declined">Declined</option>
                        </select>
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ fontWeight: 600, color: '#0B0F19' }}>{col.coordinatorName || '—'}</div>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>
                          {col.coordinatorEmail} {col.coordinatorPhone && `• ${col.coordinatorPhone}`}
                        </div>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                        <span style={{ fontSize: '11px', fontWeight: 800, color: col.circularIssued ? '#047857' : '#94A3B8' }}>
                          {col.circularIssued ? '✓ Issued' : 'Pending'}
                        </span>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleKitSent(col)}
                          style={{
                            fontSize: '11px',
                            padding: '3px 8px',
                            borderRadius: '4px',
                            border: '1px solid #CBD5E1',
                            background: col.kitSent ? '#ECFDF5' : '#FFFFFF',
                            color: col.kitSent ? '#047857' : '#475569',
                            cursor: 'pointer',
                          }}
                        >
                          {col.kitSent ? '✓ Sent' : 'Mark Sent'}
                        </button>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        {col.coordinatorEmail ? (
                          <button
                            type="button"
                            onClick={() => {
                              const origin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com';
                              navigator.clipboard.writeText(`${origin}/college-portal`);
                              setStatusMsg({ type: 'success', text: `Copied portal sign-in link for ${col.name}!` });
                            }}
                            className="btn-builder-white"
                            style={{ fontSize: '11px', padding: '4px 8px', cursor: 'pointer' }}
                          >
                            📋 Copy Portal Link
                          </button>
                        ) : (
                          <span style={{ fontSize: '11px', color: '#94A3B8' }}>No SPOC email</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {renderPagination(currentPipelinePage, totalPipelinePages, colleges.length, 'pipeline colleges', setPipelinePage)}
        </div>
      )}

      {/* Tab: College Contact & SPOC Change Requests */}
      {activeTab === 'requests' && (
        <AdminCollegeRequests
          token={token}
          apiBase={apiBase}
          onPendingCountChange={(count) => setContactRequestsCount(count)}
        />
      )}

      {/* Tab 3: Awards Manager & Coverage Matrix */}
      {activeTab === 'awards' && (
        <div>
          {/* Coverage Indicator */}
          {(() => {
            const uncoveredCount = awardsCoverage?.uncovered_colleges?.length ?? 0;
            const coveredCount = awardsCoverage?.covered_colleges?.length ?? 0;
            const totalColleges = awardsCoverage?.total_colleges ?? 0;
            const is100Percent = uncoveredCount === 0;

            return (
              <div
                style={{
                  background: is100Percent ? '#ECFDF5' : '#FFFBEB',
                  border: `2px solid ${is100Percent ? '#A7F3D0' : '#FDE68A'}`,
                  borderRadius: '12px',
                  padding: '18px 20px',
                  marginBottom: '20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '20px' }}>{is100Percent ? '🎉' : '⚠️'}</span>
                    <strong style={{ fontSize: '15px', color: '#0B0F19' }}>
                      Awards Coverage: {coveredCount} / {totalColleges} Partner Colleges Covered
                    </strong>
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                    {is100Percent
                      ? '100% Verified Coverage: Every approved partner college has at least one award recognition!'
                      : `${uncoveredCount} partner colleges currently have 0 awards. Use manual assignment to ensure every college wins something.`}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleCalculateAutoAwards}
                    className="btn-builder-white"
                    style={{ fontSize: '12px', padding: '8px 14px', cursor: 'pointer' }}
                  >
                    ⚡ Compute Auto Awards
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAssignModal(true)}
                    className="btn-builder-orange"
                    style={{ fontSize: '12px', padding: '8px 14px', cursor: 'pointer' }}
                  >
                    + Assign Award
                  </button>
                  <button
                    type="button"
                    onClick={handlePublishAwards}
                    className="btn-builder-white"
                    style={{ fontSize: '12px', padding: '8px 14px', cursor: 'pointer' }}
                  >
                    📢 Publish to Public Page
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Assigned Awards Table */}
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px' }}>AWARD CATEGORY</th>
                  <th style={{ padding: '10px 14px' }}>RECOGNIZED COLLEGE</th>
                  <th style={{ padding: '10px 14px' }}>CITATION / NOTE</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {awardsList.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>
                      No awards assigned yet. Click "Compute Auto Awards" or "Assign Award".
                    </td>
                  </tr>
                ) : (
                  awardsList.map((aw) => (
                    <tr key={aw.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '12.5px' }}>
                      <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0B0F19' }}>{aw.category_name}</td>
                      <td style={{ padding: '12px 14px', fontWeight: 600, color: '#4F46E5' }}>{aw.college_name}</td>
                      <td style={{ padding: '12px 14px', color: '#475569' }}>{aw.note || '—'}</td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                        <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', background: aw.published ? '#ECFDF5' : '#FEF3C7', color: aw.published ? '#047857' : '#B45309' }}>
                          {aw.published ? 'PUBLISHED' : 'DRAFT'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Assign Modal */}
          {showAssignModal && (
            <div style={{ position: 'fixed', inset: 0, background: 'rgba(11, 15, 25, 0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
              <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '14px', boxShadow: '6px 6px 0 #0B0F19', maxWidth: '480px', width: '100%', padding: '24px' }}>
                <h3 style={{ margin: '0 0 12px', fontSize: '17px', fontWeight: 800 }}>Assign Award Commendation</h3>
                <form onSubmit={handleAssignAward} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Award Category</label>
                    <select
                      value={selectedAwardCatId}
                      onChange={(e) => setSelectedAwardCatId(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                      required
                    >
                      <option value="">Select Category...</option>
                      {awardCategories.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Recipient College</label>
                    <select
                      value={selectedAwardCollegeId}
                      onChange={(e) => setSelectedAwardCollegeId(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                      required
                    >
                      <option value="">Select College...</option>
                      {colleges.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>Citation / Commendation Note</label>
                    <input
                      maxLength={500}
                      type="text"
                      placeholder="e.g. Recognized for outstanding grassroots student builder engagement"
                      value={awardNote}
                      onChange={(e) => setAwardNote(e.target.value)}
                      className="form-input"
                      style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                    />
                  </div>

                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '10px' }}>
                    <button
                      type="button"
                      onClick={() => setShowAssignModal(false)}
                      className="btn-builder-white"
                      style={{ padding: '8px 14px', fontSize: '12px' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn-builder-orange"
                      style={{ padding: '8px 14px', fontSize: '12px' }}
                    >
                      Confirm Award
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Internal Analytics (Confidential) */}
      {activeTab === 'internal_rankings' && (
        <div>
          <div style={{ background: '#FFF1EB', border: '1.5px solid #FFD9CC', padding: '12px 16px', borderRadius: '8px', marginBottom: '16px' }}>
            <strong style={{ color: '#9A3412', fontSize: '13px' }}>
              🔒 CONFIDENTIAL: INTERNAL ADMIN REFERENCE ONLY
            </strong>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#7C2D12' }}>
              These rankings are computed for internal organizer operations. In Partner Recognition mode, numbers below the Top 10 are strictly restricted from all public interfaces.
            </p>
          </div>

          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px', width: '70px' }}>INT RANK</th>
                  <th style={{ padding: '10px 14px' }}>COLLEGE</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>BUILDERS</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>PER CAPITA</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>SCORE</th>
                </tr>
              </thead>
              <tbody>
                {internalRankings.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: '36px 14px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                      No internal ranking records calculated yet.
                    </td>
                  </tr>
                ) : (
                  paginatedAnalytics.map((r) => (
                    <tr key={r.collegeId} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '13px' }}>
                      <td style={{ padding: '12px 14px', fontWeight: 800 }}>#{r.rank}</td>
                      <td style={{ padding: '12px 14px', fontWeight: 700, color: '#0B0F19' }}>
                        {r.collegeName}
                        <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>{[r.city, r.state].filter(Boolean).join(', ')}</span>
                      </td>
                      <td style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 600, color: '#059669' }}>{r.verifiedCount}</td>
                      <td style={{ padding: '12px 14px', textAlign: 'center' }}>{r.perCapita !== undefined ? r.perCapita.toFixed(2) : '—'}</td>
                      <td style={{ padding: '12px 14px', textAlign: 'center', fontWeight: 800, color: '#FF5500' }}>{r.score}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {renderPagination(currentAnalyticsPage, totalAnalyticsPages, internalRankings.length, 'ranked colleges', setAnalyticsPage)}
        </div>
      )}

      {/* Tab 5: Anti-Fraud & Registrations */}
      {activeTab === 'registrations' && (
        <div>
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                  <th style={{ padding: '10px 14px' }}>PARTICIPANT</th>
                  <th style={{ padding: '10px 14px' }}>COLLEGE</th>
                  <th style={{ padding: '10px 14px' }}>TEAM</th>
                  <th style={{ padding: '10px 14px', textAlign: 'center' }}>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {participants.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: '36px 14px', textAlign: 'center', color: '#64748B', fontSize: '13px' }}>
                      No participants found.
                    </td>
                  </tr>
                ) : (
                  paginatedParticipants.map((p) => (
                    <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '12.5px' }}>
                      <td style={{ padding: '10px 14px' }}>
                        <strong>{p.name}</strong>
                        <div style={{ fontSize: '11px', color: '#64748B' }}>{p.email}</div>
                      </td>
                      <td style={{ padding: '10px 14px', color: '#334155' }}>{p.college || '—'}</td>
                      <td style={{ padding: '10px 14px', color: '#64748B' }}>{p.teamName || '—'}</td>
                      <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                        <span style={{ fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', background: '#ECFDF5', color: '#047857' }}>
                          {(p.verification_status || 'verified').toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {renderPagination(currentRegistrationsPage, totalRegistrationsPages, participants.length, 'participants', setRegistrationsPage)}
        </div>
      )}

      {/* Tab 6: Config & Spotlight Settings */}
      {activeTab === 'config' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '24px' }}>
          {/* Recognition Mode & Spotlight Controls */}
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '24px', boxShadow: '4px 4px 0 #0B0F19' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 800 }}>Recognition & Display Mode</h3>
            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                  PUBLIC DISPLAY MODE
                </label>
                <select
                  value={config.publicDisplayMode || 'recognition'}
                  onChange={(e) => setConfig({ ...config, publicDisplayMode: e.target.value as any })}
                  className="form-input"
                  style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                >
                  <option value="recognition">Partner Recognition (Top 10 Spotlight + Equal Wall)</option>
                  <option value="full_ranking">Full Public Ranking (Old Competitive Mode)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                  PUBLIC SECTION LABEL
                </label>
                <input
                  type="text"
                  value={config.publicDisplayLabel || 'Campus Spotlight'}
                  onChange={(e) => setConfig({ ...config, publicDisplayLabel: e.target.value })}
                  className="form-input"
                  style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                />
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '12.5px' }}>
                  <input
                    type="checkbox"
                    checked={config.showRankNumbersInTop10 !== false}
                    onChange={(e) => setConfig({ ...config, showRankNumbersInTop10: e.target.checked })}
                  />
                  <strong>Show rank numbers (#1–#10) in Top 10 spotlight</strong>
                </label>
              </div>

              <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px', marginTop: '4px' }}>
                <h4 style={{ margin: '0 0 10px', fontSize: '13px', fontWeight: 800 }}>Featured College of the Week</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <select
                    value={config.spotlightCollegeId || ''}
                    onChange={(e) => setConfig({ ...config, spotlightCollegeId: e.target.value || null })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  >
                    <option value="">None Selected</option>
                    {colleges.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>

                  <input
                    type="text"
                    placeholder="Spotlight Headline (e.g. Innovator Campus of the Week)"
                    value={config.spotlightHeadline || ''}
                    onChange={(e) => setConfig({ ...config, spotlightHeadline: e.target.value })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px' }}
                  />

                  <textarea
                    rows={2}
                    placeholder="Short description highlighting their active innovation clubs..."
                    value={config.spotlightText || ''}
                    onChange={(e) => setConfig({ ...config, spotlightText: e.target.value })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12px' }}
                  />
                </div>
              </div>

              <button type="submit" className="btn-builder-orange" style={{ width: '100%', padding: '10px', fontSize: '13px', cursor: 'pointer' }}>
                Save Recognition Configuration
              </button>
            </form>
          </div>

          {/* Scoring Formula Card */}
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '24px', boxShadow: '4px 4px 0 #0B0F19' }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 800 }}>Point Formula & Thresholds</h3>
            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                  LARGE COLLEGE THRESHOLD (STUDENTS)
                </label>
                <input
                  type="number"
                  value={config.sizeThreshold}
                  onChange={(e) => setConfig({ ...config, sizeThreshold: Number(e.target.value) })}
                  className="form-input"
                  style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>PTS / BUILDER</label>
                  <input
                    type="number"
                    value={config.pointsPerVerifiedParticipant}
                    onChange={(e) => setConfig({ ...config, pointsPerVerifiedParticipant: Number(e.target.value) })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>PTS / IDEA</label>
                  <input
                    type="number"
                    value={config.pointsPerIdeaSubmission}
                    onChange={(e) => setConfig({ ...config, pointsPerIdeaSubmission: Number(e.target.value) })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '13px' }}
                  />
                </div>
              </div>

              <button type="submit" className="btn-builder-white" style={{ width: '100%', padding: '10px', fontSize: '13px', cursor: 'pointer' }}>
                Update Point Formula
              </button>
            </form>

            <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: '13px', color: '#0B0F19' }}>Leaderboard Freeze:</strong>
                  <div style={{ fontSize: '11px', color: '#64748B' }}>{config.frozen ? '❄️ Frozen' : '🔥 Active'}</div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleFreeze}
                  style={{
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    borderRadius: '6px',
                    background: config.frozen ? '#059669' : '#DC2626',
                    color: '#FFFFFF',
                    border: '1px solid #0B0F19',
                  }}
                >
                  {config.frozen ? 'Unfreeze' : 'Freeze'}
                </button>
              </div>
            </div>
          </div>

          {/* Institutional Helpdesk & Convener Config Card */}
          <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '12px', padding: '24px', boxShadow: '4px 4px 0 #0B0F19', gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>🏛️ Verified Institutional Helpdesk & Convener Contacts</h3>
                <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                  Manage the official convener desk displayed on the About Event credibility page.
                </div>
              </div>
              <span
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '3px 10px',
                  borderRadius: '4px',
                  background: helpdeskConfig.is_published ? '#ECFDF5' : '#FEF3C7',
                  color: helpdeskConfig.is_published ? '#047857' : '#B45309',
                  border: `1px solid ${helpdeskConfig.is_published ? '#A7F3D0' : '#FDE68A'}`,
                }}
              >
                {helpdeskConfig.is_published ? '✓ PUBLICLY PUBLISHED' : '⏳ "WILL BE ADDED SOON" MODE'}
              </span>
            </div>

            <form onSubmit={handleSaveHelpdesk} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px 14px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(helpdeskConfig.is_published)}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, is_published: e.target.checked })}
                    style={{ cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 700, color: '#0B0F19' }}>
                    Publish verified convener desk contacts publicly (check only once officially confirmed)
                  </span>
                </label>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                  PENDING STATUS / FALLBACK MESSAGE
                </label>
                <input
                  type="text"
                  value={helpdeskConfig.message || ''}
                  onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, message: e.target.value })}
                  placeholder="e.g. Verified institutional convener desk contacts will be announced soon upon final committee appointment."
                  className="form-input"
                  style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    HOST CONVENER NAME
                  </label>
                  <input
                    type="text"
                    value={helpdeskConfig.convenor_name || ''}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, convenor_name: e.target.value })}
                    placeholder="e.g. Prof. / Dr. ..."
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    HOST CONVENER TITLE / DESIGNATION
                  </label>
                  <input
                    type="text"
                    value={helpdeskConfig.convenor_title || ''}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, convenor_title: e.target.value })}
                    placeholder="e.g. Dean of Student Affairs & Convener"
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    HOST DESK EMAIL
                  </label>
                  <input
                    maxLength={150}
                    type="email"
                    value={helpdeskConfig.host_email || ''}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, host_email: e.target.value })}
                    placeholder="convener@chalapathi.edu.in"
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    HOST DESK HOTLINE PHONE
                  </label>
                  <input
                    type="tel"
                    value={helpdeskConfig.host_phone || ''}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, host_phone: e.target.value })}
                    placeholder="Official landline / mobile"
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    GENMITRA HELPLINE EMAIL
                  </label>
                  <input
                    maxLength={150}
                    type="email"
                    value={helpdeskConfig.organizer_email || 'vayuthon@genmitra.com'}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, organizer_email: e.target.value })}
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, marginBottom: '4px' }}>
                    GENMITRA HELPLINE PHONE
                  </label>
                  <input
                    type="tel"
                    value={helpdeskConfig.organizer_phone || ''}
                    onChange={(e) => setHelpdeskConfig({ ...helpdeskConfig, organizer_phone: e.target.value })}
                    placeholder="Organizing hotline phone"
                    className="form-input"
                    style={{ width: '100%', padding: '8px 10px', fontSize: '12.5px' }}
                  />
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  className="btn-builder-orange"
                  style={{ padding: '10px 20px', fontSize: '13px', cursor: 'pointer' }}
                >
                  Save Institutional Helpdesk Settings
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tab 7: Audit Log */}
      {activeTab === 'audit' && (
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '10px', overflowX: 'auto', boxShadow: '4px 4px 0 #0B0F19' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#475569' }}>
                <th style={{ padding: '10px 14px' }}>TIMESTAMP</th>
                <th style={{ padding: '10px 14px' }}>ACTION</th>
                <th style={{ padding: '10px 14px' }}>PERFORMED BY</th>
                <th style={{ padding: '10px 14px' }}>DETAILS</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} style={{ borderBottom: '1px solid #F1F5F9', fontSize: '12.5px' }}>
                  <td style={{ padding: '10px 14px', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B' }}>
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td style={{ padding: '10px 14px', fontWeight: 700, color: '#4F46E5' }}>{log.action}</td>
                  <td style={{ padding: '10px 14px' }}>{log.performedBy}</td>
                  <td style={{ padding: '10px 14px', color: '#334155' }}>{log.reason || JSON.stringify(log.details) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
