import React, { useState, useEffect } from 'react';

interface JudgeSuiteProps {
  judgeTeams: any[];
  stageOpen: boolean | null;
  evaluatingTeamId: string | null;
  setEvaluatingTeamId: (id: string | null) => void;
  scoreInnov: number;
  setScoreInnov: (val: number) => void;
  scoreFeas: number;
  setScoreFeas: (val: number) => void;
  scoreImpact: number;
  setScoreImpact: (val: number) => void;
  scorePres: number;
  setScorePres: (val: number) => void;
  stageAssignment?: {
    assignedStages?: any[];
    primaryStage?: any;
    allStages?: any[];
  } | null;
  evalFeedback: string;
  setEvalFeedback: (val: string) => void;
  savingScore: boolean;
  onSaveEvaluation: (
    teamId: string,
    status?: 'draft' | 'submitted',
    structuredFeedback?: { strengths?: string; improvements?: string; nextSteps?: string; correctionReason?: string }
  ) => void;
}

const STRENGTH_PRESETS = [
  '✓ Working Live Prototype',
  '✓ Robust Hardware & Circuitry',
  '✓ Deep Technical Architecture',
  '✓ Novel AI / Vision Pipeline',
  '✓ Intuitive UI & Flow',
  '✓ Confident Squad Q&A Defense',
];

const IMPROVEMENT_PRESETS = [
  '⚠ Add Error Recovery Fallbacks',
  '⚠ Sensor Calibration Needed',
  '⚠ Optimize Latency / Response Time',
  '⚠ Harden API Auth & Edge Security',
  '⚠ Polish Mobile / Responsive Layout',
  '⚠ Add Automated Test Harness',
];

const NEXT_STEP_PRESETS = [
  '→ Stress Test Under 100+ Nodes',
  '→ Design Custom PCB & 3D Enclosure',
  '→ Conduct Live User Pilot',
  '→ Production Cloud Deployment',
  '→ File IP / Open-Source Release',
];

function parseTableNumber(tableStr?: string): number {
  if (!tableStr) return 9999;
  const match = tableStr.match(/\d+/);
  return match ? parseInt(match[0], 10) : 9999;
}

export default function JudgeSuite({
  judgeTeams,
  stageOpen,
  stageAssignment,
  evaluatingTeamId,
  setEvaluatingTeamId,
  scoreInnov,
  setScoreInnov,
  scoreFeas,
  setScoreFeas,
  scoreImpact,
  setScoreImpact,
  scorePres,
  setScorePres,
  evalFeedback,
  setEvalFeedback,
  savingScore,
  onSaveEvaluation,
}: JudgeSuiteProps) {
  // Mobile Roving search & filter
  const [filterQuery, setFilterQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'scored'>('all');
  const [sortBy, setSortBy] = useState<'floor' | 'pending' | 'name'>('floor');

  // Structured Feedback state
  const [correctionReason, setCorrectionReason] = useState('');
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');
  const [nextSteps, setNextSteps] = useState('');

  useEffect(() => setCorrectionReason(''), [evaluatingTeamId]);
  useEffect(() => { setEvaluatingTeamId(null); setCorrectionReason(''); }, [judgeTeams[0]?.roundId]);

  // 5-Minute In-Person Table Evaluation Timer
  const [timerSeconds, setTimerSeconds] = useState(300); // 5 mins
  const [timerRunning, setTimerRunning] = useState(false);
  const [lastScoredTeamId, setLastScoredTeamId] = useState<string | null>(null);

  // Grand Finale Deliberation Session
  const [deliberationSession, setDeliberationSession] = useState<any | null>(null);
  const [deliberationVote, setDeliberationVote] = useState<string>('');
  const [voteRationale, setVoteRationale] = useState<string>('');
  const [delibSubmitting, setDelibSubmitting] = useState<boolean>(false);
  const [delibSuccessMsg, setDelibSuccessMsg] = useState<string>('');

  useEffect(() => {
    let interval: any = null;
    if (timerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev - 1);
      }, 1000);
    } else if (timerSeconds === 0) {
      setTimerRunning(false);
    }
    return () => clearInterval(interval);
  }, [timerRunning, timerSeconds]);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    '';
  const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;

  useEffect(() => {
    fetch(`${apiBase}/api/judge/deliberation/current`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.session) {
          setDeliberationSession(d.session);
        }
      })
      .catch(() => {});
  }, [token]);

  const handleCastDeliberationVote = async (squadId: string) => {
    if (!deliberationSession) return;
    setDelibSubmitting(true);
    setDelibSuccessMsg('');
    try {
      const res = await fetch(`${apiBase}/api/judge/deliberation/vote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          deliberationId: deliberationSession.id,
          selectedSquadId: squadId,
          rationale: voteRationale || 'Superior technical depth and prototype execution.',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Vote failed');
      setDeliberationVote(squadId);
      setDelibSuccessMsg('Your Grand Finale deliberation vote has been recorded!');
    } catch (err: any) {
      alert(err.message || 'Error casting vote');
    } finally {
      setDelibSubmitting(false);
    }
  };

  const addFeedbackChip = (setter: React.Dispatch<React.SetStateAction<string>>, current: string, chip: string) => {
    if (!current) {
      setter(chip);
    } else if (!current.includes(chip)) {
      setter(`${current}; ${chip}`);
    }
  };

  if (stageOpen === false) {
    return (
      <section className="judge-locked-state">
        <div className="judge-locked-icon" aria-hidden="true">⌁</div>
        <div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#FF5500', fontWeight: 800 }}>
            SCORING UNAVAILABLE
          </div>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', margin: '4px 0 8px' }}>
            This evaluation round is not open
          </h2>
          <p style={{ color: '#64748B', fontSize: '13.5px' }}>
            Organizers must open the evaluation round before marks can be entered. Use Final Winners Selection for deliberation when final scoring has closed.
          </p>
        </div>
      </section>
    );
  }

  // Filter squads
  const filteredTeams = (judgeTeams || []).filter((t) => {
    const q = filterQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      t.teamName.toLowerCase().includes(q) ||
      (t.tableNumber && t.tableNumber.toLowerCase().includes(q)) ||
      (t.domainTags && t.domainTags.some((d: string) => d.toLowerCase().includes(q)));
    if (!matchesSearch) return false;
    if (statusFilter === 'pending') return !t.myEvaluation || t.myEvaluation.status === 'draft';
    if (statusFilter === 'scored') return t.myEvaluation && t.myEvaluation.status === 'submitted';
    return true;
  });

  // Sort squads
  const sortedTeams = [...filteredTeams].sort((a, b) => {
    if (sortBy === 'floor') {
      const numA = parseTableNumber(a.tableNumber);
      const numB = parseTableNumber(b.tableNumber);
      if (numA !== numB) return numA - numB;
      return a.teamName.localeCompare(b.teamName);
    }
    if (sortBy === 'pending') {
      const aScored = a.myEvaluation && a.myEvaluation.status === 'submitted' ? 1 : 0;
      const bScored = b.myEvaluation && b.myEvaluation.status === 'submitted' ? 1 : 0;
      if (aScored !== bScored) return aScored - bScored;
      return parseTableNumber(a.tableNumber) - parseTableNumber(b.tableNumber);
    }
    return a.teamName.localeCompare(b.teamName);
  });

  const evaluatedCount = (judgeTeams || []).filter((t) => t.myEvaluation && t.myEvaluation.status === 'submitted').length;
  const totalCount = judgeTeams?.length || 0;
  const pendingCount = totalCount - evaluatedCount;

  // Find next un-scored table in walking order
  const nextPendingSquad = (judgeTeams || []).find(
    (t) => (!t.myEvaluation || t.myEvaluation.status !== 'submitted') && t.id !== evaluatingTeamId
  );

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="judge-workspace" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="dashboard-panel" style={{ padding: 16 }}><strong>{judgeTeams[0]?.roundKind === 'final' ? 'Final jury · fresh scorecards' : 'Floor evaluation · shortlist round'}</strong><p style={{ fontSize: 13 }}>Floor and final marks are stored separately. Only submitted scorecards count. Corrections to submitted marks require a reason.</p></div>
      {/* Grand Finale Jury Deliberation Ballot (When Active) */}
      {deliberationSession && deliberationSession.status === 'active' && (
        <div style={{
          background: '#0B0F19',
          color: '#FFFFFF',
          borderRadius: '16px',
          padding: '24px',
          boxShadow: '4px 4px 0 #FF5500',
          border: '1.5px solid #FF5500',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>⚖️</span>
              <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                Final Winners Selection
              </h3>
            </div>
            <span style={{ padding: '3px 10px', background: '#FF5500', borderRadius: '4px', fontSize: '11px', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
              VOTING ACTIVE
            </span>
          </div>

          <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#94A3B8', lineHeight: 1.5 }}>
            Judges are choosing the final champions among the top-ranked teams. Cast your vote below to select the winner.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px', marginBottom: '16px' }}>
            {(deliberationSession.topSquads || []).map((squad: any) => {
              const isSelected = deliberationVote === squad.id;
              return (
                <div
                  key={squad.id}
                  style={{
                    background: isSelected ? '#1E293B' : '#111827',
                    border: isSelected ? '2px solid #FF5500' : '1px solid #334155',
                    borderRadius: '12px',
                    padding: '16px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '10px', color: '#94A3B8', fontFamily: "'JetBrains Mono', monospace" }}>
                      {squad.track?.toUpperCase() || 'TRACK'} • {squad.tableNumber || 'Desk TBA'}
                    </span>
                    <h4 style={{ margin: '4px 0 2px', fontSize: '16px', fontWeight: 800, color: '#FFFFFF' }}>
                      {squad.name}
                    </h4>
                    <p style={{ margin: 0, fontSize: '12px', color: '#CBD5E1' }}>
                      {squad.projectTitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={delibSubmitting}
                    onClick={() => handleCastDeliberationVote(squad.id)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '6px',
                      background: isSelected ? '#FF5500' : '#FFFFFF',
                      color: isSelected ? '#FFFFFF' : '#0B0F19',
                      border: 'none',
                      fontSize: '12px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {isSelected ? '✓ Voted for this Team' : `Vote for ${squad.name}`}
                  </button>
                </div>
              );
            })}
          </div>

          {delibSuccessMsg && (
            <div style={{ padding: '10px 14px', background: '#064E3B', borderRadius: '8px', color: '#6EE7B7', fontSize: '12.5px', fontWeight: 700 }}>
              ✓ Your vote has been recorded!
            </div>
          )}
        </div>
      )}

      {/* Main Floor Guidance & Progress Banner */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 28px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                color: '#4F46E5',
                fontWeight: 800,
                background: '#EEF2FF',
                padding: '3px 8px',
                borderRadius: '4px',
              }}>
                📍 TABLE-BY-TABLE EVALUATION
              </span>
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '11px',
                color: '#15803D',
                fontWeight: 800,
                background: '#DCFCE7',
                padding: '3px 8px',
                borderRadius: '4px',
              }}>
                5-MINUTE TABLE VISIT
              </span>
            </div>

            <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, margin: '6px 0 4px', color: '#0B0F19' }}>
              Table-by-Table Scoring
            </h2>
            <p style={{ margin: 0, fontSize: '13px', color: '#64748B', maxWidth: '640px', lineHeight: 1.5 }}>
              Walk directly to each team's table. Watch their working prototype demo, ask questions, and score them using the scorecard below.
            </p>
          </div>

          {/* Progress Card */}
          <div style={{
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '12px',
            padding: '12px 18px',
            textAlign: 'right',
            minWidth: '200px',
          }}>
            <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 700, textTransform: 'uppercase', display: 'block' }}>
              Your Progress
            </span>
            <div style={{ fontSize: '20px', fontWeight: 800, color: evaluatedCount === totalCount && totalCount > 0 ? '#16A34A' : '#0B0F19', fontFamily: "'JetBrains Mono', monospace" }}>
              {evaluatedCount} / {totalCount} Tables
            </div>
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
              {pendingCount > 0 ? `⏳ ${pendingCount} tables left (~${pendingCount * 5}m)` : '🎉 All assigned tables evaluated!'}
            </div>
          </div>
        </div>

        {/* Next Table Quick Dispatch Callout */}
        {nextPendingSquad && (
          <div style={{
            marginTop: '16px',
            padding: '12px 16px',
            background: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: '10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>👉</span>
              <div>
                <strong style={{ fontSize: '13px', color: '#92400E' }}>
                  Next Table to Visit: {nextPendingSquad.tableNumber || 'Table TBA'} — "{nextPendingSquad.teamName}"
                </strong>
                <div style={{ fontSize: '11.5px', color: '#78350F' }}>
                  {nextPendingSquad.problemStatement}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setEvaluatingTeamId(nextPendingSquad.id);
                setTimerSeconds(300);
                setTimerRunning(false);
                const el = document.getElementById(`table-card-${nextPendingSquad.id}`);
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              style={{
                padding: '7px 14px',
                background: '#FF5500',
                color: '#FFFFFF',
                borderRadius: '8px',
                border: 'none',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Go to this table →
            </button>
          </div>
        )}

        {/* Table Walking Hopper Bar */}
        <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '8px', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
            JUMP TO TABLE:
          </div>
          <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '6px' }}>
            {sortedTeams.map((t, idx) => {
              const isSubmitted = t.myEvaluation?.status === 'submitted';
              const isEvaluating = evaluatingTeamId === t.id;
              const tableLabel = t.tableNumber || `Table ${idx + 1}`;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setEvaluatingTeamId(t.id);
                    const el = document.getElementById(`table-card-${t.id}`);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  style={{
                    flexShrink: 0,
                    padding: '6px 12px',
                    borderRadius: '20px',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    fontFamily: "'JetBrains Mono', monospace",
                    background: isEvaluating ? '#1E1B4B' : isSubmitted ? '#DCFCE7' : '#FEF3C7',
                    color: isEvaluating ? '#FFFFFF' : isSubmitted ? '#166534' : '#92400E',
                    border: `1.5px solid ${isEvaluating ? '#4F46E5' : isSubmitted ? '#86EFAC' : '#FDE68A'}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: isEvaluating ? '0 0 0 2px #4F46E5' : 'none',
                  }}
                >
                  <span>📍 {tableLabel}</span>
                  <span>{isSubmitted ? '✓' : isEvaluating ? '▶' : '⏳'}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filter, Search & Floor Sort Bar */}
        <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="🔍 Find Table # (e.g. 14), team name, or category..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            style={{
              flex: '1 1 200px',
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              fontSize: '13px',
            }}
          />

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748B' }}>Sort:</span>
            <select
              value={sortBy}
              onChange={(e: any) => setSortBy(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px', fontWeight: 600 }}
            >
              <option value="floor">🚶 Walking Order (Table 1 to Last)</option>
              <option value="pending">⏳ Unevaluated First</option>
              <option value="name">🔤 Team Name (A-Z)</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                background: statusFilter === 'all' ? '#0B0F19' : '#FFFFFF',
                color: statusFilter === 'all' ? '#FFFFFF' : '#0B0F19',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              All ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('pending')}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                background: statusFilter === 'pending' ? '#B45309' : '#FFFFFF',
                color: statusFilter === 'pending' ? '#FFFFFF' : '#B45309',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('scored')}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                background: statusFilter === 'scored' ? '#15803D' : '#FFFFFF',
                color: statusFilter === 'scored' ? '#FFFFFF' : '#15803D',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Completed ({evaluatedCount})
            </button>
          </div>
        </div>
      </div>

      {/* Squad Table Cards */}
      {sortedTeams.length === 0 ? (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '16px',
          padding: '36px 24px',
          textAlign: 'center',
          color: '#64748B',
        }}>
          No squads matched the current table search or filter.
        </div>
      ) : (
        sortedTeams.map((t) => {
          const isEvaluating = evaluatingTeamId === t.id;
          const isSubmitted = t.myEvaluation?.status === 'submitted';
          const tableLabel = t.tableNumber || 'Table TBA';

          return (
            <div
              key={t.id}
              id={`table-card-${t.id}`}
              style={{
                background: '#FFFFFF',
                border: isEvaluating ? '2px solid #4F46E5' : isSubmitted ? '1.5px solid #86EFAC' : '1px solid #CBD5E1',
                borderRadius: '16px',
                padding: '24px',
                boxShadow: isEvaluating ? '0 0 0 3px rgba(79, 70, 229, 0.15), 4px 4px 0 #0B0F19' : '3px 3px 0 #0B0F19',
                transition: 'all 0.15s ease',
              }}
            >
              {/* Header with Table Badge & Domain Match */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                    <span style={{
                      fontSize: '13px',
                      fontWeight: 800,
                      padding: '4px 12px',
                      borderRadius: '6px',
                      background: '#FEF3C7',
                      color: '#92400E',
                      border: '1.5px solid #FDE68A',
                      fontFamily: "'JetBrains Mono', monospace",
                    }}>
                      📍 {tableLabel}
                    </span>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: '#F1F5F9', border: '1px solid #CBD5E1', color: '#475569' }}>
                      {t.medium?.toUpperCase()}
                    </span>
                    {t.matchedExpertise && t.matchedExpertise.length > 0 ? (
                      <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE' }}>
                        🎯 Domain Match ({t.matchedExpertise.join(', ')})
                      </span>
                    ) : (
                      <span style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', borderRadius: '6px', background: '#F8FAFC', color: '#64748B', border: '1px solid #E2E8F0' }}>
                        🔍 Floor Generalist
                      </span>
                    )}
                  </div>

                  <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, margin: '6px 0 4px', color: '#0B0F19' }}>
                    {t.teamName}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '13.5px', color: '#475569', lineHeight: 1.45 }}>
                    <strong style={{ color: '#1E293B' }}>Problem:</strong> {t.problemStatement}
                  </p>

                  {t.domainTags && t.domainTags.length > 0 && (
                    <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                      {t.domainTags.map((d: string) => (
                        <span key={d} style={{ fontSize: '10.5px', background: '#F1F5F9', color: '#475569', padding: '1px 6px', borderRadius: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                          #{d}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {isSubmitted ? (
                    <span style={{ fontSize: '12px', fontWeight: 800, padding: '6px 12px', borderRadius: '6px', background: '#DCFCE7', color: '#15803D', border: '1px solid #86EFAC', fontFamily: "'JetBrains Mono', monospace" }}>
                      ✓ SCORED: {t.myEvaluation.total_score}/100
                    </span>
                  ) : t.myEvaluation?.status === 'draft' ? (
                    <span style={{ fontSize: '12px', fontWeight: 800, padding: '6px 12px', borderRadius: '6px', background: '#FEF3C7', color: '#B45309', border: '1px solid #FDE68A', fontFamily: "'JetBrains Mono', monospace" }}>
                      ✎ DRAFT SAVED
                    </span>
                  ) : (
                    <span style={{ fontSize: '12px', fontWeight: 800, padding: '6px 12px', borderRadius: '6px', background: '#F8FAFC', color: '#64748B', border: '1px solid #CBD5E1', fontFamily: "'JetBrains Mono', monospace" }}>
                      ⏳ NEEDS EVALUATION
                    </span>
                  )}
                </div>
              </div>

              {/* Working Prototype Links & Brief */}
              {t.submission ? (
                <div style={{ marginTop: '14px', padding: '12px 16px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', fontSize: '13px' }}>
                  <div style={{ fontWeight: 800, marginBottom: '4px', color: '#0B0F19' }}>
                    Project: {t.submission.title}
                  </div>
                  <p style={{ margin: '0 0 10px', color: '#475569', fontSize: '12.5px', lineHeight: 1.45 }}>{t.submission.summary}</p>
                  <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    {t.submission.github_url && (
                      <a href={t.submission.github_url} target="_blank" rel="noopener noreferrer" style={{ color: '#4F46E5', fontWeight: 700, textDecoration: 'none', fontSize: '12.5px' }}>
                        ↗ GitHub Code
                      </a>
                    )}
                    {t.submission.live_demo_url && (
                      <a href={t.submission.live_demo_url} target="_blank" rel="noopener noreferrer" style={{ color: '#059669', fontWeight: 700, textDecoration: 'none', fontSize: '12.5px' }}>
                        ↗ Live Website/App
                      </a>
                    )}
                    {t.submission.demo_video_url && (
                      <a href={t.submission.demo_video_url} target="_blank" rel="noopener noreferrer" style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'none', fontSize: '12.5px' }}>
                        ↗ Demo Video
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: '12px', fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                  Links not submitted online yet. Review the project directly on the team's laptop or hardware setup.
                </div>
              )}

              {/* In-Person Table Evaluation Workspace */}
              {isEvaluating ? (
                <div style={{ marginTop: '18px', padding: '20px', background: '#F8FAFF', borderRadius: '12px', border: '1.5px solid #C7D2FE' }}>
                  {/* Table Pitch & Demo Timer Bar */}
                  <div style={{
                    background: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    marginBottom: '16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                  }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '16px' }}>⏱️</span>
                        <strong style={{ fontSize: '13px', color: '#1E1B4B' }}>
                          5-Minute Visit Timer:
                        </strong>
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          background: timerSeconds > 120 ? '#DCFCE7' : timerSeconds > 60 ? '#FEF3C7' : '#FEE2E2',
                          color: timerSeconds > 120 ? '#166534' : timerSeconds > 60 ? '#92400E' : '#991B1B',
                        }}>
                          {timerSeconds > 120 ? '3m Demo' : '2m Questions & Answers'}
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                        Helps ensure every team gets fair time so you finish your rounds on schedule.
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '22px',
                        fontWeight: 800,
                        color: timerSeconds > 120 ? '#15803D' : timerSeconds > 60 ? '#D97706' : '#DC2626',
                      }}>
                        {formatTimer(timerSeconds)}
                      </div>

                      <button
                        type="button"
                        onClick={() => setTimerRunning(!timerRunning)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '6px',
                          border: 'none',
                          background: timerRunning ? '#EF4444' : '#10B981',
                          color: '#FFFFFF',
                          fontSize: '12px',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {timerRunning ? '⏸ Pause' : '▶ Start'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setTimerSeconds(300);
                        }}
                        style={{
                          padding: '6px 10px',
                          borderRadius: '6px',
                          border: '1px solid #CBD5E1',
                          background: '#FFFFFF',
                          fontSize: '12px',
                          cursor: 'pointer',
                          color: '#64748B',
                        }}
                      >
                        ↻ 5m
                      </button>
                    </div>
                  </div>

                  {/* 4 Rubric Pillars (25 pts each = 100 max) */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                    <h4 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, color: '#312E81' }}>
                      Scorecard (Out of 100)
                    </h4>
                    <span style={{ fontSize: '11px', color: '#4338CA', fontFamily: "'JetBrains Mono', monospace", fontWeight: 700 }}>
                      Quick Marks: 10 / 15 / 20 / 25
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px', marginBottom: '18px' }}>
                    {/* Criterion 1 */}
                    <div style={{ background: '#FFFFFF', padding: '12px', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'JetBrains Mono', monospace" }}>
                        1. IDEA & INNOVATION (0–25)
                      </label>
                      <span style={{ display: 'block', fontSize: '11px', color: '#64748B', marginBottom: '6px' }}>
                        Is the idea creative, ambitious, and original?
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scoreInnov}
                          onChange={(e) => setScoreInnov(Math.min(25, Math.max(0, Number(e.target.value))))}
                          style={{ width: '60px', padding: '6px 8px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '15px', textAlign: 'center' }}
                        />
                        <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
                          {[10, 15, 20, 25].map((pts) => (
                            <button
                              key={pts}
                              type="button"
                              onClick={() => setScoreInnov(pts)}
                              style={{
                                flex: 1,
                                padding: '4px 0',
                                borderRadius: '4px',
                                border: '1px solid #CBD5E1',
                                background: scoreInnov === pts ? '#4F46E5' : '#F8FAFC',
                                color: scoreInnov === pts ? '#FFFFFF' : '#334155',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {pts}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Criterion 2 */}
                    <div style={{ background: '#FFFFFF', padding: '12px', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'JetBrains Mono', monospace" }}>
                        2. TECHNICAL EFFORT (0–25)
                      </label>
                      <span style={{ display: 'block', fontSize: '11px', color: '#64748B', marginBottom: '6px' }}>
                        How well is the prototype engineered and structured?
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scoreFeas}
                          onChange={(e) => setScoreFeas(Math.min(25, Math.max(0, Number(e.target.value))))}
                          style={{ width: '60px', padding: '6px 8px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '15px', textAlign: 'center' }}
                        />
                        <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
                          {[10, 15, 20, 25].map((pts) => (
                            <button
                              key={pts}
                              type="button"
                              onClick={() => setScoreFeas(pts)}
                              style={{
                                flex: 1,
                                padding: '4px 0',
                                borderRadius: '4px',
                                border: '1px solid #CBD5E1',
                                background: scoreFeas === pts ? '#4F46E5' : '#F8FAFC',
                                color: scoreFeas === pts ? '#FFFFFF' : '#334155',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {pts}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Criterion 3 */}
                    <div style={{ background: '#FFFFFF', padding: '12px', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'JetBrains Mono', monospace" }}>
                        3. WORKING DEMO (0–25)
                      </label>
                      <span style={{ display: 'block', fontSize: '11px', color: '#64748B', marginBottom: '6px' }}>
                        Does the prototype work smoothly at the desk?
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scorePres}
                          onChange={(e) => setScorePres(Math.min(25, Math.max(0, Number(e.target.value))))}
                          style={{ width: '60px', padding: '6px 8px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '15px', textAlign: 'center' }}
                        />
                        <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
                          {[10, 15, 20, 25].map((pts) => (
                            <button
                              key={pts}
                              type="button"
                              onClick={() => setScorePres(pts)}
                              style={{
                                flex: 1,
                                padding: '4px 0',
                                borderRadius: '4px',
                                border: '1px solid #CBD5E1',
                                background: scorePres === pts ? '#4F46E5' : '#F8FAFC',
                                color: scorePres === pts ? '#FFFFFF' : '#334155',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {pts}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Criterion 4 */}
                    <div style={{ background: '#FFFFFF', padding: '12px', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 800, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'JetBrains Mono', monospace" }}>
                        4. TEAM ANSWERS (0–25)
                      </label>
                      <span style={{ display: 'block', fontSize: '11px', color: '#64748B', marginBottom: '6px' }}>
                        Did the team explain their work and answer clearly?
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="number"
                          min={0}
                          max={25}
                          value={scoreImpact}
                          onChange={(e) => setScoreImpact(Math.min(25, Math.max(0, Number(e.target.value))))}
                          style={{ width: '60px', padding: '6px 8px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '15px', textAlign: 'center' }}
                        />
                        <div style={{ display: 'flex', gap: '4px', flex: 1 }}>
                          {[10, 15, 20, 25].map((pts) => (
                            <button
                              key={pts}
                              type="button"
                              onClick={() => setScoreImpact(pts)}
                              style={{
                                flex: 1,
                                padding: '4px 0',
                                borderRadius: '4px',
                                border: '1px solid #CBD5E1',
                                background: scoreImpact === pts ? '#4F46E5' : '#F8FAFC',
                                color: scoreImpact === pts ? '#FFFFFF' : '#334155',
                                fontSize: '11px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {pts}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Fast Feedback Chips for Mobile Judges */}
                  <div style={{ background: '#FFFFFF', padding: '14px', borderRadius: '10px', border: '1px solid #C7D2FE', marginBottom: '14px' }}>
                    <div style={{ fontWeight: 800, fontSize: '13px', color: '#3730A3', marginBottom: '2px' }}>
                      📝 Helpful Feedback for the Team (Shared after the hackathon)
                    </div>
                    <p style={{ margin: '0 0 10px', fontSize: '11.5px', color: '#64748B' }}>
                      Tap quick suggestions or write a brief note for the students.
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#166534', marginBottom: '4px' }}>
                          What they did well
                        </label>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px' }}>
                          {STRENGTH_PRESETS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => addFeedbackChip(setStrengths, strengths, p)}
                              style={{ padding: '2px 8px', borderRadius: '4px', background: '#DCFCE7', border: '1px solid #BBF7D0', color: '#166534', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                            >
                              + {p}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={strengths}
                          onChange={(e) => setStrengths(e.target.value)}
                          placeholder="e.g. Clean design, working hardware prototype, smooth demo"
                          style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#854D0E', marginBottom: '4px' }}>
                          What could be improved
                        </label>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px' }}>
                          {IMPROVEMENT_PRESETS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => addFeedbackChip(setImprovements, improvements, p)}
                              style={{ padding: '2px 8px', borderRadius: '4px', background: '#FEF9C3', border: '1px solid #FEF08A', color: '#854D0E', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                            >
                              + {p}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={improvements}
                          onChange={(e) => setImprovements(e.target.value)}
                          placeholder="e.g. Handle error cases gracefully, calibrate sensor readings"
                          style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#1E40AF', marginBottom: '4px' }}>
                          Suggestions for next steps
                        </label>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '6px' }}>
                          {NEXT_STEP_PRESETS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => addFeedbackChip(setNextSteps, nextSteps, p)}
                              style={{ padding: '2px 8px', borderRadius: '4px', background: '#DBEAFE', border: '1px solid #BFDBFE', color: '#1E40AF', fontSize: '10.5px', fontWeight: 600, cursor: 'pointer' }}
                            >
                              + {p}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={nextSteps}
                          onChange={(e) => setNextSteps(e.target.value)}
                          placeholder="e.g. Test with real users, package as open-source library"
                          style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Private Judge Notes */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748B', marginBottom: '4px', fontFamily: "'JetBrains Mono', monospace" }}>
                      🔒 PRIVATE NOTES FOR JUDGES (The team will not see this)
                    </label>
                    <textarea
                      rows={2}
                      value={evalFeedback}
                      onChange={(e) => setEvalFeedback(e.target.value)}
                      placeholder="Your private notes: 'Great demo, team understands their tech stack well'..."
                      style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                    />
                  </div>

                  {isSubmitted && <label style={{ display: 'grid', gap: 8, fontSize: 13 }}>Correction reason (required when changing a submitted scorecard)<textarea value={correctionReason} maxLength={500} rows={2} onChange={e => setCorrectionReason(e.target.value)} /></label>}
                  {/* Total & Action Buttons */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                    <div style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 800, fontSize: '18px', color: '#1E1B4B' }}>
                      TOTAL SCORE: {scoreInnov + scoreFeas + scoreImpact + scorePres} / 100
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setEvaluatingTeamId(null)}
                        style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        disabled={savingScore}
                        onClick={() =>
                          onSaveEvaluation(t.id, 'draft', {
                            strengths,
                            improvements,
                            nextSteps, correctionReason,
                          })
                        }
                        style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#B45309', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }}
                      >
                        Save Draft
                      </button>
                      <button
                        type="button"
                        disabled={savingScore}
                        onClick={() => {
                          setLastScoredTeamId(t.id);
                          onSaveEvaluation(t.id, 'submitted', {
                            strengths,
                            improvements,
                            nextSteps, correctionReason,
                          });
                        }}
                        className="btn-builder"
                        style={{ padding: '8px 18px', fontSize: '12.5px', background: '#FF5500', color: '#FFFFFF', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer' }}
                      >
                        {savingScore ? 'Submitting...' : '✓ Submit Score'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setEvaluatingTeamId(t.id);
                      setTimerSeconds(300);
                      setTimerRunning(false);
                      if (t.myEvaluation) {
                        setScoreInnov(t.myEvaluation.score_innovation ?? 20);
                        setScoreFeas(t.myEvaluation.score_feasibility ?? 20);
                        setScoreImpact(t.myEvaluation.score_impact ?? 20);
                        setScorePres(t.myEvaluation.score_presentation ?? 20);
                        setEvalFeedback(t.myEvaluation.private_feedback || '');
                        setStrengths(t.myEvaluation.feedback_strengths || '');
                        setImprovements(t.myEvaluation.feedback_improvements || '');
                        setNextSteps(t.myEvaluation.feedback_next_steps || '');
                      } else {
                        setScoreInnov(20);
                        setScoreFeas(20);
                        setScoreImpact(20);
                        setScorePres(20);
                        setEvalFeedback('');
                        setStrengths('');
                        setImprovements('');
                        setNextSteps('');
                      }
                    }}
                    className="btn-builder-white"
                    style={{
                      padding: '8px 18px',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      background: isSubmitted ? '#FFFFFF' : '#FF5500',
                      color: isSubmitted ? '#0B0F19' : '#FFFFFF',
                      border: isSubmitted ? '1px solid #CBD5E1' : 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                    }}
                  >
                    {isSubmitted ? '✎ Edit Scorecard' : `▶ Evaluate ${tableLabel}`}
                  </button>

                  <span style={{ fontSize: '11px', color: '#64748B' }}>
                    {isSubmitted ? 'Scorecard recorded' : 'Ready for in-person review'}
                  </span>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
