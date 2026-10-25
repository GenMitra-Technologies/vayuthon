import React, { useState } from 'react';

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
    structuredFeedback?: { strengths?: string; improvements?: string; nextSteps?: string }
  ) => void;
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

  // Structured Feedback state
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');
  const [nextSteps, setNextSteps] = useState('');

  if (stageOpen === false) {
    return (
      <section className="judge-locked-state">
        <div className="judge-locked-icon" aria-hidden="true">⌁</div>
        <div>
          <div className="judge-locked-eyebrow">// ROVING EVALUATION QUEUE</div>
          <h2>Jury evaluation is not open</h2>
          <p>Table-by-table scoring unlocks when an administrator moves the event to the <strong>FINAL_JURY</strong> stage. Assigned squads will appear here automatically.</p>
        </div>
      </section>
    );
  }

  // Filter squads
  const filteredTeams = (judgeTeams || []).filter((t) => {
    const matchesSearch =
      t.teamName.toLowerCase().includes(filterQuery.toLowerCase()) ||
      (t.tableNumber && t.tableNumber.toLowerCase().includes(filterQuery.toLowerCase())) ||
      (t.domainTags && t.domainTags.some((d: string) => d.toLowerCase().includes(filterQuery.toLowerCase())));
    if (!matchesSearch) return false;
    if (statusFilter === 'pending') return !t.myEvaluation || t.myEvaluation.status === 'draft';
    if (statusFilter === 'scored') return t.myEvaluation && t.myEvaluation.status === 'submitted';
    return true;
  });

  const evaluatedCount = (judgeTeams || []).filter((t) => t.myEvaluation && t.myEvaluation.status === 'submitted').length;
  const totalCount = judgeTeams?.length || 0;

  return (
    <div className="judge-workspace" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header & Roving Progress Bar */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 28px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#4F46E5', fontWeight: 700 }}>
              // MOBILE ROVING JURY CONSOLE
            </span>
            <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, margin: '2px 0 6px' }}>
              At-The-Table Evaluation & Feedback
            </h2>
            <p style={{ margin: 0, fontSize: '12px', color: '#64748B' }}>
              Walk between participant tables to review live demos, check technical execution, and submit 100-mark standardized rubrics with actionable feedback.
            </p>
          </div>

          <div style={{
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            padding: '8px 14px',
            textAlign: 'right',
          }}>
            <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600, display: 'block' }}>Progress</span>
            <strong style={{ fontSize: '15px', color: evaluatedCount === totalCount && totalCount > 0 ? '#16A34A' : '#0B0F19', fontFamily: "'Fira Code', monospace" }}>
              {evaluatedCount} of {totalCount} squads evaluated
            </strong>
          </div>
        </div>

        {stageAssignment?.primaryStage && (
          <div style={{
            marginTop: '14px',
            padding: '10px 14px',
            borderRadius: '8px',
            background: '#F0FDF4',
            border: '1px solid #BBF7D0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '14px' }}>🎪</span>
              <span style={{ fontSize: '12.5px', color: '#166534', fontWeight: 700 }}>
                Presentation Dais: <strong>{stageAssignment.primaryStage.venue_name}</strong> ({stageAssignment.primaryStage.name})
              </span>
            </div>
            {stageAssignment.primaryStage.track_theme && (
              <span style={{ fontSize: '11px', color: '#15803D', background: '#DCFCE7', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                Theme: {stageAssignment.primaryStage.track_theme}
              </span>
            )}
          </div>
        )}

        {/* Mobile Filter & Search Bar */}
        <div style={{ marginTop: '16px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="🔍 Search squad name, table #, or domain..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            style={{
              flex: 1,
              minWidth: '220px',
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              fontSize: '13px',
            }}
          />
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
              All ({judgeTeams?.length || 0})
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
              Pending ({totalCount - evaluatedCount})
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

      {/* Squad Cards */}
      {filteredTeams.length === 0 ? (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '16px',
          padding: '32px 24px',
          textAlign: 'center',
          color: '#64748B',
        }}>
          No squads matched the current search or filter.
        </div>
      ) : (
        filteredTeams.map((t) => (
          <div
            key={t.id}
            style={{
              background: '#FFFFFF',
              border: t.myEvaluation?.status === 'submitted' ? '1.5px solid #86EFAC' : '1px solid #CBD5E1',
              borderRadius: '16px',
              padding: '22px',
              boxShadow: '3px 3px 0 #0B0F19',
            }}
          >
            {/* Header with Table Badge & Domain Match */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '6px',
                    background: '#FEF3C7',
                    color: '#B45309',
                    border: '1px solid #FDE68A',
                    fontFamily: "'Fira Code', monospace",
                  }}>
                    📍 {t.tableNumber || 'Table TBA'}
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: '#F1F5F9', border: '1px solid #CBD5E1' }}>
                    {t.medium?.toUpperCase()}
                  </span>
                  {t.matchedExpertise && t.matchedExpertise.length > 0 ? (
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE' }}>
                      🎯 Expert Match ({t.matchedExpertise.join(', ')})
                    </span>
                  ) : (
                    <span style={{ fontSize: '11px', fontWeight: 600, padding: '2px 8px', borderRadius: '6px', background: '#F8FAFC', color: '#64748B', border: '1px solid #E2E8F0' }}>
                      🔍 General Evaluation
                    </span>
                  )}
                </div>

                <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, margin: '4px 0' }}>
                  {t.teamName}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#475569' }}>
                  <strong>Problem:</strong> {t.problemStatement}
                </p>

                {t.domainTags && t.domainTags.length > 0 && (
                  <div style={{ display: 'flex', gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>
                    {t.domainTags.map((d: string) => (
                      <span key={d} style={{ fontSize: '10px', background: '#F1F5F9', color: '#475569', padding: '1px 6px', borderRadius: '4px' }}>
                        #{d}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {t.myEvaluation?.status === 'submitted' ? (
                  <span style={{ fontSize: '12px', fontWeight: 800, padding: '4px 10px', borderRadius: '6px', background: '#DCFCE7', color: '#15803D', border: '1px solid #86EFAC', fontFamily: "'Fira Code', monospace" }}>
                    ✓ SUBMITTED: {t.myEvaluation.total_score}/100
                  </span>
                ) : t.myEvaluation?.status === 'draft' ? (
                  <span style={{ fontSize: '12px', fontWeight: 800, padding: '4px 10px', borderRadius: '6px', background: '#FEF3C7', color: '#B45309', border: '1px solid #FDE68A', fontFamily: "'Fira Code', monospace" }}>
                    ✎ DRAFT SAVED
                  </span>
                ) : (
                  <span style={{ fontSize: '11px', fontWeight: 800, padding: '4px 10px', borderRadius: '6px', background: '#F8FAFC', color: '#64748B', border: '1px solid #CBD5E1', fontFamily: "'Fira Code', monospace" }}>
                    PENDING AT-TABLE EVAL
                  </span>
                )}
              </div>
            </div>

            {/* Submission Links */}
            {t.submission ? (
              <div style={{ marginTop: '14px', padding: '10px 14px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, marginBottom: '4px', color: '#0B0F19' }}>
                  Project: {t.submission.title}
                </div>
                <p style={{ margin: '0 0 8px', color: '#475569', fontSize: '12px' }}>{t.submission.summary}</p>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  {t.submission.github_url && (
                    <a href={t.submission.github_url} target="_blank" rel="noopener noreferrer" style={{ color: '#4F46E5', fontWeight: 700, textDecoration: 'none', fontSize: '12px' }}>
                      ↗ GitHub Repo
                    </a>
                  )}
                  {t.submission.demo_video_url && (
                    <a href={t.submission.demo_video_url} target="_blank" rel="noopener noreferrer" style={{ color: '#FF5500', fontWeight: 700, textDecoration: 'none', fontSize: '12px' }}>
                      ↗ Demo Video
                    </a>
                  )}
                  {t.submission.live_demo_url && (
                    <a href={t.submission.live_demo_url} target="_blank" rel="noopener noreferrer" style={{ color: '#059669', fontWeight: 700, textDecoration: 'none', fontSize: '12px' }}>
                      ↗ Live Prototype
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: '10px', fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                No repository or demo URL submitted yet.
              </div>
            )}

            {/* Inline Scorecard & Constructive Feedback Form */}
            {evaluatingTeamId === t.id ? (
              <div style={{ marginTop: '18px', padding: '18px', background: '#EEF2FF', borderRadius: '12px', border: '1px solid #C7D2FE' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <h4 style={{ margin: 0, fontFamily: "'Syne', sans-serif", fontSize: '16px', fontWeight: 800, color: '#312E81' }}>
                    100-Mark Rubric Scorecard — {t.teamName}
                  </h4>
                  <span style={{ fontSize: '11px', color: '#4338CA', fontFamily: "'Fira Code', monospace" }}>
                    Standardized Rubric v1.0
                  </span>
                </div>

                {/* 4 Rubric Pillars (25 pts each) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                  <div style={{ background: '#FFFFFF', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'Fira Code', monospace" }}>
                      1. DOMAIN INNOVATION (0-25)
                    </label>
                    <span style={{ display: 'block', fontSize: '10px', color: '#64748B', marginBottom: '6px' }}>
                      Novelty, ambition & concept in chosen field
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scoreInnov}
                      onChange={(e) => setScoreInnov(Math.min(25, Math.max(0, Number(e.target.value))))}
                      style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '14px' }}
                    />
                  </div>

                  <div style={{ background: '#FFFFFF', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'Fira Code', monospace" }}>
                      2. TECHNICAL DEPTH (0-25)
                    </label>
                    <span style={{ display: 'block', fontSize: '10px', color: '#64748B', marginBottom: '6px' }}>
                      Engineering, architecture, AI/code quality
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scoreFeas}
                      onChange={(e) => setScoreFeas(Math.min(25, Math.max(0, Number(e.target.value))))}
                      style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '14px' }}
                    />
                  </div>

                  <div style={{ background: '#FFFFFF', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'Fira Code', monospace" }}>
                      3. LIVE DEMO (0-25)
                    </label>
                    <span style={{ display: 'block', fontSize: '10px', color: '#64748B', marginBottom: '6px' }}>
                      Working functionality demonstrated at table
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scorePres}
                      onChange={(e) => setScorePres(Math.min(25, Math.max(0, Number(e.target.value))))}
                      style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '14px' }}
                    />
                  </div>

                  <div style={{ background: '#FFFFFF', padding: '10px 12px', borderRadius: '8px', border: '1px solid #CBD5E1' }}>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#1E1B4B', marginBottom: '2px', fontFamily: "'Fira Code', monospace" }}>
                      4. REAL-WORLD IMPACT (0-25)
                    </label>
                    <span style={{ display: 'block', fontSize: '10px', color: '#64748B', marginBottom: '6px' }}>
                      Practical utility, scalability, problem solving
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scoreImpact}
                      onChange={(e) => setScoreImpact(Math.min(25, Math.max(0, Number(e.target.value))))}
                      style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 800, fontSize: '14px' }}
                    />
                  </div>
                </div>

                {/* Structured Constructive Feedback (Released Post-Event) */}
                <div style={{ background: '#FFFFFF', padding: '14px', borderRadius: '8px', border: '1px solid #C7D2FE', marginBottom: '14px' }}>
                  <div style={{ fontWeight: 800, fontSize: '12.5px', color: '#3730A3', marginBottom: '4px' }}>
                    📝 Constructive Squad Feedback (Released to Squad After Event Concludes)
                  </div>
                  <p style={{ margin: '0 0 10px', fontSize: '11px', color: '#64748B' }}>
                    Help squads learn and improve for their next build. Required when submitting final evaluation.
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#166534', marginBottom: '2px' }}>
                        A. Key Strengths *
                      </label>
                      <input
                        type="text"
                        value={strengths}
                        onChange={(e) => setStrengths(e.target.value)}
                        placeholder="e.g. Robust telemetry pipeline, intuitive mobile interface, strong problem clarity"
                        style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#854D0E', marginBottom: '2px' }}>
                        B. Areas for Improvement *
                      </label>
                      <input
                        type="text"
                        value={improvements}
                        onChange={(e) => setImprovements(e.target.value)}
                        placeholder="e.g. Needs better edge error recovery, add unit test harness, harden sensor calibration"
                        style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#1E40AF', marginBottom: '2px' }}>
                        C. Recommended Next Steps *
                      </label>
                      <input
                        type="text"
                        value={nextSteps}
                        onChange={(e) => setNextSteps(e.target.value)}
                        placeholder="e.g. Benchmark latency under 100 concurrent nodes, run physical stress test"
                        style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                      />
                    </div>
                  </div>
                </div>

                {/* Private Judge Notes (Never Released to Squad) */}
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#64748B', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                    🔒 PRIVATE JURY NOTES (Admin & Jury deliberations only; NEVER released to squad)
                  </label>
                  <textarea
                    rows={2}
                    value={evalFeedback}
                    onChange={(e) => setEvalFeedback(e.target.value)}
                    placeholder="Internal observations, verification notes, or tie-break context..."
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px' }}
                  />
                </div>

                {/* Total Score & Action Buttons */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ fontFamily: "'Fira Code', monospace", fontWeight: 800, fontSize: '16px', color: '#1E1B4B' }}>
                    TOTAL: {scoreInnov + scoreFeas + scoreImpact + scorePres} / 100
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setEvaluatingTeamId(null)}
                      style={{ padding: '8px 12px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', cursor: 'pointer', fontSize: '12px' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingScore}
                      onClick={() =>
                        onSaveEvaluation(t.id, 'draft', {
                          strengths,
                          improvements,
                          nextSteps,
                        })
                      }
                      style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', color: '#B45309', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }}
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={savingScore}
                      onClick={() =>
                        onSaveEvaluation(t.id, 'submitted', {
                          strengths,
                          improvements,
                          nextSteps,
                        })
                      }
                      className="btn-builder"
                      style={{ padding: '8px 16px', fontSize: '12px' }}
                    >
                      {savingScore ? 'Submitting...' : '✓ Submit Final Scorecard'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ marginTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setEvaluatingTeamId(t.id);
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
                  style={{ padding: '8px 16px', fontSize: '12px' }}
                >
                  {t.myEvaluation ? 'Update Evaluation Scorecard' : 'Evaluate This Squad at Table'}
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
