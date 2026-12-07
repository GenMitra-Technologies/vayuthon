import DashboardLoader from '../../DashboardLoader';
import DashboardTable from '../../DashboardTable';
import DashboardStatus from '../../DashboardStatus';
import React, { useState, useEffect, useRef } from 'react';

interface Criterion {
  key: string;
  label: string;
  max: number;
}

interface AdminPresentationPanelProps {
  apiBase: string;
  token?: string | null;
}

export default function AdminPresentationPanel({ apiBase, token }: AdminPresentationPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const overviewRequest = useRef(0);
  const overviewInFlight = useRef(false);
  const listRequest = useRef(0);
  const configDirty = useRef(false);
  const configSaving = useRef(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // State from server
  const [enabled, setEnabled] = useState(false);
  const [published, setPublished] = useState(false);
  const [, setPresentingTeamId] = useState<string | null>(null);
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
  const [panelTab, setPanelTab] = useState<'stages' | 'ranking' | 'scoresheet'>('stages');
  const [stages, setStages] = useState<any[]>([]);
  const [masterSheet, setMasterSheet] = useState<any[]>([]);
  const [stagesState, setStagesState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [scoresState, setScoresState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [newStageName, setNewStageName] = useState('');
  const [newVenueName, setNewVenueName] = useState('');
  const [newTrackTheme, setNewTrackTheme] = useState('');

  const getAuthToken = () => token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  const fetchStagesAndScores = async () => {
    const request = ++listRequest.current;
    const headers = { Authorization: `Bearer ${getAuthToken()}` };
    const loadList = async (path: string, key: string, update: (rows: any[]) => void,
      setState: (status: 'loading' | 'ready' | 'error') => void) => {
      try {
        const res = await fetch(`${apiBase}${path}`, { headers, signal: AbortSignal.timeout(5000) });
        const data = await res.json();
        if (!res.ok || data?.success === false || !Array.isArray(data?.[key])) throw new Error('Unable to load data.');
        if (request === listRequest.current) { update(data[key]); setState('ready'); }
      } catch {
        if (request === listRequest.current) setState('error');
      }
    };
    await Promise.all([
      loadList('/api/admin/stages', 'stages', setStages, setStagesState),
      loadList('/api/admin/presentation/master-scoresheet', 'masterSheet', setMasterSheet, setScoresState),
    ]);
  };

  const fetchOverview = async (quiet = false, afterWrite = false) => {
    if (overviewInFlight.current && !afterWrite && quiet) return;
    const request = ++overviewRequest.current;
    overviewInFlight.current = true;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/presentation`, {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
        signal: AbortSignal.timeout(5000),
      });
      const data = await res.json();
      if (!res.ok || data?.success !== true) throw new Error(data?.error || 'Failed to load presentation overview.');
      if (request !== overviewRequest.current) return;
      setOverviewLoaded(true);
      setOverviewError('');
      setPublished(Boolean(data.published));
      setPresentingTeamId(data.presentingTeamId || null);
      setPresentingTeam(data.presentingTeam || null);
      setConfirmedTeams(data.confirmedTeams || []);
      setCurrentStats(data.currentStats || { ballotCount: 0, eligibleVoterCount: 0, averageScore: null, criteriaAverages: {} });
      setAllTeamsSummary(data.allTeamsSummary || []);

      if (!configDirty.current && !configSaving.current) {
        setEnabled(Boolean(data.enabled));
        const cfg = data.config || {};
        const max = cfg.scale_max || cfg.scaleMax || 10;
        setScaleMax(max);
        setRankingMode(cfg.mode === 'multiple' ? 'multiple' : 'single');
        setAllowFeedback(cfg.allow_feedback !== false && cfg.allowFeedback !== false);
        setCriteria(Array.isArray(cfg.criteria) && cfg.criteria.length > 0
          ? cfg.criteria : [{ key: 'overall', label: 'Overall Project Rating', max }]);
      }
      await fetchStagesAndScores();
    } catch (error) {
      if (request === overviewRequest.current) {
        setOverviewError(error instanceof Error ? error.message : 'Unable to load presentation controls.');
      }
    } finally {
      if (request === overviewRequest.current) {
        overviewInFlight.current = false;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    configDirty.current = false;
    setOverviewLoaded(false);
    void fetchOverview();
    const interval = setInterval(() => void fetchOverview(true), 6000);
    return () => {
      clearInterval(interval);
      overviewRequest.current++;
      listRequest.current++;
      overviewInFlight.current = false;
    };
  }, [apiBase, token]);

  const staleOverview = !overviewLoaded || Boolean(overviewError);
  const markDraft = () => { configDirty.current = true; };

  const handleSetActivePresenter = async (teamId: string | null) => {
    if (staleOverview || switching) return;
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
        void fetchOverview(true, true);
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
    if (staleOverview || publishing) return;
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
        void fetchOverview(true, true);
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to update publication status.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveConfig = async (e: React.SubmitEvent) => {
    e.preventDefault();
    if (staleOverview || configSaving.current) return;
    configSaving.current = true;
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
        configDirty.current = false;
        configSaving.current = false;
        void fetchOverview(true, true);
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to save configuration.' });
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      configSaving.current = false;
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

  if (loading && !overviewLoaded) {
    return (
      <DashboardLoader>Loading presentation controls…</DashboardLoader>
    );
  }

  if (!overviewLoaded) return <section className="dashboard-panel">
    <h2 className="dashboard-panel-title">Presentation controls unavailable</h2>
    <p role="alert">{overviewError || 'Could not load presentation controls.'}</p>
    <button type="button" className="btn-builder-orange" onClick={() => void fetchOverview()}>Retry presentation controls</button>
  </section>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Live stage and audience voting controls */}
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
            disabled={publishing || staleOverview}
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

      {overviewError && <div className="dashboard-alert" role="alert">
        Presentation overview could not be refreshed. Live actions are paused until it reloads.
        <button type="button" className="btn-builder-white" onClick={() => void fetchOverview()}>Retry presentation controls</button>
      </div>}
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

      {/* Presentation sections */}
      <div className="dashboard-tab-row admin-presentation-tabs" role="tablist" aria-label="Presentation sections" style={{ borderBottom: '2px solid #E2E8F0', paddingBottom: '10px' }}>
        <button
          type="button"
          role="tab"
          aria-selected={panelTab === 'stages'}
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
          🎪 Stages & Panels{stagesState === 'ready' ? ` (${stages.length})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={panelTab === 'ranking'}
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
          role="tab"
          aria-selected={panelTab === 'scoresheet'}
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
                  maxLength={100} minLength={2}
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
                  maxLength={100} minLength={2}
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
                  maxLength={100}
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
              disabled={stagesState !== 'ready'}
              onClick={async () => {
                if (stagesState !== 'ready') return;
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

          {stagesState === 'error' && <div className="dashboard-alert" role="alert">
            Stage data is temporarily unavailable.
            <button type="button" className="btn-builder-white" onClick={() => void fetchStagesAndScores()}>Retry stages</button>
          </div>}
          {/* Stages Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
            {(stagesState === 'ready' ? stages : []).map((st) => (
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
                  <DashboardStatus tone={st.status === 'LIVE' ? 'success' : 'neutral'}>{st.status}</DashboardStatus>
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
                    disabled={staleOverview}
                    onChange={async (e) => {
                      if (staleOverview) return;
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
              disabled={scoresState !== 'ready'}
              onClick={() => {
                if (scoresState !== 'ready') return;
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

          {scoresState === 'error' && <div className="dashboard-alert" role="alert">
            Scoresheet could not be loaded.
            <button type="button" className="btn-builder-white" onClick={() => void fetchStagesAndScores()}>Retry scoresheet</button>
          </div>}
          {scoresState === 'ready' && <DashboardTable label="Jury and peer scoresheet" minWidth={650}>
            <thead>
              <tr>
                <th scope="col">SQUAD</th>
                <th scope="col">STAGE / VENUE</th>
                <th scope="col">JURY COUNT</th>
                <th scope="col">JURY AVG (100)</th>
                <th scope="col">PEER BALLOTS</th>
                <th scope="col">PEER AVG (10)</th>
              </tr>
            </thead>
            <tbody>
              {masterSheet.map((m) => (
                <tr key={m.teamId}>
                  <td style={{ fontWeight: 700, color: '#0B0F19' }}>
                    {m.teamName}
                    <div style={{ fontSize: '11px', color: '#64748B', fontWeight: 400 }}>{m.problemStatement?.slice(0, 45)}...</div>
                  </td>
                  <td style={{ fontSize: '12px', color: '#475569' }}>
                    {m.stage ? `${m.stage.name} (${m.stage.venue})` : '—'}
                  </td>
                  <td style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                    {m.juryMetrics?.evaluationsCount || 0}
                  </td>
                  <td style={{ fontWeight: 800, color: '#4338CA', fontFamily: "'JetBrains Mono', monospace" }}>
                    {m.juryMetrics?.averageTotal != null ? `${m.juryMetrics.averageTotal} / 100` : '—'}
                  </td>
                  <td style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                    {m.peerMetrics?.ballotCount || 0}
                  </td>
                  <td style={{ fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace" }}>
                    {m.peerMetrics?.averageScore != null ? `${m.peerMetrics.averageScore} / 10` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </DashboardTable>}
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
                  disabled={switching || staleOverview}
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
                disabled={!selectedTeamId || switching || staleOverview}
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
      <form onSubmit={handleSaveConfig} onChangeCapture={markDraft} style={{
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
            disabled={saving}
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
                  disabled={saving}
                  onClick={() => { markDraft(); setScaleMax(s); }}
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
                aria-label="Rating scale maximum"
                disabled={saving}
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
                  disabled={saving}
                  checked={rankingMode === 'single'}
                  onChange={() => setRankingMode('single')}
                />
                Single Overall Rating (1 - {scaleMax})
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer', color: '#0B0F19' }}>
                <input
                  type="radio"
                  name="rankingMode"
                  disabled={saving}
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
                disabled={saving}
                onClick={() => { markDraft(); addCriterion(); }}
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
                    disabled={saving}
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
                      disabled={saving}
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
                      disabled={saving || criteria.length <= 1}
                      onClick={() => { markDraft(); removeCriterion(idx); }}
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
            disabled={saving}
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
            disabled={saving || staleOverview}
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
          <DashboardTable label="Presentation ballot results" minWidth={600}>
            <thead>
              <tr>
                <th scope="col">RANK</th>
                <th scope="col">SQUAD NAME</th>
                <th scope="col">PROBLEM STATEMENT</th>
                <th scope="col">BALLOTS</th>
                <th scope="col">AVG SCORE</th>
              </tr>
            </thead>
            <tbody>
              {[...allTeamsSummary]
                .sort((a, b) => b.averageScore - a.averageScore)
                .map((t, idx) => (
                  <tr key={t.teamId}>
                    <td style={{ fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                      #{idx + 1}
                    </td>
                    <td style={{ fontWeight: 700, color: '#0B0F19' }}>
                      {t.teamName}
                    </td>
                    <td style={{ color: '#475569' }}>
                      {t.problemStatement?.slice(0, 50)}...
                    </td>
                    <td style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                      {t.ballotCount}
                    </td>
                    <td style={{ fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace" }}>
                      {t.averageScore} / {scaleMax}
                    </td>
                  </tr>
                ))}
            </tbody>
          </DashboardTable>
        )}
      </div>
      </>
  )}



    </div>
  );
}

