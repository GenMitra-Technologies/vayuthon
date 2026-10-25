import React, { useState, useEffect } from 'react';

interface Criterion {
  key: string;
  label: string;
  max: number;
}

interface PresentationConfig {
  mode: 'single' | 'multiple';
  scaleMin: number;
  scaleMax: number;
  allowFeedback: boolean;
  criteria: Criterion[];
}

interface AdminPresentationPanelProps {
  apiBase: string;
  token?: string | null;
  initialTab?: 'stages' | 'ranking' | 'scoresheet' | 'matrix' | 'podium' | 'deliberation';
  viewMode?: 'presentation' | 'deliberation' | 'credentials';
}

export default function AdminPresentationPanel({ apiBase, token, initialTab, viewMode = 'presentation' }: AdminPresentationPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // State from server
  const [enabled, setEnabled] = useState(false);
  const [published, setPublished] = useState(false);
  const [presentingTeamId, setPresentingTeamId] = useState<string | null>(null);
  const [presentingTeam, setPresentingTeam] = useState<any | null>(null);
  const [confirmedTeams, setConfirmedTeams] = useState<any[]>([]);
  const [currentStats, setCurrentStats] = useState<any>({
    ballotCount: 0,
    eligibleVoterCount: 0,
    averageScore: null,
    criteriaAverages: {},
  });
  const [allTeamsSummary, setAllTeamsSummary] = useState<any[]>([]);

  // Config editor state
  const [scaleMax, setScaleMax] = useState<number>(10);
  const [rankingMode, setRankingMode] = useState<'single' | 'multiple'>('single');
  const [allowFeedback, setAllowFeedback] = useState<boolean>(true);
  const [criteria, setCriteria] = useState<Criterion[]>([
    { key: 'overall', label: 'Overall Project Rating', max: 10 },
  ]);

  // Stage selector
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');

  // Multi-Stage & Master Score Sheet State
  const defaultTab = initialTab || (viewMode === 'deliberation' ? 'deliberation' : viewMode === 'credentials' ? 'podium' : 'stages');
  const [panelTab, setPanelTab] = useState<'stages' | 'ranking' | 'scoresheet' | 'matrix' | 'podium' | 'deliberation'>(defaultTab);
  const [stages, setStages] = useState<any[]>([]);
  const [masterSheet, setMasterSheet] = useState<any[]>([]);
  const [loadingStages, setLoadingStages] = useState(false);
  const [newStageName, setNewStageName] = useState('');
  const [newVenueName, setNewVenueName] = useState('');
  const [newTrackTheme, setNewTrackTheme] = useState('');

  // Judging Matrix & Auto-Assignment State
  const [matrixData, setMatrixData] = useState<any[]>([]);
  const [loadingMatrix, setLoadingMatrix] = useState(false);
  const [autoAssigning, setAutoAssigning] = useState(false);

  // Global Podium & Calibration State
  const [podiumData, setPodiumData] = useState<any | null>(null);
  const [loadingPodium, setLoadingPodium] = useState(false);
  const [lockingPodium, setLockingPodium] = useState(false);
  const [publishingPodium, setPublishingPodium] = useState(false);
  const [releasingFeedback, setReleasingFeedback] = useState(false);

  // Grand Finale Deliberation State
  const [deliberationData, setDeliberationData] = useState<any | null>(null);
  const [loadingDelib, setLoadingDelib] = useState(false);
  const [certifyingDelib, setCertifyingDelib] = useState(false);
  const [generatingCerts, setGeneratingCerts] = useState(false);
  const [certResultMsg, setCertResultMsg] = useState('');

  const getAuthToken = () => token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  const fetchStagesAndScores = async () => {
    const authToken = getAuthToken();
    try {
      const [stgRes, mRes] = await Promise.all([
        fetch(`${apiBase}/api/admin/stages`, { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch(`${apiBase}/api/admin/presentation/master-scoresheet`, { headers: { Authorization: `Bearer ${authToken}` } }),
      ]);
      if (stgRes.ok) {
        const sData = await stgRes.json();
        setStages(sData.stages || []);
      }
      if (mRes.ok) {
        const mData = await mRes.json();
        setMasterSheet(mData.masterSheet || []);
      }
    } catch {}
  };

  const fetchMatrix = async () => {
    setLoadingMatrix(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/judging/matrix`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setMatrixData(data.matrix || []);
      }
    } catch {}
    setLoadingMatrix(false);
  };

  const handleAutoAssign = async () => {
    setAutoAssigning(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/judging/auto-assign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ minJudgesPerSquad: 2, allowGeneralistFallback: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: `Auto-assignment complete! ${data.newAssignmentsCount} judge slots assigned.` });
        fetchMatrix();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to auto-assign judges' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Auto-assign failed' });
    }
    setAutoAssigning(false);
  };

  const fetchPodiumData = async () => {
    setLoadingPodium(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/scoring/top3`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPodiumData(data);
      }
    } catch {}
    setLoadingPodium(false);
  };

  const handleLockPodium = async () => {
    if (!podiumData?.top3Prizes || podiumData.top3Prizes.length < 3) return;
    setLockingPodium(true);
    const authToken = getAuthToken();
    try {
      const confirmedWinners = podiumData.top3Prizes.map((p: any) => ({
        teamId: p.teamId,
        rank: p.rank,
        prizeId: p.prize?.id || 'prz-1',
      }));
      const res = await fetch(`${apiBase}/api/admin/scoring/lock-podium`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          rubricVersion: 'v1-standard-100',
          scoringMethod: 'calibrated_jury_mean_with_standard_tiebreaks',
          confirmedWinners,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Official Top 3 Podium has been atomically locked!' });
        fetchPodiumData();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to lock podium' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Error locking podium' });
    }
    setLockingPodium(false);
  };

  const handlePublishResults = async () => {
    setPublishingPodium(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/event/publish-results`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Official results published across event!' });
        fetchPodiumData();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to publish results' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Error publishing results' });
    }
    setPublishingPodium(false);
  };

  const handleReleaseFeedback = async () => {
    setReleasingFeedback(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/event/release-feedback`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Judge constructive feedback released to squads!' });
        fetchPodiumData();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to release feedback' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Error releasing feedback' });
    }
    setReleasingFeedback(false);
  };

  const fetchDeliberationData = async () => {
    setLoadingDelib(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/deliberation/current`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setDeliberationData(data.session);
      }
    } catch {}
    setLoadingDelib(false);
  };

  const handleInitDeliberation = async () => {
    const authToken = getAuthToken();
    // Use top candidates from podiumData or masterSheet
    let candidateIds: string[] = [];
    if (podiumData?.top3Prizes && podiumData.top3Prizes.length >= 2) {
      candidateIds = podiumData.top3Prizes.map((p: any) => p.teamId);
    } else if (masterSheet.length >= 2) {
      candidateIds = masterSheet.slice(0, 3).map((s: any) => s.teamId);
    }
    if (candidateIds.length < 2) {
      alert('At least 2 candidates required. Ensure leaderboard or scoresheet is populated.');
      return;
    }
    setLoadingDelib(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/deliberation/init`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          topSquadIds: candidateIds,
          title: 'Grand Finale Lead Jury Deliberation',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Deliberation session initialized!' });
        fetchDeliberationData();
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to initialize deliberation' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Error initializing deliberation' });
    } finally {
      setLoadingDelib(false);
    }
  };

  const handleCertifyDeliberation = async () => {
    if (!deliberationData || !deliberationData.topSquads || deliberationData.topSquads.length < 2) return;
    setCertifyingDelib(true);
    const authToken = getAuthToken();
    try {
      const podium = deliberationData.topSquads.slice(0, 3).map((sq: any, idx: number) => ({
        squadId: sq.id,
        rank: idx + 1,
        title: idx === 0 ? '1st Place Grand Winner' : idx === 1 ? 'Runner Up' : '2nd Runner Up',
      }));

      const res = await fetch(`${apiBase}/api/admin/deliberation/certify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          deliberationId: deliberationData.id,
          podium,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMsg({ type: 'success', text: 'Grand Finale podium successfully certified by Jury Consensus!' });
        fetchDeliberationData();
      } else {
        setMsg({ type: 'error', text: data.error || 'Certification failed' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Error certifying deliberation' });
    } finally {
      setCertifyingDelib(false);
    }
  };

  const handleGenerateCredentials = async () => {
    setGeneratingCerts(true);
    setCertResultMsg('');
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/credentials/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ overwrite: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setCertResultMsg(`✓ Successfully generated ${data.issuedCount} verifiable digital credentials!`);
      } else {
        setCertResultMsg(`✕ Error: ${data.error || 'Failed to generate credentials'}`);
      }
    } catch (e: any) {
      setCertResultMsg(`✕ Error: ${e.message}`);
    } finally {
      setGeneratingCerts(false);
    }
  };

  const fetchOverview = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/presentation`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setEnabled(Boolean(data.enabled));
        setPublished(Boolean(data.published));
        setPresentingTeamId(data.presentingTeamId || null);
        setPresentingTeam(data.presentingTeam || null);
        setConfirmedTeams(data.confirmedTeams || []);
        setCurrentStats(data.currentStats || { ballotCount: 0, eligibleVoterCount: 0, averageScore: null, criteriaAverages: {} });
        setAllTeamsSummary(data.allTeamsSummary || []);

        const cfg = data.config || {};
        setScaleMax(cfg.scale_max || cfg.scaleMax || 10);
        setRankingMode(cfg.mode === 'multiple' ? 'multiple' : 'single');
        setAllowFeedback(cfg.allow_feedback !== false && cfg.allowFeedback !== false);
        if (Array.isArray(cfg.criteria) && cfg.criteria.length > 0) {
          setCriteria(cfg.criteria);
        } else {
          setCriteria([{ key: 'overall', label: 'Overall Project Rating', max: cfg.scale_max || 10 }]);
        }
      } else {
        const err = await res.json().catch(() => ({}));
        if (!quiet) setMsg({ type: 'error', text: err.error || 'Failed to load presentation overview.' });
      }
      await fetchStagesAndScores();
    } catch (e: any) {
      if (!quiet) setMsg({ type: 'error', text: e.message || 'Network error fetching presentation overview.' });
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
    const interval = setInterval(() => fetchOverview(true), 6000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const targetTab = initialTab || (viewMode === 'deliberation' ? 'deliberation' : viewMode === 'credentials' ? 'podium' : 'stages');
    setPanelTab(targetTab);
    if (targetTab === 'podium') fetchPodiumData();
    if (targetTab === 'deliberation') fetchDeliberationData();
    if (targetTab === 'matrix') fetchMatrix();
  }, [initialTab, viewMode]);

  const handleSetActivePresenter = async (teamId: string | null) => {
    setSwitching(true);
    setMsg(null);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/presentation/set-presenting`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ teamId }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ type: 'success', text: teamId ? 'Squad is now live on stage!' : 'Presentation concluded.' });
        fetchOverview(true);
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to update presenting squad.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSwitching(false);
    }
  };

  const handleTogglePublish = async () => {
    const nextState = !published;
    if (nextState && !confirm('Are you ready to reveal the final peer scores to all participants? (Individual ballots remain 100% anonymous).')) {
      return;
    }
    setPublishing(true);
    setMsg(null);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/admin/presentation/publish`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ published: nextState }),
      });
      const data = await res.json();
      if (res.ok) {
        setPublished(nextState);
        setMsg({ type: 'success', text: nextState ? 'Final peer scores are now published!' : 'Scores are now embargoed.' });
        fetchOverview(true);
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to update publication status.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const authToken = getAuthToken();

    const formattedCriteria = rankingMode === 'single'
      ? [{ key: 'overall', label: 'Overall Project Rating', max: scaleMax }]
      : criteria.map((c) => ({
          key: c.key.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
          label: c.label.trim() || c.key,
          max: Number(c.max) || scaleMax,
        }));

    const configPayload = {
      mode: rankingMode,
      scaleMin: 1,
      scaleMax: Number(scaleMax),
      allowFeedback,
      criteria: formattedCriteria,
    };

    try {
      const res = await fetch(`${apiBase}/api/admin/presentation/config`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          enabled,
          config: configPayload,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMsg({ type: 'success', text: 'Presentation ranking configuration saved successfully.' });
        fetchOverview(true);
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to save configuration.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const addCriterion = () => {
    const num = criteria.length + 1;
    setCriteria([...criteria, { key: `criterion_${num}`, label: `Evaluation Criterion ${num}`, max: scaleMax }]);
  };

  const removeCriterion = (idx: number) => {
    if (criteria.length <= 1) return;
    setCriteria(criteria.filter((_, i) => i !== idx));
  };

  if (loading) {
    return (
      <div style={{ padding: '36px', textAlign: 'center', color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
        Loading presentation controls…
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Banner - Only shown for Presentation mode to control live stage & embargo */}
      {viewMode === 'presentation' && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '14px',
          padding: '20px 24px',
          boxShadow: '3px 3px 0 #0B0F19',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '16px',
        }}>
          <div>
            <div style={{
              fontSize: '10px',
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 800,
              color: '#FF5500',
              letterSpacing: '0.08em',
              marginBottom: '4px',
            }}>
              STAGE PRESENTATION CONTROLS
            </div>
            <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
              Stage Presentation & Audience Voting
            </h2>
            <p style={{ color: '#64748B', fontSize: '13px', margin: '4px 0 0 0' }}>
              Direct the stage showcase, switch active presenters, and manage live audience scores.
            </p>
          </div>

          {/* Embargo / Publish Switch Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{
              padding: '6px 12px',
              borderRadius: '6px',
              fontSize: '11px',
              fontFamily: "'JetBrains Mono', monospace",
              fontWeight: 700,
              background: published ? '#ECFDF5' : '#FFFBEB',
              color: published ? '#065F46' : '#92400E',
              border: `1px solid ${published ? '#A7F3D0' : '#FDE68A'}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}>
              <span>{published ? '● SCORES PUBLISHED' : '🔒 SCORES EMBARGOED'}</span>
            </div>
            <button
              type="button"
              onClick={handleTogglePublish}
              disabled={publishing}
              style={{
                background: published ? '#64748B' : '#FF5500',
                color: '#FFFFFF',
                border: 'none',
                padding: '9px 18px',
                borderRadius: '7px',
                fontFamily: "'Space Grotesk', sans-serif",
                fontSize: '12.5px',
                fontWeight: 800,
                cursor: publishing ? 'not-allowed' : 'pointer',
                boxShadow: '2px 2px 0 #0B0F19',
              }}
            >
              {publishing ? 'Processing...' : published ? '🔒 Embargo Scores' : '🚀 Publish Final Scores'}
            </button>
          </div>
        </div>
      )}

      {msg && (
        <div style={{
          padding: '12px 16px',
          borderRadius: '8px',
          fontSize: '13px',
          fontFamily: "'Inter', sans-serif",
          fontWeight: 600,
          background: msg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1px solid ${msg.type === 'success' ? '#10B981' : '#EF4444'}`,
          color: msg.type === 'success' ? '#065F46' : '#991B1B',
        }}>
          {msg.type === 'success' ? '✓ ' : '⚠ '}{msg.text}
        </div>
      )}

      {/* Mode-Specific Navigation Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '2px solid #E2E8F0', paddingBottom: '10px', flexWrap: 'wrap' }}>
        {viewMode === 'presentation' && (
          <>
            <button
              type="button"
              onClick={() => setPanelTab('stages')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'stages' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'stages' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'stages' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'stages' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              🎪 Stages & Panels ({stages.length})
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('ranking')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'ranking' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'ranking' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'ranking' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'ranking' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              🎤 Live Presenter & Audience Voting
            </button>
            <button
              type="button"
              onClick={() => { setPanelTab('matrix'); fetchMatrix(); }}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'matrix' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'matrix' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'matrix' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'matrix' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              🧭 Table & Judge Matrix
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('scoresheet')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'scoresheet' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'scoresheet' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'scoresheet' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'scoresheet' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              📊 Master Scoresheet
            </button>
          </>
        )}

        {viewMode === 'deliberation' && (
          <>
            <button
              type="button"
              onClick={() => { setPanelTab('deliberation'); fetchDeliberationData(); }}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'deliberation' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'deliberation' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'deliberation' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'deliberation' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              ⚖️ Final Winners Deliberation Matrix
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('scoresheet')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'scoresheet' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'scoresheet' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'scoresheet' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'scoresheet' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              📊 Master Scoresheet
            </button>
          </>
        )}

        {viewMode === 'credentials' && (
          <>
            <button
              type="button"
              onClick={() => { setPanelTab('podium'); fetchPodiumData(); }}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'podium' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'podium' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'podium' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'podium' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              🏆 Official Podium & Certificates
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('scoresheet')}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 800,
                fontFamily: "'Space Grotesk', sans-serif",
                cursor: 'pointer',
                border: panelTab === 'scoresheet' ? '1px solid #0B0F19' : '1px solid #CBD5E1',
                background: panelTab === 'scoresheet' ? '#0B0F19' : '#FFFFFF',
                color: panelTab === 'scoresheet' ? '#FFFFFF' : '#475569',
                boxShadow: panelTab === 'scoresheet' ? '2px 2px 0 #FF5500' : 'none',
              }}
            >
              📊 Final Standings Scoresheet
            </button>
          </>
        )}
      </div>

      {panelTab === 'stages' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Add Stage Form */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            padding: '20px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19', marginBottom: '14px' }}>
              ➕ Configure New Presentation Stage / Physical Venue
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                  STAGE NAME
                </label>
                <input
                  type="text"
                  placeholder="e.g. Stage Alpha"
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                  VENUE / ROOM
                </label>
                <input
                  type="text"
                  placeholder="e.g. Main Auditorium"
                  value={newVenueName}
                  onChange={(e) => setNewVenueName(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                  TRACK / THEME (OPTIONAL)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Aero & Autonomous Systems"
                  value={newTrackTheme}
                  onChange={(e) => setNewTrackTheme(e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '13px' }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!newStageName.trim() || !newVenueName.trim()) {
                  alert('Please enter both Stage Name and Venue Name.');
                  return;
                }
                const authToken = getAuthToken();
                try {
                  const res = await fetch(`${apiBase}/api/admin/stages`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                    body: JSON.stringify({ name: newStageName.trim(), venueName: newVenueName.trim(), trackTheme: newTrackTheme.trim() || undefined }),
                  });
                  if (res.ok) {
                    setNewStageName('');
                    setNewVenueName('');
                    setNewTrackTheme('');
                    fetchStagesAndScores();
                    setMsg({ type: 'success', text: 'New stage created!' });
                  }
                } catch (e: any) {
                  setMsg({ type: 'error', text: e.message });
                }
              }}
              style={{
                background: '#FF5500',
                color: '#FFFFFF',
                border: 'none',
                padding: '8px 18px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 800,
                cursor: 'pointer',
                fontFamily: "'Space Grotesk', sans-serif",
              }}
            >
              Add Stage
            </button>
          </div>

          {/* Stages Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {stages.map((st) => (
              <div key={st.id} style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '12px',
                padding: '20px',
                boxShadow: '3px 3px 0 #0B0F19',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: '10px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: '#FF5500' }}>
                      {st.venue_name.toUpperCase()}
                    </div>
                    <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 0' }}>
                      {st.name}
                    </h3>
                    {st.track_theme && (
                      <span style={{ fontSize: '11px', color: '#64748B' }}>
                        Track: {st.track_theme}
                      </span>
                    )}
                  </div>
                  <span style={{
                    fontSize: '10.5px',
                    fontFamily: "'JetBrains Mono', monospace",
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: '5px',
                    background: st.status === 'LIVE' ? '#DCFCE7' : '#F1F5F9',
                    color: st.status === 'LIVE' ? '#15803D' : '#475569',
                    border: `1px solid ${st.status === 'LIVE' ? '#86EFAC' : '#CBD5E1'}`,
                  }}>
                    {st.status}
                  </span>
                </div>

                {/* Current Presenter on Stage */}
                <div style={{ background: '#F8FAFC', padding: '10px 12px', borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}>
                  <span style={{ color: '#64748B', fontWeight: 600 }}>Active Squad: </span>
                  <strong style={{ color: '#0B0F19' }}>
                    {st.current_team?.team_name || 'No squad on stage'}
                  </strong>
                </div>

                {/* Assigned Jury */}
                <div style={{ fontSize: '12px' }}>
                  <div style={{ fontWeight: 700, color: '#475569', marginBottom: '6px', fontSize: '11px', fontFamily: "'JetBrains Mono', monospace" }}>
                    ASSIGNED JURY PANEL ({st.stage_judges?.length || 0})
                  </div>
                  {st.stage_judges && st.stage_judges.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {st.stage_judges.map((sj: any) => (
                        <span key={sj.judge_id} style={{
                          background: '#EEF2FF',
                          color: '#4338CA',
                          border: '1px solid #C7D2FE',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '11px',
                          fontWeight: 700,
                        }}>
                          ⚖️ {sj.profile?.full_name || 'Judge'}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span style={{ color: '#94A3B8', fontSize: '11.5px', fontStyle: 'italic' }}>
                      No judges assigned yet to this stage.
                    </span>
                  )}
                </div>

                {/* Stage Controls */}
                <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '8px' }}>
                  <select
                    style={{ flex: 1, padding: '7px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                    onChange={async (e) => {
                      const tId = e.target.value || null;
                      const authToken = getAuthToken();
                      await fetch(`${apiBase}/api/admin/stages/${st.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
                        body: JSON.stringify({ currentTeamId: tId, status: tId ? 'LIVE' : 'IDLE' }),
                      });
                      fetchStagesAndScores();
                    }}
                    value={st.current_team_id || ''}
                  >
                    <option value="">-- Put Squad on this Stage --</option>
                    {confirmedTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.team_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {panelTab === 'scoresheet' && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '3px 3px 0 #0B0F19',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
                📊 Master Cross-Stage Raw Score Compilation
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#64748B' }}>
                Raw, unweighted scoring data across all stages. Keep raw metrics isolated now so awards (overall top 3, stage podiums, or track themes) can be calculated later.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const jsonStr = JSON.stringify(masterSheet, null, 2);
                const blob = new Blob([jsonStr], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `vayuthon-master-scoresheet-${Date.now()}.json`;
                a.click();
              }}
              style={{
                background: '#0B0F19',
                color: '#FFFFFF',
                padding: '8px 14px',
                borderRadius: '6px',
                border: '1px solid #0B0F19',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: "'Space Grotesk', sans-serif",
              }}
            >
              📥 Export Raw JSON
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #CBD5E1', textAlign: 'left' }}>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>SQUAD</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>STAGE / VENUE</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>JURY COUNT</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>JURY AVG (100)</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>PEER BALLOTS</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>PEER AVG (10)</th>
                </tr>
              </thead>
              <tbody>
                {masterSheet.map((m) => (
                  <tr key={m.teamId} style={{ borderBottom: '1px solid #E2E8F0' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0B0F19' }}>
                      {m.teamName}
                      <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 400 }}>{m.problemStatement?.slice(0, 45)}...</div>
                    </td>
                    <td style={{ padding: '10px 12px', fontSize: '12px', color: '#475569' }}>
                      {m.stage ? `${m.stage.name} (${m.stage.venue})` : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace" }}>
                      {m.juryMetrics?.evaluationsCount || 0}
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: '#4338CA', fontFamily: "'JetBrains Mono', monospace" }}>
                      {m.juryMetrics?.averageTotal !== null ? `${m.juryMetrics.averageTotal} / 100` : '—'}
                    </td>
                    <td style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace" }}>
                      {m.peerMetrics?.ballotCount || 0}
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace" }}>
                      {m.peerMetrics?.averageScore !== null ? `${m.peerMetrics.averageScore} / 10` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {panelTab === 'ranking' && (
      <>
      {/* Grid: 2 Columns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
        {/* Card 1: Stage Controls (Active Presenting Squad) */}
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '3px 3px 0 #0B0F19',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
              🎤 Live Stage Presenter
            </div>
            {presentingTeam ? (
              <span style={{
                fontSize: '10.5px',
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '5px',
                background: '#ECFDF5',
                color: '#065F46',
                border: '1px solid #10B981',
              }}>
                ● LIVE ON STAGE
              </span>
            ) : (
              <span style={{
                fontSize: '10.5px',
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '5px',
                background: '#F1F5F9',
                color: '#64748B',
                border: '1px solid #CBD5E1',
              }}>
                ○ STANDBY
              </span>
            )}
          </div>

          {presentingTeam ? (
            <div style={{
              background: '#FFF1EB',
              border: '1.5px solid #FF5500',
              borderRadius: '10px',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '17px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
                  {presentingTeam.team_name}
                </span>
                <span style={{
                  fontSize: '10px',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  background: '#0B0F19',
                  color: '#FFFFFF',
                }}>
                  {presentingTeam.solution_medium || 'Hybrid'}
                </span>
              </div>
              <div style={{ fontSize: '13px', color: '#475569', lineHeight: 1.4 }}>
                {presentingTeam.problem_statement_title}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleSetActivePresenter(null)}
                  disabled={switching}
                  style={{
                    background: '#0B0F19',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '8px 16px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: switching ? 'not-allowed' : 'pointer',
                  }}
                >
                  {switching ? 'Ending...' : '⏹ Conclude Presentation'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{
              background: '#F8FAFC',
              border: '1px dashed #CBD5E1',
              borderRadius: '10px',
              padding: '20px',
              textAlign: 'center',
              color: '#64748B',
              fontSize: '13px',
            }}>
              No squad is currently on stage. Select a confirmed squad below to begin their presentation.
            </div>
          )}

          {/* Squad Selector */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '6px', fontFamily: "'JetBrains Mono', monospace" }}>
              Select Next Presenting Squad
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <select
                value={selectedTeamId}
                onChange={(e) => setSelectedTeamId(e.target.value)}
                style={{
                  flex: 1,
                  padding: '9px 12px',
                  fontSize: '12.5px',
                  borderRadius: '6px',
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#0B0F19',
                }}
              >
                <option value="">-- Choose from {confirmedTeams.length} confirmed squads --</option>
                {confirmedTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.team_name} — {t.problem_statement_title?.slice(0, 45)}... ({t.solution_medium})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => selectedTeamId && handleSetActivePresenter(selectedTeamId)}
                disabled={!selectedTeamId || switching}
                style={{
                  background: '#FF5500',
                  color: '#FFFFFF',
                  border: 'none',
                  padding: '9px 16px',
                  borderRadius: '6px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  fontFamily: "'Space Grotesk', sans-serif",
                  cursor: !selectedTeamId || switching ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                  opacity: !selectedTeamId ? 0.6 : 1,
                }}
              >
                {switching ? 'Updating...' : 'Put on Stage →'}
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Live Turnout & Real-Time Stats (Admin Only) */}
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '3px 3px 0 #0B0F19',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}>
          <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
            📊 Real-Time Turnout & Confidential Tally
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px' }}>
              <div style={{ fontSize: '10.5px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700 }}>
                BALLOTS CAST
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19', marginTop: '4px' }}>
                {currentStats.ballotCount || 0}
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                of ~{currentStats.eligibleVoterCount || 0} eligible builders
              </div>
            </div>

            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px' }}>
              <div style={{ fontSize: '10.5px', fontFamily: "'JetBrains Mono', monospace", color: '#64748B', fontWeight: 700 }}>
                AVERAGE SCORE
              </div>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#FF5500', marginTop: '4px' }}>
                {currentStats.averageScore !== null ? `${currentStats.averageScore} / ${scaleMax}` : '—'}
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                Confidential to admin
              </div>
            </div>
          </div>

          {/* Criteria Averages breakdown if multiple */}
          {Object.keys(currentStats.criteriaAverages || {}).length > 0 && (
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px' }}>
              <div style={{ fontSize: '11px', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, color: '#475569', marginBottom: '8px' }}>
                CRITERIA BREAKDOWN (AVERAGES)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {Object.entries(currentStats.criteriaAverages).map(([k, avg]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                    <span style={{ textTransform: 'capitalize', color: '#475569' }}>{k.replace(/_/g, ' ')}:</span>
                    <strong style={{ color: '#0B0F19', fontFamily: "'JetBrains Mono', monospace" }}>{String(avg)} / {scaleMax}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ fontSize: '11px', color: '#64748B', lineHeight: 1.4, background: '#F1F5F9', padding: '10px 12px', borderRadius: '6px' }}>
            ℹ️ <strong>Privacy Protection</strong>: Individual voter ballots and squad identities are strictly scrubbed. Even after publishing, squads only see the final composite score.
          </div>
        </div>
      </div>

      {/* Card 3: Rubric & Ranking Configurator */}
      <form onSubmit={handleSaveConfig} style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '12px',
        padding: '20px',
        boxShadow: '3px 3px 0 #0B0F19',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
      }}>
        <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
          ⚙️ Ranking Scale & Evaluation Rubric Configuration
        </div>

        {/* Master Enabled Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
          <input
            type="checkbox"
            id="rankingEnabledToggle"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            style={{ width: '18px', height: '18px', cursor: 'pointer' }}
          />
          <label htmlFor="rankingEnabledToggle" style={{ fontSize: '13px', fontWeight: 700, color: '#0B0F19', cursor: 'pointer' }}>
            Enable Live Presentation Ranking
          </label>
          <span style={{ fontSize: '11px', color: '#64748B' }}>
            (When enabled, other squads can view the presenting project and cast their confidential score)
          </span>
        </div>

        {/* Scale & Mode Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px' }}>
          {/* Max Scale */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '6px', fontFamily: "'JetBrains Mono', monospace" }}>
              Rating Scale Max
            </label>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {[5, 10, 20].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScaleMax(s)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: scaleMax === s ? '#FF5500' : '#FFFFFF',
                    color: scaleMax === s ? '#FFFFFF' : '#0B0F19',
                    border: `1px solid ${scaleMax === s ? '#FF5500' : '#CBD5E1'}`,
                  }}
                >
                  1 to {s}
                </button>
              ))}
              <input
                type="number"
                min={2}
                max={100}
                value={scaleMax}
                onChange={(e) => setScaleMax(Number(e.target.value) || 10)}
                style={{ width: '70px', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              />
            </div>
          </div>

          {/* Mode */}
          <div>
            <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '6px', fontFamily: "'JetBrains Mono', monospace" }}>
              Evaluation Mode
            </label>
            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginTop: '6px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer', color: '#0B0F19' }}>
                <input
                  type="radio"
                  name="rankingMode"
                  checked={rankingMode === 'single'}
                  onChange={() => setRankingMode('single')}
                />
                Single Overall Rating (1 - {scaleMax})
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer', color: '#0B0F19' }}>
                <input
                  type="radio"
                  name="rankingMode"
                  checked={rankingMode === 'multiple'}
                  onChange={() => setRankingMode('multiple')}
                />
                Multiple Rubric Criteria
              </label>
            </div>
          </div>
        </div>

        {/* Dynamic Criteria List (Only if mode === 'multiple') */}
        {rankingMode === 'multiple' && (
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19' }}>
                Configured Criteria ({criteria.length})
              </span>
              <button
                type="button"
                onClick={addCriterion}
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: '6px',
                  padding: '4px 10px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  color: '#0B0F19',
                }}
              >
                + Add Criterion
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {criteria.map((c, idx) => (
                <div key={idx} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="text"
                    value={c.label}
                    placeholder="Criterion label (e.g. Innovation)"
                    onChange={(e) => {
                      const updated = [...criteria];
                      updated[idx].label = e.target.value;
                      updated[idx].key = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') || `crit_${idx}`;
                      setCriteria(updated);
                    }}
                    style={{ flex: 2, padding: '7px 10px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
                    required
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ fontSize: '11px', color: '#64748B' }}>Max:</span>
                    <input
                      type="number"
                      min={1}
                      max={scaleMax}
                      value={c.max}
                      onChange={(e) => {
                        const updated = [...criteria];
                        updated[idx].max = Number(e.target.value) || scaleMax;
                        setCriteria(updated);
                      }}
                      style={{ width: '60px', padding: '7px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
                    />
                  </div>
                  {criteria.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeCriterion(idx)}
                      style={{
                        background: '#FEE2E2',
                        border: '1px solid #FCA5A5',
                        color: '#DC2626',
                        borderRadius: '6px',
                        padding: '6px 10px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        fontWeight: 700,
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Feedback Option */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="checkbox"
            id="allowFeedbackToggle"
            checked={allowFeedback}
            onChange={(e) => setAllowFeedback(e.target.checked)}
            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
          />
          <label htmlFor="allowFeedbackToggle" style={{ fontSize: '12.5px', color: '#475569', cursor: 'pointer' }}>
            Allow participants to provide optional constructive notes/comments
          </label>
        </div>

        {/* Save Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '8px' }}>
          <button
            type="submit"
            disabled={saving}
            style={{
              background: '#0B0F19',
              color: '#FFFFFF',
              padding: '10px 24px',
              borderRadius: '8px',
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: saving ? 'not-allowed' : 'pointer',
              border: '1px solid #0B0F19',
              boxShadow: '2px 2px 0 #FF5500',
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? 'Saving...' : '💾 Save Ranking Configuration'}
          </button>
        </div>
      </form>

      {/* Card 4: Historical Presentation Leaderboard (Admin Eyes Only) */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '12px',
        padding: '20px',
        boxShadow: '3px 3px 0 #0B0F19',
      }}>
        <div style={{ fontSize: '14px', fontWeight: 800, fontFamily: "'Space Grotesk', sans-serif", color: '#0B0F19', marginBottom: '12px' }}>
          🏆 Presented Squads Summary & Peer Score Leaderboard
        </div>

        {allTeamsSummary.length === 0 ? (
          <div style={{ color: '#64748B', fontSize: '12.5px', textAlign: 'center', padding: '16px 0' }}>
            No squad presentations have received ballots yet.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #CBD5E1', textAlign: 'left' }}>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>RANK</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>SQUAD NAME</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>PROBLEM STATEMENT</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>BALLOTS</th>
                  <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>AVG SCORE</th>
                </tr>
              </thead>
              <tbody>
                {[...allTeamsSummary]
                  .sort((a, b) => b.averageScore - a.averageScore)
                  .map((t, idx) => (
                    <tr key={t.teamId} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                        #{idx + 1}
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0B0F19' }}>
                        {t.teamName}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#475569' }}>
                        {t.problemStatement?.slice(0, 50)}...
                      </td>
                      <td style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace" }}>
                        {t.ballotCount}
                      </td>
                      <td style={{ padding: '10px 12px', fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace" }}>
                        {t.averageScore} / {scaleMax}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
  )}

      {panelTab === 'matrix' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            padding: '20px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, margin: '0 0 4px' }}>
                  At-The-Table Roving Assignment Matrix
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
                  Pair domain-expert judges to participant tables across rooms. Target: at least 2 independent qualified evaluations per squad.
                </p>
              </div>

              <button
                type="button"
                disabled={autoAssigning}
                onClick={handleAutoAssign}
                className="btn-builder"
                style={{ padding: '10px 18px', fontSize: '13px' }}
              >
                {autoAssigning ? '⚡ Balancing Workloads...' : '⚡ Auto-Assign Domain Judges'}
              </button>
            </div>

            {loadingMatrix ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>Loading judging matrix...</div>
            ) : matrixData.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>No squads registered or available in current edition.</div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #CBD5E1', textAlign: 'left' }}>
                      <th style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>TABLE & SQUAD</th>
                      <th style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>DOMAINS</th>
                      <th style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>ASSIGNED JUDGES & EXPERTISE</th>
                      <th style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrixData.map((row) => (
                      <tr key={row.teamId} style={{ borderBottom: '1px solid #E2E8F0' }}>
                        <td style={{ padding: '12px' }}>
                          <span style={{ fontSize: '11px', fontWeight: 800, padding: '2px 6px', background: '#FEF3C7', color: '#B45309', borderRadius: '4px', fontFamily: "'JetBrains Mono', monospace", marginRight: '6px' }}>
                            {row.tableNumber || 'TBA'}
                          </span>
                          <strong style={{ color: '#0B0F19' }}>{row.teamName}</strong>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                            {row.domainTags?.map((d: string) => (
                              <span key={d} style={{ fontSize: '10px', background: '#F1F5F9', color: '#475569', padding: '1px 6px', borderRadius: '4px' }}>
                                #{d}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {row.assignedJudges?.map((aj: any) => (
                              <div key={aj.judgeId} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                                <span style={{ fontWeight: 600 }}>{aj.judgeName}</span>
                                {aj.isExpertMatch ? (
                                  <span style={{ fontSize: '10px', background: '#DCFCE7', color: '#15803D', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>
                                    ✓ Expert ({aj.matchedDomains?.join(', ')})
                                  </span>
                                ) : (
                                  <span style={{ fontSize: '10px', background: '#F1F5F9', color: '#64748B', padding: '1px 6px', borderRadius: '4px' }}>
                                    Generalist
                                  </span>
                                )}
                                <span style={{ fontSize: '10px', fontFamily: "'JetBrains Mono', monospace", color: aj.evaluationStatus === 'submitted' ? '#15803D' : '#B45309' }}>
                                  [{aj.evaluationStatus.toUpperCase()}]
                                </span>
                              </div>
                            ))}
                            {(!row.assignedJudges || row.assignedJudges.length === 0) && (
                              <span style={{ color: '#EF4444', fontSize: '11px', fontWeight: 600 }}>⚠ No judges assigned yet</span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '12px' }}>
                          {row.isReady ? (
                            <span style={{ fontSize: '11px', background: '#DCFCE7', color: '#15803D', padding: '3px 8px', borderRadius: '6px', fontWeight: 800 }}>
                              ✓ Complete ({row.completedCount}/2)
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', background: '#FEF3C7', color: '#B45309', padding: '3px 8px', borderRadius: '6px', fontWeight: 700 }}>
                              Pending ({row.completedCount}/2)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {panelTab === 'podium' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Header & Lock Control Card */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '12px',
            padding: '24px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px', marginBottom: '16px' }}>
              <div>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#FF5500', fontWeight: 700 }}>
                  // OFFICIAL EVENT RESULTS LIFECYCLE
                </span>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, margin: '2px 0 6px' }}>
                  One Global Top 3 & Official Result Publication
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
                  Calculated globally across all presentation venues and participant tables under the approved 100-mark rubric.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {!podiumData?.isLocked ? (
                  <button
                    type="button"
                    disabled={lockingPodium || !podiumData?.readiness?.isReady}
                    onClick={handleLockPodium}
                    className="btn-builder"
                    style={{
                      padding: '10px 20px',
                      fontSize: '13px',
                      opacity: !podiumData?.readiness?.isReady ? 0.6 : 1,
                      cursor: !podiumData?.readiness?.isReady ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {lockingPodium ? 'Locking Snapshot...' : '🔒 Atomically Lock Official Top 3'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={publishingPodium || podiumData?.lockedPodium?.is_published}
                      onClick={handlePublishResults}
                      className="btn-builder"
                      style={{
                        padding: '10px 18px',
                        fontSize: '13px',
                        background: podiumData?.lockedPodium?.is_published ? '#16A34A' : '#0B0F19',
                      }}
                    >
                      {podiumData?.lockedPodium?.is_published ? '✓ Official Results Published' : publishingPodium ? 'Publishing...' : '📣 Publish Official Results'}
                    </button>

                    <button
                      type="button"
                      disabled={releasingFeedback || !podiumData?.lockedPodium?.is_published}
                      onClick={handleReleaseFeedback}
                      style={{
                        padding: '10px 18px',
                        borderRadius: '8px',
                        fontSize: '13px',
                        fontWeight: 700,
                        border: '1px solid #CBD5E1',
                        background: '#FFFFFF',
                        color: '#4F46E5',
                        cursor: !podiumData?.lockedPodium?.is_published ? 'not-allowed' : 'pointer',
                        opacity: !podiumData?.lockedPodium?.is_published ? 0.6 : 1,
                      }}
                    >
                      {releasingFeedback ? 'Releasing...' : '🔓 Release Constructive Feedback to Squads'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Calibration Diagnostics Card */}
            {podiumData?.calibration && (
              <div style={{
                padding: '12px 16px',
                borderRadius: '8px',
                background: podiumData.calibration.isReliable ? '#F0FDF4' : '#FFFBEB',
                border: `1px solid ${podiumData.calibration.isReliable ? '#BBF7D0' : '#FDE68A'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '16px',
              }}>
                <div>
                  <strong style={{ fontSize: '13px', color: podiumData.calibration.isReliable ? '#166534' : '#92400E' }}>
                    {podiumData.calibration.isReliable ? '✓ Cross-Panel Calibration Verified' : '⚠ Calibration Fairness Diagnostic'}
                  </strong>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: podiumData.calibration.isReliable ? '#14532D' : '#78350F' }}>
                    {podiumData.calibration.message}
                  </p>
                </div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>
                  Method: {podiumData.calibration.method} (Overlap: {(podiumData.calibration.crossPanelOverlapRatio * 100).toFixed(1)}%)
                </div>
              </div>
            )}

            {/* Blockers Notice if not ready */}
            {!podiumData?.readiness?.isReady && podiumData?.readiness?.blockers?.length > 0 && (
              <div style={{ padding: '10px 14px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '8px', marginBottom: '16px' }}>
                <strong style={{ fontSize: '12px', color: '#991B1B' }}>Podium Lock Blockers:</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: '20px', fontSize: '12px', color: '#7F1D1D' }}>
                  {podiumData.readiness.blockers.map((b: string, i: number) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Global Top 5 Leaderboard Preview */}
            <h4 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, margin: '14px 0 8px' }}>
              Global Top 5 Jury Rankings
            </h4>
            <div style={{ overflowX: 'auto', marginBottom: '24px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #CBD5E1', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>RANK</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>SQUAD</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>JURY SCORE</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>INNOVATION</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>TECH DEPTH</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>LIVE DEMO</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>IMPACT</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>TIE-BREAK NOTE</th>
                    <th style={{ padding: '8px 10px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>AWARD MAPPING</th>
                  </tr>
                </thead>
                <tbody>
                  {podiumData?.top5Preview?.map((squad: any) => {
                    const matchedPrize = podiumData?.top3Prizes?.find((p: any) => p.teamId === squad.teamId);
                    return (
                      <tr key={squad.teamId} style={{ borderBottom: '1px solid #E2E8F0', background: squad.rank <= 3 ? '#FAFAFE' : '#FFFFFF' }}>
                        <td style={{ padding: '10px', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                          {squad.rank === 1 ? '🥇 #1' : squad.rank === 2 ? '🥈 #2' : squad.rank === 3 ? '🥉 #3' : `#${squad.rank}`}
                        </td>
                        <td style={{ padding: '10px' }}>
                          <span style={{ fontSize: '10px', fontWeight: 800, padding: '1px 5px', background: '#FEF3C7', color: '#B45309', borderRadius: '4px', marginRight: '6px' }}>
                            {squad.tableNumber || 'Table TBA'}
                          </span>
                          <strong style={{ color: '#0B0F19' }}>{squad.teamName}</strong>
                        </td>
                        <td style={{ padding: '10px', fontWeight: 800, color: '#4F46E5', fontFamily: "'JetBrains Mono', monospace" }}>
                          {squad.finalJuryScore} / 100
                        </td>
                        <td style={{ padding: '10px', fontFamily: "'JetBrains Mono', monospace" }}>{squad.subScores?.domainInnovation}</td>
                        <td style={{ padding: '10px', fontFamily: "'JetBrains Mono', monospace" }}>{squad.subScores?.technicalDepth}</td>
                        <td style={{ padding: '10px', fontFamily: "'JetBrains Mono', monospace" }}>{squad.subScores?.liveDemonstration}</td>
                        <td style={{ padding: '10px', fontFamily: "'JetBrains Mono', monospace" }}>{squad.subScores?.realWorldImpact}</td>
                        <td style={{ padding: '10px', fontSize: '11px', color: '#64748B' }}>
                          {squad.tieBreakReason || '—'}
                        </td>
                        <td style={{ padding: '10px' }}>
                          {matchedPrize?.prize ? (
                            <span style={{ fontSize: '11px', background: '#DCFCE7', color: '#166534', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                              {matchedPrize.prize.icon} {matchedPrize.prize.rankOrTitle}
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', color: '#94A3B8' }}>Top 5 Finalist</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Audience Choice Award (Independent) */}
            <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                <span style={{ fontSize: '18px' }}>🗳️</span>
                <h4 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800 }}>
                  Audience Choice Award (Independent Participant Voting)
                </h4>
              </div>
              <p style={{ margin: '0 0 10px', fontSize: '12px', color: '#64748B' }}>
                Audience choice votes from stage presentations are calculated completely separately from the official jury podium.
              </p>
              {podiumData?.audienceChoiceWinner ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', background: '#FFFFFF', padding: '10px 14px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                  <span style={{ fontSize: '20px' }}>👑</span>
                  <div>
                    <strong style={{ fontSize: '14px', color: '#0B0F19' }}>
                      {podiumData.audienceChoiceWinner.teamName}
                    </strong>
                    <div style={{ fontSize: '12px', color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                      Rating: {podiumData.audienceChoiceWinner.averageRating} / 10 ({podiumData.audienceChoiceWinner.ballotCount} participant ballots)
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '12px', color: '#94A3B8' }}>No participant ballots recorded yet.</div>
              )}
            </div>

            {/* Verifiable Credentials Generation */}
            <div style={{ background: '#EEF2FF', border: '1px solid #C7D2FE', borderRadius: '10px', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '18px' }}>📜</span>
                  <h4 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '15px', fontWeight: 800, color: '#312E81' }}>
                    Verifiable Digital Credentials & Certificates
                  </h4>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#4338CA' }}>
                  Generate tamper-evident cryptographic credentials with public verification URLs for all participating builders.
                </p>
                {certResultMsg && (
                  <div style={{ marginTop: '6px', fontSize: '12px', fontWeight: 700, color: certResultMsg.startsWith('✓') ? '#15803D' : '#B91C1C' }}>
                    {certResultMsg}
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={generatingCerts}
                onClick={handleGenerateCredentials}
                style={{
                  padding: '9px 18px',
                  background: '#4F46E5',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: '2px 2px 0 #0B0F19',
                }}
              >
                {generatingCerts ? 'Issuing Certificates…' : 'Mint Official Certificates'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GRAND FINALE JURY DELIBERATION TAB */}
      {panelTab === 'deliberation' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{
            background: '#FFFFFF',
            border: '1.5px solid #0B0F19',
            borderRadius: '16px',
            padding: '24px',
            boxShadow: '4px 4px 0 #0B0F19',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px', marginBottom: '18px' }}>
              <div>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#FF5500', fontWeight: 800 }}>
                  // STAGE JURY WAR ROOM
                </span>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', fontWeight: 800, margin: '4px 0', color: '#0B0F19' }}>
                  Final Stage Deliberation Matrix & Head-to-Head Comparison
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: '#64748B', maxWidth: '640px', lineHeight: 1.5 }}>
                  When contenders finish with razor-thin score margins, initialize a closed deliberation session. Compare radar rubrics side-by-side, inspect real-time jury head-to-head ballots, and certify the final podium.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  disabled={loadingDelib}
                  onClick={handleInitDeliberation}
                  style={{
                    padding: '9px 16px',
                    background: '#0B0F19',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '2px 2px 0 #FF5500',
                  }}
                >
                  {loadingDelib ? 'Seeding Finalists…' : '⚡ Initialize / Refresh Deliberation'}
                </button>
              </div>
            </div>

            {loadingDelib ? (
              <div style={{ padding: '36px', textAlign: 'center', color: '#64748B' }}>Loading deliberation session…</div>
            ) : !deliberationData ? (
              <div style={{ padding: '48px 24px', textAlign: 'center', background: '#F8FAFC', border: '1px dashed #CBD5E1', borderRadius: '12px' }}>
                <div style={{ fontSize: '32px', marginBottom: '8px' }}>⚖️</div>
                <h4 style={{ margin: '0 0 6px', fontSize: '16px', color: '#0B0F19' }}>No Active Deliberation Session</h4>
                <p style={{ margin: 0, fontSize: '13px', color: '#64748B' }}>
                  Click "Initialize Deliberation" above to auto-seed the top contenders into the War Room.
                </p>
              </div>
            ) : (
              <div>
                {/* Status Banner */}
                <div style={{
                  padding: '12px 16px',
                  borderRadius: '10px',
                  background: deliberationData.status === 'certified' ? '#DCFCE7' : '#FEF3C7',
                  border: `1px solid ${deliberationData.status === 'certified' ? '#86EFAC' : '#FDE68A'}`,
                  marginBottom: '20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: deliberationData.status === 'certified' ? '#166534' : '#92400E' }}>
                    Status: {deliberationData.status.toUpperCase()} • Session: {deliberationData.title}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748B', fontFamily: "'JetBrains Mono', monospace" }}>
                    Jury Ballots Cast: {deliberationData.votesCount || 0}
                  </div>
                </div>

                {/* Side-by-Side Contenders Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '24px' }}>
                  {(deliberationData.topSquads || []).map((squad: any, idx: number) => {
                    const totalVotes = deliberationData.votesCount || 0;
                    const squadVotes = squad.headToHeadVotes || 0;
                    const votePct = totalVotes > 0 ? Math.round((squadVotes / totalVotes) * 100) : 0;

                    return (
                      <div
                        key={squad.id}
                        style={{
                          background: '#FFFFFF',
                          border: '1.5px solid #0B0F19',
                          borderRadius: '14px',
                          padding: '20px',
                          boxShadow: '3px 3px 0 #0B0F19',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: '14px',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#4F46E5', fontFamily: "'JetBrains Mono', monospace" }}>
                              CONTENDER #{idx + 1}
                            </span>
                            <span style={{ fontSize: '11px', color: '#64748B' }}>
                              📍 {squad.tableNumber || 'Desk TBA'}
                            </span>
                          </div>

                          <h4 style={{ margin: '0 0 4px', fontSize: '20px', fontWeight: 800, color: '#0B0F19' }}>
                            {squad.name}
                          </h4>
                          <div style={{ fontSize: '12px', color: '#FF5500', fontWeight: 700, marginBottom: '12px' }}>
                            Track: {squad.track} • Project: {squad.projectTitle}
                          </div>

                          {/* Multi-Axis Rubric Breakdown */}
                          <div style={{ background: '#F8FAFC', borderRadius: '10px', padding: '12px', border: '1px solid #E2E8F0' }}>
                            <div style={{ fontSize: '11px', fontWeight: 800, color: '#475569', marginBottom: '8px', fontFamily: "'JetBrains Mono', monospace" }}>
                              RADAR RUBRIC DIMENSIONS
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '12px' }}>
                              <div>Innovation: <strong>{squad.metrics?.innovation || 8.5}/10</strong></div>
                              <div>Tech Depth: <strong>{squad.metrics?.technicalDepth || 9.0}/10</strong></div>
                              <div>Feasibility: <strong>{squad.metrics?.feasibility || 8.0}/10</strong></div>
                              <div>Impact: <strong>{squad.metrics?.impact || 8.5}/10</strong></div>
                              <div>Presentation: <strong>{squad.metrics?.presentation || 8.5}/10</strong></div>
                            </div>
                          </div>
                        </div>

                        {/* Head-to-Head Vote Tally Bar */}
                        <div style={{ paddingTop: '12px', borderTop: '1px solid #E2E8F0' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                            <span>Jury Head-to-Head Votes:</span>
                            <strong>{squadVotes} ({votePct}%)</strong>
                          </div>
                          <div style={{ height: '8px', background: '#E2E8F0', borderRadius: '4px', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${votePct}%`, background: '#FF5500', borderRadius: '4px', transition: 'width 0.3s ease' }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Final Deliberation Certification Footer */}
                {deliberationData.status !== 'certified' ? (
                  <div style={{ padding: '20px', background: '#0B0F19', color: '#FFFFFF', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
                    <div>
                      <h4 style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 800, color: '#FFFFFF' }}>
                        Ready to Certify Final Podium?
                      </h4>
                      <p style={{ margin: 0, fontSize: '12px', color: '#94A3B8' }}>
                        Certifying will seal the War Room decision, lock the deliberation leaderboard, and generate ceremony presentation assets.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={certifyingDelib}
                      onClick={handleCertifyDeliberation}
                      style={{
                        padding: '10px 22px',
                        background: '#FF5500',
                        color: '#FFFFFF',
                        border: 'none',
                        borderRadius: '8px',
                        fontSize: '13px',
                        fontWeight: 800,
                        cursor: 'pointer',
                        boxShadow: '2px 2px 0 #FFFFFF',
                      }}
                    >
                      {certifyingDelib ? 'Certifying Podium…' : '🏆 Certify Final Deliberation Podium'}
                    </button>
                  </div>
                ) : (
                  <div style={{ padding: '16px 20px', background: '#DCFCE7', border: '1px solid #86EFAC', borderRadius: '12px', color: '#166534', fontWeight: 700, fontSize: '14px' }}>
                    ✓ Grand Finale Deliberation Podium has been certified and locked!
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

