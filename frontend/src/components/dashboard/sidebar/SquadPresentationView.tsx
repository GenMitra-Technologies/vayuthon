import DashboardLoader from '../DashboardLoader';
import React, { useState, useEffect, useRef } from 'react';
import type { AuthUser, TeamData } from '../types';

interface Criterion {
  key: string;
  label: string;
  max: number;
}

interface PresentationConfig {
  mode: 'single' | 'multiple';
  scale_min?: number;
  scale_max?: number;
  scaleMin?: number;
  scaleMax?: number;
  allow_feedback?: boolean;
  allowFeedback?: boolean;
  criteria?: Criterion[];
}

interface SquadPresentationViewProps {
  user: AuthUser | null;
  team: TeamData | null;
  apiBase: string;
  token?: string | null;
}

export default function SquadPresentationView({
  user,
  apiBase,
  token,
}: SquadPresentationViewProps) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Live state
  const [enabled, setEnabled] = useState(false);
  const [published, setPublished] = useState(false);
  const [isSelf, setIsSelf] = useState(false);
  const [presenting, setPresenting] = useState<any | null>(null);
  const [config, setConfig] = useState<PresentationConfig>({
    mode: 'single',
    scaleMin: 1,
    scaleMax: 10,
    allowFeedback: true,
    criteria: [{ key: 'overall', label: 'Overall Project Rating', max: 10 }],
  });
  const [myRanking, setMyRanking] = useState<any | null>(null);

  // Form input state
  const [scores, setScores] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<string>('');
  const activePresenter = useRef<string | null>(null);
  const activeRequest = useRef(0);

  // Published results state
  const [publishedResults, setPublishedResults] = useState<any[] | null>(null);
  const [activeError, setActiveError] = useState(false);
  const [resultsError, setResultsError] = useState(false);
  const [resultsLoading, setResultsLoading] = useState(false);
  const resultsRead = useRef<AbortController | null>(null);

  const isBuilder = user?.role === 'captain' || user?.role === 'participant';
  const isAdminImpersonation = Boolean(user?.isAdminImpersonation && user.impersonation?.mode !== 'account');

  const getAuthToken = () => token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  const fetchActivePresentation = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const request = ++activeRequest.current;
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/squad/presentation/active`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (data?.success !== true || typeof data.enabled !== 'boolean') throw new Error();
      if (request !== activeRequest.current) return;
      setActiveError(false);
      setLoading(false);
      const nextPresenter = data.enabled ? data.presenting?.id || null : null;
      if (nextPresenter !== activePresenter.current) {
        activePresenter.current = nextPresenter;
        setMsg((current) => current?.type === 'success' ? null : current);
        setScores(nextPresenter ? data.myRanking?.scores || {} : {});
        setFeedback(nextPresenter ? data.myRanking?.feedback || '' : '');
      }
      setEnabled(Boolean(data.enabled));
      setPublished(Boolean(data.published));
      setIsSelf(Boolean(data.isSelf));
      setPresenting(data.presenting || null);

      const cfg = data.config || {};
      const max = cfg.scale_max || cfg.scaleMax || 10;
      const min = cfg.scale_min || cfg.scaleMin || 1;
      const normalizedConfig: PresentationConfig = {
        mode: cfg.mode === 'multiple' ? 'multiple' : 'single',
        scaleMin: min,
        scaleMax: max,
        allowFeedback: cfg.allow_feedback !== false && cfg.allowFeedback !== false,
        criteria: Array.isArray(cfg.criteria) && cfg.criteria.length > 0
          ? cfg.criteria
          : [{ key: 'overall', label: 'Overall Project Rating', max }],
      };
      setConfig(normalizedConfig);

      setMyRanking(data.myRanking || null);
    } catch {
      if (request === activeRequest.current) {
        setActiveError(true);
        setLoading(false);
      }
    }
  };

  const fetchPublishedResults = async () => {
    if (resultsRead.current) return;
    const controller = new AbortController();
    resultsRead.current = controller;
    setResultsLoading(true);
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const authToken = getAuthToken();
      if (!authToken) throw new Error();
      const res = await fetch(`${apiBase}/api/squad/presentation/results`, {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json();
      if (resultsRead.current !== controller) return;
      if (!res.ok || data?.success !== true || typeof data.published !== 'boolean') throw new Error();
      if (!data.published) {
        setPublishedResults(null);
        setPublished(false);
        setResultsError(false);
        return;
      }
      if (!Array.isArray(data.results)) throw new Error();
      setPublishedResults(data.results);
      setResultsError(false);
    } catch {
      if (resultsRead.current === controller) setResultsError(true);
    } finally {
      window.clearTimeout(timeout);
      if (resultsRead.current === controller) {
        resultsRead.current = null;
        setResultsLoading(false);
      }
    }
  };

  useEffect(() => {
    setPublishedResults(null);
    setResultsError(false);
    setResultsLoading(false);
    if (!published) return;
    void fetchPublishedResults();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void fetchPublishedResults();
    }, 15000);
    return () => {
      window.clearInterval(interval);
      resultsRead.current?.abort();
      resultsRead.current = null;
    };
  }, [published, apiBase, token]);

  useEffect(() => {
    fetchActivePresentation();
    const interval = setInterval(() => fetchActivePresentation(true), 5000);
    return () => { clearInterval(interval); activeRequest.current++; };
  }, []);

  const handleScoreSelect = (key: string, val: number) => {
    setScores((prev) => ({ ...prev, [key]: val }));
  };

  const handleSubmitBallot = async (e: React.SubmitEvent) => {
    e.preventDefault();
    const presentingTeamId = presenting?.id;
    if (activeError || !presentingTeamId || submitting || presentingTeamId !== activePresenter.current) return;
    setSubmitting(true);
    setMsg(null);
    const authToken = getAuthToken();

    // Verify all criteria are selected
    const criteriaList = config.criteria || [{ key: 'overall', label: 'Overall Rating', max: 10 }];
    for (const c of criteriaList) {
      if (!scores[c.key]) {
        setMsg({ type: 'error', text: `Please select a rating for "${c.label}".` });
        setSubmitting(false);
        return;
      }
    }

    try {
      const res = await fetch(`${apiBase}/api/squad/presentation/rank`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          presentingTeamId,
          scores,
          feedback: feedback.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (activePresenter.current === presentingTeamId) setMsg({ type: 'success', text: 'Your confidential ballot has been recorded.' });
        fetchActivePresentation(true);
      } else {
        setMsg({ type: 'error', text: data.error || 'Failed to submit ballot.' });
        if (data.code === 'PRESENTATION_CHANGED') void fetchActivePresentation(true);
      }
    } catch (e: any) {
      setMsg({ type: 'error', text: e.message || 'Network error submitting ballot.' });
    } finally {
      setSubmitting(false);
    }
  };

  const scaleMin = config.scaleMin || 1;
  const scaleMax = config.scaleMax || 10;
  const scaleNumbers: number[] = [];
  for (let i = scaleMin; i <= scaleMax; i++) {
    scaleNumbers.push(i);
  }

  if (loading) return <DashboardLoader>Connecting to the live presentation stage…</DashboardLoader>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Card */}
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
        gap: '12px',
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
            // STAGE ROUND • PEER EVALUATION
          </div>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
            Live Presentation & Peer Ranking
          </h2>
          <p style={{ color: '#64748B', fontSize: '13px', margin: '4px 0 0 0' }}>
            {isAdminImpersonation
              ? 'Review the active stage and published presentation results in read-only troubleshooting mode.'
              : isBuilder
              ? 'Evaluate live squad pitches on stage. All ballots are confidential and participant-level.'
              : 'Observe live squad pitches and project showcases currently presenting on stage.'}
          </p>
        </div>

        {/* Live Stage Pill */}
        <span style={{
          fontSize: '11px',
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: 700,
          padding: '4px 10px',
          borderRadius: '6px',
          background: !activeError && enabled && presenting ? '#ECFDF5' : '#F1F5F9',
          border: `1px solid ${!activeError && enabled && presenting ? '#A7F3D0' : '#CBD5E1'}`,
          color: !activeError && enabled && presenting ? '#065F46' : '#64748B',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
        }}>
          <span style={{
            width: '7px',
            height: '7px',
            borderRadius: '50%',
            background: !activeError && enabled && presenting ? '#10B981' : '#94A3B8',
          }}></span>
          {activeError ? 'STAGE STATUS UNAVAILABLE' : enabled && presenting ? 'STAGE IN PROGRESS' : 'STAGE STANDBY'}
        </span>
      </div>

      {activeError && (
        <div role="alert">
          Unable to verify the live presentation or your saved ballot. Your draft is kept.
          {' '}<button type="button" onClick={() => void fetchActivePresentation(true)}>Retry live presentation</button>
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

      {/* STATE 1: User's own squad is presenting */}
      {!activeError && enabled && presenting && isSelf && (
        <div style={{
          background: '#FFFFFF',
          border: '1.5px solid #FF5500',
          borderRadius: '14px',
          padding: '32px 24px',
          boxShadow: '4px 4px 0 #0B0F19',
          textAlign: 'center',
        }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            background: '#FFF1EB',
            border: '2px solid #FF5500',
            color: '#FF5500',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
            fontSize: '26px',
          }}>
            🎤
          </div>
          <div style={{
            fontSize: '11px',
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 800,
            color: '#FF5500',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            marginBottom: '6px',
          }}>
            // YOUR SQUAD IS LIVE ON STAGE
          </div>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '24px', fontWeight: 800, color: '#0B0F19', marginBottom: '8px' }}>
            {presenting.teamName}
          </h3>
          <p style={{ color: '#475569', fontSize: '14px', maxWidth: '540px', margin: '0 auto 16px', lineHeight: 1.5 }}>
            Your project details are currently showcased to the entire room and the evaluation panel. Self-ranking is disabled. Give it everything on stage!
          </p>
          <div style={{
            display: 'inline-block',
            background: '#F8FAFC',
            border: '1px solid #CBD5E1',
            borderRadius: '8px',
            padding: '8px 16px',
            fontSize: '12px',
            color: '#64748B',
            fontFamily: "'JetBrains Mono', monospace",
          }}>
            Project: {presenting.problemStatement}
          </div>
        </div>
      )}

      {/* STATE 2: Another squad is presenting (Interactive Voting) */}
      {!activeError && enabled && presenting && !isSelf && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Presenting Project Showcase Card */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '14px',
            padding: '24px',
            boxShadow: '3px 3px 0 #0B0F19',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                  {presenting.teamName}
                </h3>
                <span style={{
                  fontSize: '10.5px',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  background: '#0B0F19',
                  color: '#FFFFFF',
                }}>
                  {presenting.medium || 'Hybrid'} Track
                </span>
              </div>
              <span style={{
                fontSize: '10.5px',
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '4px',
                background: '#FFF1EB',
                color: '#FF5500',
                border: '1px solid #FFD9CC',
              }}>
                NOW PRESENTING
              </span>
            </div>

            <div style={{ fontSize: '15px', fontWeight: 600, color: '#0B0F19', marginBottom: '10px', lineHeight: 1.4 }}>
              {presenting.problemStatement}
            </div>

            {presenting.submission?.summary && (
              <p style={{ color: '#475569', fontSize: '13.5px', lineHeight: 1.55, marginBottom: '16px' }}>
                {presenting.submission.summary}
              </p>
            )}

            {/* Links & Tech Stack */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', borderTop: '1px solid #F1F5F9', paddingTop: '14px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {Array.isArray(presenting.submission?.techStack) && presenting.submission.techStack.map((tech: string, i: number) => (
                  <span key={i} style={{
                    fontSize: '11px',
                    fontFamily: "'JetBrains Mono', monospace",
                    background: '#F1F5F9',
                    color: '#475569',
                    padding: '2px 8px',
                    borderRadius: '4px',
                  }}>
                    {tech}
                  </span>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                {presenting.submission?.githubUrl && (
                  <a
                    href={presenting.submission.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: '12px',
                      color: '#0B0F19',
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      border: '1px solid #CBD5E1',
                      padding: '4px 10px',
                      borderRadius: '6px',
                    }}
                  >
                    GitHub ↗
                  </a>
                )}
                {presenting.submission?.liveDemoUrl && (
                  <a
                    href={presenting.submission.liveDemoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: '12px',
                      color: '#FF5500',
                      fontWeight: 700,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      border: '1px solid #FFD9CC',
                      background: '#FFF1EB',
                      padding: '4px 10px',
                      borderRadius: '6px',
                    }}
                  >
                    Live Demo ↗
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Participant Ballot Card (Builders only) or Observer Notice (Staff/Evaluators) */}
          {isBuilder && !isAdminImpersonation ? (
            <form onSubmit={handleSubmitBallot} style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '14px',
            padding: '24px',
            boxShadow: '3px 3px 0 #0B0F19',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <div style={{
                  fontSize: '10px',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 800,
                  color: '#4F46E5',
                  letterSpacing: '0.08em',
                  marginBottom: '2px',
                }}>
                  // PARTICIPANT BALLOT
                </div>
                <h4 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, color: '#0B0F19', margin: 0 }}>
                  Rank This Presentation
                </h4>
              </div>

              {myRanking && (
                <span style={{
                  fontSize: '11px',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '5px',
                  background: '#ECFDF5',
                  color: '#065F46',
                  border: '1px solid #10B981',
                }}>
                  ✓ Ballot Cast ({myRanking.totalScore} / {scaleMax})
                </span>
              )}
            </div>

            {/* Privacy Guarantee Note */}
            <div style={{
              background: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '8px',
              padding: '10px 14px',
              fontSize: '12px',
              color: '#475569',
              lineHeight: 1.45,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}>
              <span style={{ fontSize: '15px' }}>🔒</span>
              <span>
                <strong>Confidential Ballot</strong>: Your rating is 100% private. Neither the presenting squad nor other builders will ever see your name, squad, or individual score.
              </span>
            </div>

            {/* Criteria Evaluation Scales */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {(config.criteria || [{ key: 'overall', label: 'Overall Project Rating', max: scaleMax }]).map((c) => {
                const maxVal = c.max || scaleMax;
                const numbers: number[] = [];
                for (let i = scaleMin; i <= maxVal; i++) numbers.push(i);
                const currentScore = scores[c.key];

                return (
                  <div key={c.key} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '13px', fontWeight: 700, color: '#0B0F19', fontFamily: "'Inter', sans-serif" }}>
                        {c.label}
                      </label>
                      <span style={{
                        fontSize: '12px',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontWeight: 700,
                        color: currentScore ? '#FF5500' : '#94A3B8',
                      }}>
                        {currentScore ? `${currentScore} / ${maxVal}` : `Choose (1 - ${maxVal})`}
                      </span>
                    </div>

                    {/* Number buttons grid */}
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px',
                    }}>
                      {numbers.map((num) => {
                        const isSelected = currentScore === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => handleScoreSelect(c.key, num)}
                            style={{
                              flex: '1 0 38px',
                              maxWidth: '52px',
                              height: '42px',
                              borderRadius: '8px',
                              fontSize: '14px',
                              fontFamily: "'JetBrains Mono', monospace",
                              fontWeight: 800,
                              cursor: 'pointer',
                              border: isSelected ? '2px solid #0B0F19' : '1px solid #CBD5E1',
                              background: isSelected ? '#FF5500' : '#FFFFFF',
                              color: isSelected ? '#FFFFFF' : '#0B0F19',
                              boxShadow: isSelected ? '2px 2px 0 #0B0F19' : 'none',
                              transition: 'all 0.1s ease',
                            }}
                          >
                            {num}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Optional Feedback */}
            {config.allowFeedback && (
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#475569', marginBottom: '6px', fontFamily: "'Inter', sans-serif" }}>
                  Constructive Notes (Optional & Anonymous)
                </label>
                <textarea
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="What worked well, or what technical area could they improve?"
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    fontSize: '12.5px',
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    boxSizing: 'border-box',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                  }}
                />
              </div>
            )}

            {/* Submit Button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '6px' }}>
              <button
                type="submit"
                disabled={submitting}
                className="btn-builder-orange"
                style={{
                  padding: '11px 24px',
                  fontSize: '13.5px',
                  fontWeight: 800,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  border: 'none',
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? 'Recording...' : myRanking ? 'Update Confidential Ballot →' : 'Submit Confidential Ballot →'}
              </button>
            </div>
          </form>
          ) : (
            <div style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '14px',
              padding: '24px',
              boxShadow: '3px 3px 0 #0B0F19',
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
            }}>
              <div style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                background: '#EFF6FF',
                border: '1px solid #3B82F6',
                color: '#3B82F6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '20px',
                flexShrink: 0,
              }}>
                👁
              </div>
              <div>
                <h4 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', fontWeight: 800, color: '#0B0F19', margin: '0 0 4px 0' }}>
                  Stage Presentation Observer Mode
                </h4>
                <p style={{ color: '#64748B', fontSize: '13px', margin: 0, lineHeight: 1.5 }}>
                  You are viewing this live stage pitch as staff/evaluator ({user?.role?.toUpperCase()}). Participant peer ranking ballots are strictly limited to competing builders in the audience.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STATE 3: No squad currently on stage */}
      {!activeError && (!enabled || !presenting) && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '14px',
          padding: '40px 24px',
          boxShadow: '3px 3px 0 #0B0F19',
          textAlign: 'center',
        }}>
          <div style={{
            width: '52px',
            height: '52px',
            borderRadius: '12px',
            background: '#F8FAFC',
            border: '1.5px solid #CBD5E1',
            color: '#64748B',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px',
            fontSize: '22px',
          }}>
            ⏸️
          </div>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19', marginBottom: '6px' }}>
            Stage Presentation Standby
          </h3>
          <p style={{ color: '#64748B', fontSize: '13.5px', maxWidth: '480px', margin: '0 auto', lineHeight: 1.5 }}>
            No squad is currently presenting on stage. Keep testing your prototypes! The evaluation ballot will automatically activate when the next presentation begins.
          </p>
        </div>
      )}

      {/* STATE 4: Published Results Reveal (Podium) */}
      {published && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '14px',
          padding: '24px',
          boxShadow: '3px 3px 0 #0B0F19',
        }}>
          <div style={{
            fontSize: '10px',
            fontFamily: "'JetBrains Mono', monospace",
            fontWeight: 800,
            color: '#FF5500',
            letterSpacing: '0.08em',
            marginBottom: '4px',
          }}>
            // OFFICIAL SCORE REVEAL
          </div>
          <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '0 0 4px 0' }}>
            Final Presentation Peer Scores
          </h3>
          <p style={{ color: '#64748B', fontSize: '13px', margin: '0 0 16px 0' }}>
            Official final aggregate scores across all participant presentation ballots. All individual votes remain confidential.
          </p>

          {resultsError && (
            <>
              <p role="alert">Couldn’t load final presentation scores.{publishedResults?.length ? ' Showing the last loaded results.' : ''}</p>
              <button type="button" className="btn-builder-white" disabled={resultsLoading} onClick={() => void fetchPublishedResults()}>Retry presentation scores</button>
            </>
          )}
          {publishedResults === null ? (
            !resultsError && <DashboardLoader>Loading final presentation scores…</DashboardLoader>
          ) : publishedResults.length === 0 ? (
            !resultsError && <p>No final scores have been published yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #CBD5E1', textAlign: 'left' }}>
                    <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>RANK</th>
                    <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>SQUAD</th>
                    <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>PROBLEM STATEMENT</th>
                    <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>TRACK</th>
                    <th style={{ padding: '8px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B' }}>FINAL PEER SCORE</th>
                  </tr>
                </thead>
                <tbody>
                  {publishedResults.map((r, idx) => {
                    const isTop1 = idx === 0;
                    const isTop2 = idx === 1;
                    const isTop3 = idx === 2;
                    return (
                      <tr key={r.teamId} style={{ borderBottom: '1px solid #E2E8F0', background: isTop1 ? '#FFFDF7' : undefined }}>
                        <td style={{ padding: '10px 12px', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                          {isTop1 ? '🥇 #1' : isTop2 ? '🥈 #2' : isTop3 ? '🥉 #3' : `#${r.rank || idx + 1}`}
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 700, color: '#0B0F19' }}>
                          {r.teamName}
                        </td>
                        <td style={{ padding: '10px 12px', color: '#475569' }}>
                          {r.problemStatement?.slice(0, 50)}...
                        </td>
                        <td style={{ padding: '10px 12px' }}>
                          <span style={{
                            fontSize: '10px',
                            fontFamily: "'JetBrains Mono', monospace",
                            textTransform: 'uppercase',
                            background: '#F1F5F9',
                            padding: '2px 6px',
                            borderRadius: '4px',
                          }}>
                            {r.medium || 'Hybrid'}
                          </span>
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 800, color: '#FF5500', fontFamily: "'JetBrains Mono', monospace", fontSize: '14px' }}>
                          {r.finalScore} / {scaleMax}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
