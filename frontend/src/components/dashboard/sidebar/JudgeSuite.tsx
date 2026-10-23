import React from 'react';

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
  onSaveEvaluation: (teamId: string) => void;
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
  if (stageOpen === false) {
    return (
      <section className="judge-locked-state">
        <div className="judge-locked-icon" aria-hidden="true">⌁</div>
        <div>
          <div className="judge-locked-eyebrow">// EVALUATION QUEUE</div>
          <h2>Jury evaluation is not open</h2>
          <p>Scoring unlocks when an administrator moves the event to the <strong>FINAL_JURY</strong> stage. Assigned submissions will appear here automatically.</p>
        </div>
      </section>
    );
  }

  return (
    <div className="judge-workspace" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 28px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#4F46E5', fontWeight: 700 }}>
          // EVALUATOR CONSOLE
        </span>
        <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 6px' }}>
          Squad Evaluation & Rubric Scorecard
        </h2>
        <p style={{ margin: 0, fontSize: '12px', color: '#64748B' }}>
          Review project submissions, inspect GitHub repositories and demo videos, and submit scores across 4 standardized 25-point rubrics.
        </p>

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
                Assigned Venue: <strong>{stageAssignment.primaryStage.venue_name}</strong> ({stageAssignment.primaryStage.name})
              </span>
              {stageAssignment.primaryStage.track_theme && (
                <span style={{ fontSize: '11px', color: '#15803D', background: '#DCFCE7', padding: '2px 8px', borderRadius: '4px' }}>
                  Track: {stageAssignment.primaryStage.track_theme}
                </span>
              )}
            </div>
            {stageAssignment.primaryStage.current_team && (
              <span style={{ fontSize: '11.5px', color: '#047857', fontWeight: 800, fontFamily: "'Fira Code', monospace" }}>
                ● PITCHING NOW: {stageAssignment.primaryStage.current_team.team_name}
              </span>
            )}
          </div>
        )}
      </div>

      {judgeTeams.length === 0 ? (
        <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '40px', textAlign: 'center' }}>
          <p style={{ color: '#64748B' }}>No squads are assigned to your evaluation queue yet.</p>
        </div>
      ) : (
        judgeTeams.map((t) => (
          <div key={t.id} style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '16px',
            padding: '24px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '14px' }}>
              <div>
                <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, margin: 0 }}>
                  {t.teamName}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#475569' }}>
                  <strong>Challenge:</strong> {t.problemStatement}
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '6px', background: '#F1F5F9', border: '1px solid #CBD5E1' }}>
                  {t.medium.toUpperCase()}
                </span>
                {t.myEvaluation ? (
                  <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 10px', borderRadius: '6px', background: '#DCFCE7', color: '#15803D', border: '1px solid #86EFAC', fontFamily: "'Fira Code', monospace" }}>
                    SCORED: {t.myEvaluation.total_score}/100
                  </span>
                ) : (
                  <span style={{ fontSize: '11px', fontWeight: 800, padding: '3px 10px', borderRadius: '6px', background: '#FEF3C7', color: '#B45309', border: '1px solid #FDE68A', fontFamily: "'Fira Code', monospace" }}>
                    PENDING EVALUATION
                  </span>
                )}
              </div>
            </div>

            {/* Submission Links */}
            {t.submission ? (
              <div style={{ marginTop: '16px', padding: '12px 14px', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', fontSize: '13px' }}>
                <div style={{ fontWeight: 700, marginBottom: '6px', color: '#0B0F19' }}>
                  Project: {t.submission.title}
                </div>
                <p style={{ margin: '0 0 10px', color: '#475569', fontSize: '12px' }}>{t.submission.summary}</p>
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
                      ↗ Live URL
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: '12px', fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                No project deliverables submitted yet by this squad.
              </div>
            )}

            {/* Scorecard Inline Editor */}
            {evaluatingTeamId === t.id ? (
              <div style={{ marginTop: '20px', padding: '18px', background: '#EEF2FF', borderRadius: '12px', border: '1px solid #C7D2FE' }}>
                <h4 style={{ margin: '0 0 14px', fontFamily: "'Syne', sans-serif", fontSize: '16px', fontWeight: 800, color: '#312E81' }}>
                  Enter Rubric Scores for {t.teamName}
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                      INNOVATION (0-25)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scoreInnov}
                      onChange={(e) => setScoreInnov(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                      FEASIBILITY (0-25)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scoreFeas}
                      onChange={(e) => setScoreFeas(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                      IMPACT (0-25)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scoreImpact}
                      onChange={(e) => setScoreImpact(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                      PRESENTATION (0-25)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={scorePres}
                      onChange={(e) => setScorePres(Number(e.target.value))}
                      style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontWeight: 700 }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#3730A3', marginBottom: '4px', fontFamily: "'Fira Code', monospace" }}>
                    PRIVATE EVALUATOR FEEDBACK
                  </label>
                  <textarea
                    rows={2}
                    value={evalFeedback}
                    onChange={(e) => setEvalFeedback(e.target.value)}
                    placeholder="Internal feedback for jury compilation..."
                    style={{ width: '100%', padding: '8px 12px', borderRadius: '6px', border: '1px solid #A5B4FC', fontSize: '13px' }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontFamily: "'Fira Code', monospace", fontWeight: 800, fontSize: '15px', color: '#1E1B4B' }}>
                    TOTAL SCORE: {scoreInnov + scoreFeas + scoreImpact + scorePres} / 100
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setEvaluatingTeamId(null)}
                      style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #CBD5E1', background: '#FFFFFF', cursor: 'pointer', fontSize: '12px' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingScore}
                      onClick={() => onSaveEvaluation(t.id)}
                      className="btn-builder"
                      style={{ padding: '8px 16px', fontSize: '12px' }}
                    >
                      {savingScore ? 'Saving...' : 'Lock & Save Scorecard'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ marginTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setEvaluatingTeamId(t.id);
                    if (t.myEvaluation) {
                      setScoreInnov(t.myEvaluation.score_innovation || 20);
                      setScoreFeas(t.myEvaluation.score_feasibility || 20);
                      setScoreImpact(t.myEvaluation.score_impact || 20);
                      setScorePres(t.myEvaluation.score_presentation || 20);
                      setEvalFeedback(t.myEvaluation.private_feedback || '');
                    }
                  }}
                  className="btn-builder-white"
                  style={{ padding: '8px 16px', fontSize: '12px' }}
                >
                  {t.myEvaluation ? 'Update Evaluation Scorecard' : 'Evaluate This Squad'}
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
