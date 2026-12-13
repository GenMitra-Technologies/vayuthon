import DashboardLoader from '../dashboard/DashboardLoader';
import { resolveApiBase } from '../../utils/api-base';
import { formatDateTimeIST } from '../../utils/timezone';
import { useState, useEffect, useRef } from 'react';

interface LeaderboardItem {
  rank: number;
  name: string;
  college?: string | null;
  paidCount: number;
  milestoneBadges?: Array<{ threshold: number; rewardLabel?: string }>;
}

interface MilestoneConfig {
  threshold: number;
  reward_label: string;
}

export default function AmbassadorPortal() {
  const [activeTab, setActiveTab] = useState<'student_ambassador' | 'influencer'>('student_ambassador');
  const [studentLeaderboard, setStudentLeaderboard] = useState<LeaderboardItem[]>([]);
  const [influencerLeaderboard, setInfluencerLeaderboard] = useState<LeaderboardItem[]>([]);
  const [contestEndAt, setContestEndAt] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<MilestoneConfig[]>([5, 10, 20].map((threshold) => ({ threshold, reward_label: '' })));
  const [finalized, setFinalized] = useState(false);
  const [loadingLb, setLoadingLb] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState('');
  const [leaderboardSearch, setLeaderboardSearch] = useState('');
  const [approvedAmbassadorCount, setApprovedAmbassadorCount] = useState(0);
  const [totalPaidReferrals, setTotalPaidReferrals] = useState(0);
  const [topReferringSquads, setTopReferringSquads] = useState<Array<{ teamName: string; paidCount: number }> | null>(null);

  const [topSquadsError, setTopSquadsError] = useState(false);
  const [loadingTopSquads, setLoadingTopSquads] = useState(false);
  const topSquadsRequest = useRef<AbortController | null>(null);
  const apiBase = resolveApiBase();

  useEffect(() => {
    void fetchLeaderboard();
    void fetchTopReferringSquads();
    return () => {
      topSquadsRequest.current?.abort();
      topSquadsRequest.current = null;
    };
  }, []);

  const fetchTopReferringSquads = async () => {
    if (topSquadsRequest.current) return;
    const request = new AbortController();
    topSquadsRequest.current = request;
    const timeout = window.setTimeout(() => request.abort(), 10000);
    setLoadingTopSquads(true);
    try {
      const response = await fetch(`${apiBase}/api/referrals/top-squads`, { cache: 'no-store', signal: request.signal });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (topSquadsRequest.current !== request) return;
      if (data?.success !== true || typeof data.enabled !== 'boolean'
          || (data.enabled && (!Array.isArray(data.squads) || !data.squads.every((row: any) =>
            typeof row?.teamName === 'string' && Number.isSafeInteger(row.paidCount) && row.paidCount >= 0)))) throw new Error();
      setTopReferringSquads(data.enabled ? data.squads : null);
      setTopSquadsError(false);
    } catch {
      if (topSquadsRequest.current === request) {
        setTopReferringSquads(null);
        setTopSquadsError(true);
      }
    } finally {
      window.clearTimeout(timeout);
      if (topSquadsRequest.current === request) {
        topSquadsRequest.current = null;
        setLoadingTopSquads(false);
      }
    }
  };

  const fetchLeaderboard = async () => {
    setLoadingLb(true);
    setLeaderboardError('');

    try {
      const [boardRes, summaryRes] = await Promise.all([
        fetch(`${apiBase}/api/ambassadors/leaderboard`, { cache: 'no-store' }),
        fetch(`${apiBase}/api/ambassadors/summary`, { cache: 'no-store' }),
      ]);
      if (!boardRes.ok || !summaryRes.ok) throw new Error('Standings are temporarily unavailable. Please try again.');
      const [data, summary] = await Promise.all([boardRes.json(), summaryRes.json()]);
      if (!data.success || !summary.success) throw new Error(data.error || summary.error || 'Standings are temporarily unavailable. Please try again.');
      setStudentLeaderboard(data.studentAmbassadors || []);
      setInfluencerLeaderboard(data.influencers || []);
      setApprovedAmbassadorCount(Number(summary.approvedAmbassadorCount) || 0);
      setTotalPaidReferrals(Number(summary.paidReferralCount) || 0);
      setContestEndAt(summary.contestEndAt || null);
      setFinalized(Boolean(data.finalized));
      if (Array.isArray(summary.milestoneThresholds) && summary.milestoneThresholds.length) {
        setMilestones(summary.milestoneThresholds);
      }
    } catch (err: any) {
      setLeaderboardError(err.message || 'Standings are temporarily unavailable. Please try again.');
    } finally {
      setLoadingLb(false);
    }
  };

  const contestCutoff = formatDateTimeIST(contestEndAt);
  const currentLeaderboard = activeTab === 'student_ambassador' ? studentLeaderboard : influencerLeaderboard;

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto', padding: '40px 20px', fontFamily: "'Inter', sans-serif" }}>
      {/* Hero Header */}
      <div style={{ textAlign: 'center', marginBottom: '36px' }}>
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '12px',
            fontWeight: 800,
            color: 'var(--brand-orange-text)',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            display: 'inline-block',
            marginBottom: '8px',
          }}
        >
          // OFFICIAL OUTREACH PROGRAM
        </span>
        <h1
          style={{
            fontFamily: "'Space Grotesk', sans-serif",
            fontSize: 'clamp(28px, 4vw, 36px)',
            fontWeight: 800,
            color: '#0B0F19',
            letterSpacing: '-0.02em',
            margin: '0 0 14px',
          }}
        >
          VAYUTHON 2026 Ambassador & Creator Program
        </h1>
        <p style={{ fontSize: '16px', color: '#64748B', maxWidth: '720px', margin: '0 auto 20px', lineHeight: 1.6 }}>
          Empower student builders from your campus and community. Lead registrations and track confirmed referrals and milestone progress.
        </p>

        {/* Action Bar */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <a
            href="/ambassadors/apply/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '12px 24px',
              background: 'var(--brand-orange-text)',
              color: '#FFFFFF',
              borderRadius: '8px',
              fontWeight: 800,
              fontSize: '14px',
              fontFamily: "'Space Grotesk', sans-serif",
              textDecoration: 'none',
              boxShadow: '3px 3px 0 #0B0F19',
            }}
          >
            Apply as Ambassador →
          </a>
          <a
            href="/login?redirect=/ambassadors/me"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '12px 20px',
              background: '#FFFFFF',
              border: '1.5px solid #CBD5E1',
              color: '#0B0F19',
              borderRadius: '8px',
              fontWeight: 700,
              fontSize: '13px',
              fontFamily: "'Space Grotesk', sans-serif",
              textDecoration: 'none',
            }}
          >
            Ambassador Sign In
          </a>
        </div>

        {/* Pricing Notice Badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: '#FFF7ED',
            border: '1px solid #FED7AA',
            padding: '8px 18px',
            borderRadius: '999px',
            fontSize: '13px',
            color: '#9A3412',
            fontWeight: 700,
          }}
        >
          <span>⚡</span>
          <span>Team Pass ₹499 per team • Team Pass + Meals ₹1,199 per team • 19–20 Dec 2026</span>
        </div>
      </div>

      {/* Milestone Thresholds Banner */}
      <div
        style={{
          background: '#FFFFFF',
          border: '1.5px solid #E2E8F0',
          borderRadius: '16px',
          padding: '24px',
          marginBottom: '32px',
          boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
              Referral Milestones
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748B' }}>
              Milestones track confirmed paid squad referrals. A reward is promised only when an organizer adds a reward label to that milestone.
            </p>
          </div>
          {contestCutoff && (
            <div
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                padding: '6px 14px',
                borderRadius: '8px',
                fontSize: '12px',
                color: '#B91C1C',
                fontWeight: 700,
              }}
            >
              Contest Cutoff: {contestCutoff}
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          {milestones.map((thresh, idx) => (
            <div
              key={thresh.threshold}
              style={{
                background: '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '12px',
                padding: '16px',
              }}
            >
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: 'var(--brand-orange-text)' }}>
                TIER {idx + 1}
              </span>
              <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 2px' }}>
                {thresh.threshold} Squads
              </div>
              <div style={{ fontSize: '12.5px', color: '#475569' }}>
                {thresh.reward_label || 'Milestone threshold; no specific reward is promised.'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* LEADERBOARD CARD (Full-Width, Single Column) */}
      <div
        style={{
          background: '#FFFFFF',
          border: '1.5px solid #CBD5E1',
          borderRadius: '16px',
          padding: '28px',
          boxShadow: '4px 4px 0 #0B0F19',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '18px' }}>
          <h2
            style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontSize: '20px',
              fontWeight: 800,
              color: '#0B0F19',
              margin: 0,
            }}
          >
            {finalized ? '🏆 Final Results' : '📊 Live Leaderboard'}
          </h2>
          <button
            type="button"
            onClick={() => void fetchLeaderboard()}
            disabled={loadingLb}
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: '11px',
              padding: '7px 12px',
              background: loadingLb ? '#F1F5F9' : '#FFFFFF',
              color: '#334155',
              border: '1px solid #CBD5E1',
              borderRadius: '7px',
              fontWeight: 700,
              cursor: loadingLb ? 'wait' : 'pointer',
            }}
          >
            {loadingLb ? 'Updating…' : '↻ Refresh standings'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '18px' }}>
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 16px' }}>
            <strong style={{ display: 'block', fontSize: '24px', color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
              {totalPaidReferrals}
            </strong>
            <span style={{ fontSize: '12px', color: '#64748B' }}>Confirmed paid referrals</span>
          </div>
          <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '12px 16px' }}>
            <strong style={{ display: 'block', fontSize: '24px', color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
              {approvedAmbassadorCount}
            </strong>
            <span style={{ fontSize: '12px', color: '#64748B' }}>Approved ambassadors</span>
          </div>
        </div>

        {/* Category Tabs */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
          <button
            type="button"
            onClick={() => setActiveTab('student_ambassador')}
            style={{
              flex: 1,
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              fontFamily: "'Space Grotesk', sans-serif",
              cursor: 'pointer',
              border: activeTab === 'student_ambassador' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
              background: activeTab === 'student_ambassador' ? '#0B0F19' : '#FFFFFF',
              color: activeTab === 'student_ambassador' ? '#FFFFFF' : '#475569',
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            🎓 Student Ambassadors
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('influencer')}
            style={{
              flex: 1,
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              fontFamily: "'Space Grotesk', sans-serif",
              cursor: 'pointer',
              border: activeTab === 'influencer' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
              background: activeTab === 'influencer' ? '#0B0F19' : '#FFFFFF',
              color: activeTab === 'influencer' ? '#FFFFFF' : '#475569',
              transition: 'background 0.15s, color 0.15s',
            }}
          >
            📣 Creators & Influencers
          </button>
        </div>

        {leaderboardError ? (
          <div
            role="alert"
            style={{
              textAlign: 'center',
              padding: '24px 16px',
              color: '#991B1B',
              fontSize: '13px',
              background: '#FEF2F2',
              borderRadius: '10px',
            }}
          >
            <p style={{ margin: '0 0 12px' }}>{leaderboardError}</p>
            <button
              type="button"
              onClick={() => void fetchLeaderboard()}
              disabled={loadingLb}
              style={{
                padding: '8px 14px',
                border: '1px solid #FCA5A5',
                borderRadius: '7px',
                background: '#FFFFFF',
                color: '#991B1B',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
          </div>
        ) : loadingLb ? (
          <DashboardLoader>Loading standings…</DashboardLoader>
        ) : currentLeaderboard.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '40px 20px',
              color: '#64748B',
              fontSize: '13.5px',
              background: '#F8FAFC',
              borderRadius: '10px',
            }}
          >
            No referrals recorded yet. Be the first to refer squads and top the podium!
          </div>
        ) : (
          <>
            <input
              type="search"
              value={leaderboardSearch}
              onChange={(e) => setLeaderboardSearch(e.target.value)}
              placeholder="Search by name or campus…"
              aria-label="Search leaderboard"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '10px 14px',
                border: '1px solid #CBD5E1',
                borderRadius: '8px',
                fontSize: '13px',
                marginBottom: '14px',
              }}
            />
            {currentLeaderboard.filter((item) =>
              `${item.name} ${item.college || ''}`.toLowerCase().includes(leaderboardSearch.trim().toLowerCase())
            ).length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px', color: '#64748B', background: '#F8FAFC', borderRadius: '10px', fontSize: '13px' }}>
                No matching ambassadors found.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {currentLeaderboard
                  .filter((item) =>
                    `${item.name} ${item.college || ''}`.toLowerCase().includes(leaderboardSearch.trim().toLowerCase())
                  )
                  .map((item) => (
                    <div
                      key={`${activeTab}-${item.rank}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        borderRadius: '10px',
                        background:
                          item.rank === 1 ? '#FFFBEB' : item.rank === 2 ? '#F8FAFC' : item.rank === 3 ? '#FFF7ED' : '#FFFFFF',
                        border:
                          item.rank === 1
                            ? '1.5px solid #FCD34D'
                            : item.rank === 2
                            ? '1.5px solid #CBD5E1'
                            : item.rank === 3
                            ? '1.5px solid #FDBA74'
                            : '1px solid #E2E8F0',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                        <span
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '12px',
                            fontWeight: 800,
                            flexShrink: 0,
                            background:
                              item.rank === 1 ? '#F59E0B' : item.rank === 2 ? '#64748B' : item.rank === 3 ? '#D97706' : '#F1F5F9',
                            color: item.rank <= 3 ? '#FFFFFF' : '#475569',
                          }}
                        >
                          {item.rank === 1 ? '🥇' : item.rank === 2 ? '🥈' : item.rank === 3 ? '🥉' : item.rank}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: '14px', color: '#0F172A', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.name}
                          </strong>
                          {item.college && (
                            <span style={{ fontSize: '12px', color: '#64748B', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.college}
                            </span>
                          )}
                          {item.milestoneBadges && item.milestoneBadges.length > 0 && (
                            <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                              {item.milestoneBadges.map((badge) => (
                                <span
                                  key={badge.threshold}
                                  style={{
                                    borderRadius: 999,
                                    padding: '2px 7px',
                                    background: '#ECFDF5',
                                    color: '#047857',
                                    fontSize: 10,
                                    fontWeight: 700,
                                  }}
                                >
                                  {badge.threshold} reached{badge.rewardLabel ? ` · ${badge.rewardLabel}` : ''}
                                </span>
                              ))}
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <span style={{ fontSize: '18px', fontWeight: 800, color: '#0B0F19', fontFamily: "'Space Grotesk', sans-serif" }}>
                          {item.paidCount}
                        </span>
                        <span style={{ fontSize: '11px', color: '#64748B', display: 'block' }}>squads</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Top Referring Squads */}
      {(topReferringSquads || topSquadsError) && (
        <section
          style={{
            marginTop: 28,
            background: '#FFFFFF',
            border: '1.5px solid #CBD5E1',
            borderRadius: 16,
            padding: 24,
            boxShadow: '3px 3px 0 #0B0F19',
          }}
        >
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", margin: '0 0 6px', fontSize: 20 }}>Top Referring Squads</h2>
          <p style={{ color: '#64748B', fontSize: 13, margin: '0 0 14px' }}>Only squads that opted in appear here.</p>
          {topSquadsError ? (
            <div role="alert">
              <p>Top referring squads are temporarily unavailable.</p>
              <button type="button" className="btn-builder-white" disabled={loadingTopSquads}
                onClick={() => void fetchTopReferringSquads()}>Retry squad recognition</button>
            </div>
          ) : !topReferringSquads?.length ? (
            <p style={{ color: '#64748B', fontSize: 13 }}>No squads have reached the public recognition threshold yet.</p>
          ) : (
            <ol style={{ margin: 0, paddingLeft: 22, display: 'grid', gap: 8 }}>
              {topReferringSquads.map((squad, index) => (
                <li key={`${squad.teamName}-${index}`} style={{ padding: '9px 12px', background: '#F8FAFC', borderRadius: 8, color: '#334155' }}>
                  <strong>{squad.teamName}</strong>
                  <span style={{ float: 'right', fontWeight: 800 }}>{squad.paidCount} squads referred</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
