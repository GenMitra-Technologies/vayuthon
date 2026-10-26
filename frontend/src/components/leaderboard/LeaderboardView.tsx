import React, { useState, useEffect, useMemo } from 'react';

export interface LeaderboardRow {
  rank: number;
  collegeId: string;
  collegeName: string;
  city?: string;
  state?: string;
  logoUrl?: string;
  sizeCategory?: 'large' | 'small';
  studentStrength?: number;
  verifiedCount: number;
  score: number;
  perCapita?: number;
  rankChange24h?: number | 'new' | null;
  rankChange7d?: number | 'new' | null;
}

export interface CollegeDetail {
  college: {
    id: string;
    name: string;
    city?: string;
    state?: string;
    logoUrl?: string;
    sizeCategory?: 'large' | 'small';
    studentStrength?: number;
  };
  ranks: {
    overall: number | null;
    sizeCategory: number | null;
    perCapita: number | null;
  };
  stats: {
    verifiedParticipants: number;
    score: number;
    perCapita?: number;
    nextRankPointsNeeded: number;
  };
  themeBreakdown: Record<string, number>;
}

const HACKATHON_THEMES = [
  'Open Innovation',
  'Agriculture & Rural Development',
  'Disaster Management',
  'MedTech / BioTech / HealthTech',
  'Robotics & Drones',
  'Autonomous Systems & Automation',
  'Blockchain & Cybersecurity',
  'Renewable & Sustainable Energy',
  'Circular Economy & Waste-to-Wealth',
  'Assistive Technology & Independent Living',
  'Self Innovation',
];

export default function LeaderboardView() {
  const [scope, setScope] = useState<'overall' | 'large' | 'small' | 'per_capita' | 'rising' | 'theme'>('overall');
  const [selectedTheme, setSelectedTheme] = useState('Open Innovation');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFrozen, setIsFrozen] = useState(false);
  const [frozenAt, setFrozenAt] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [activeCollegeDetail, setActiveCollegeDetail] = useState<CollegeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copiedCollegeId, setCopiedCollegeId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    'https://vayuthonapi.genmitra.com';

  const fetchRankings = async () => {
    setLoading(true);
    try {
      let url = `${apiBase}/api/leaderboard?scope=${scope}`;
      if (scope === 'theme') {
        url += `&theme=${encodeURIComponent(selectedTheme)}`;
      }
      if (search.trim()) {
        url += `&q=${encodeURIComponent(search.trim())}`;
      }

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setRows(data.rankings || []);
          setIsFrozen(Boolean(data.isFrozen));
          setFrozenAt(data.frozenAt || null);
          setLastRefreshed(new Date());
        }
      }
    } catch (err) {
      console.error('Failed to fetch leaderboard rankings', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRankings();
  }, [scope, selectedTheme, search]);

  // Read URL query params for ?college=<id> on initial load
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const colId = params.get('college');
      if (colId) {
        loadCollegeDetail(colId);
      }
    }
  }, []);

  const loadCollegeDetail = async (collegeId: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/leaderboard/college/${collegeId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.detail) {
          setActiveCollegeDetail(data.detail);
        }
      }
    } catch (err) {
      console.error('Failed to load college detail', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleShare = async (col: LeaderboardRow) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com';
    const shareUrl = `${origin}/leaderboard?college=${col.collegeId}`;
    const shareText = `🔥 ${col.collegeName} is ranked #${col.rank} in the VAYUTHON 2026 Live College Leaderboard with ${col.score} points and ${col.verifiedCount} verified builders! Join the squad and represent our campus:`;

    if (typeof navigator !== 'undefined' && (navigator as any).share) {
      try {
        await navigator.share({
          title: `${col.collegeName} | VAYUTHON 2026 Leaderboard`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        // Fallback to clipboard if user dismissed or unsupported
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setCopiedCollegeId(col.collegeId);
      setTimeout(() => setCopiedCollegeId(null), 2500);
    } catch (err) {
      console.error('Failed to copy to clipboard', err);
    }
  };

  // Milestone metric: total verified builders across listed colleges
  const totalBuilders = useMemo(() => {
    return rows.reduce((acc, curr) => acc + (curr.verifiedCount || 0), 0);
  }, [rows]);

  const milestoneTarget = 500;
  const milestonePct = Math.min(100, Math.round((totalBuilders / milestoneTarget) * 100));

  // Top 3 for podium
  const top3 = rows.slice(0, 3);
  const remainingRows = rows.slice(3);

  const renderRankChange = (delta?: number | 'new' | null) => {
    if (delta === 'new') {
      return (
        <span style={{ fontSize: '10px', fontWeight: 800, color: '#4F46E5', background: '#EEF2FF', padding: '1px 5px', borderRadius: '4px' }}>
          NEW
        </span>
      );
    }
    if (typeof delta === 'number') {
      if (delta > 0) {
        return (
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#059669', display: 'inline-flex', alignItems: 'center' }}>
            ▲ +{delta}
          </span>
        );
      }
      if (delta < 0) {
        return (
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#DC2626', display: 'inline-flex', alignItems: 'center' }}>
            ▼ {delta}
          </span>
        );
      }
    }
    return <span style={{ color: '#94A3B8', fontSize: '11px' }}>—</span>;
  };

  return (
    <div style={{ maxWidth: '1140px', margin: '0 auto', padding: '36px 16px 80px' }}>
      {/* Hero Header */}
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#FFF1EB', border: '1.5px solid #FFD9CC', padding: '4px 12px', borderRadius: '9999px', marginBottom: '12px' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: isFrozen ? '#64748B' : '#FF5500', display: 'inline-block', boxShadow: isFrozen ? 'none' : '0 0 8px rgba(255, 85, 0, 0.6)' }}></span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: isFrozen ? '#475569' : '#FF5500', letterSpacing: '0.05em' }}>
            {isFrozen ? 'LEADERBOARD FINALIZED & FROZEN' : 'CAMPUS CLASH • LIVE COLLEGE RANKINGS'}
          </span>
        </div>

        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 'clamp(28px, 5vw, 44px)', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
          College vs College Live Leaderboard
        </h1>
        <p style={{ color: '#64748B', fontSize: '15.5px', maxWidth: '640px', margin: '0 auto 20px', lineHeight: 1.55 }}>
          Real-time institutional rankings for <strong>VAYUTHON 2026</strong> (19–20 Dec 2026 at Chalapathi University). Rally your faculty, students, and peers to capture the top spot.
        </p>

        {/* Milestone Progress Bar */}
        <div
          style={{
            maxWidth: '680px',
            margin: '0 auto 24px',
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '12px',
            padding: '14px 18px',
            boxShadow: '4px 4px 0 #0B0F19',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '6px' }}>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#0B0F19' }}>
              🎯 STATEWIDE BUILDER MILESTONE: {totalBuilders} / {milestoneTarget}
            </span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500' }}>
              {milestonePct}% REACHED
            </span>
          </div>
          <div style={{ width: '100%', height: '12px', background: '#F1F5F9', borderRadius: '9999px', overflow: 'hidden', border: '1px solid #CBD5E1' }}>
            <div
              style={{
                width: `${milestonePct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #FF5500 0%, #EA580C 100%)',
                borderRadius: '9999px',
                transition: 'width 0.5s ease',
              }}
            ></div>
          </div>
        </div>

        {/* Refresh & Last Updated Info */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', flexWrap: 'wrap', fontSize: '12px', color: '#64748B' }}>
          <span>
            Last refreshed: <strong>{lastRefreshed.toLocaleTimeString()}</strong>
          </span>
          <button
            type="button"
            onClick={fetchRankings}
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
            ↻ Refresh Now
          </button>
          <button
            type="button"
            onClick={() => setRulesOpen(!rulesOpen)}
            style={{
              background: '#FFF1EB',
              border: '1px solid #FFD9CC',
              borderRadius: '6px',
              padding: '4px 10px',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
              color: '#FF5500',
            }}
          >
            {rulesOpen ? 'Hide Scoring Rules' : '📖 How Points Work'}
          </button>
        </div>
      </div>

      {/* Rules Drawer / Explanation Panel */}
      {rulesOpen && (
        <div
          style={{
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '12px',
            padding: '20px 24px',
            marginBottom: '28px',
            boxShadow: '4px 4px 0 #0B0F19',
          }}
        >
          <h3 style={{ margin: '0 0 10px', fontSize: '15px', fontWeight: 800, color: '#0B0F19', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>⚖️</span> Official Scoring & Fair Play Rules
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Point Formula:</strong>
              Score = (Verified Participants × 1) + (Idea Checkpoint × 5) + (Confirmed Attendance × 3).
            </div>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Mixed Squads:</strong>
              Each participant is credited individually to their own college. Mixed squads split credit accurately.
            </div>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Size Categories:</strong>
              Colleges with ≥ 2,000 students are categorized as Large; smaller colleges compete on a dedicated Small Colleges leaderboard.
            </div>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Tie-Break Protocol:</strong>
              If scores are identical, the college that reached that score earliest in time takes the higher rank.
            </div>
          </div>
          <p style={{ margin: '14px 0 0', fontSize: '11.5px', color: '#64748B' }}>
            🔒 <em>Privacy Notice:</em> All rankings display strictly aggregate college counts. Student names, phone numbers, and emails are never exposed.
          </p>
        </div>
      )}

      {/* College Detail Modal (if active) */}
      {activeCollegeDetail && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 15, 25, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '16px',
              boxShadow: '8px 8px 0 #0B0F19',
              maxWidth: '560px',
              width: '100%',
              padding: '28px',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10.5px', fontWeight: 800, color: '#FF5500', textTransform: 'uppercase' }}>
                  // CAMPUS PROFILE
                </span>
                <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 2px' }}>
                  {activeCollegeDetail.college.name}
                </h2>
                <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                  {[activeCollegeDetail.college.city, activeCollegeDetail.college.state].filter(Boolean).join(', ')} • {activeCollegeDetail.college.sizeCategory?.toUpperCase()} CAMPUS
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCollegeDetail(null)}
                style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#64748B' }}
              >
                ✕
              </button>
            </div>

            {/* Metric Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', marginBottom: '20px' }}>
              <div style={{ background: '#FFF1EB', border: '1px solid #FFD9CC', borderRadius: '8px', padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#FF5500' }}>OVERALL RANK</div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19' }}>
                  #{activeCollegeDetail.ranks.overall || '—'}
                </div>
              </div>
              <div style={{ background: '#EEF2FF', border: '1px solid #C7D2FE', borderRadius: '8px', padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#4F46E5' }}>TOTAL SCORE</div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19' }}>
                  {activeCollegeDetail.stats.score}
                </div>
              </div>
              <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>BUILDERS</div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19' }}>
                  {activeCollegeDetail.stats.verifiedParticipants}
                </div>
              </div>
            </div>

            {/* Next Rank Progress */}
            {activeCollegeDetail.stats.nextRankPointsNeeded > 0 && (
              <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '12px 14px', marginBottom: '20px', fontSize: '12.5px', color: '#334155' }}>
                ⚡ <strong>{activeCollegeDetail.stats.nextRankPointsNeeded} more points</strong> needed to surpass the next college in rank!
              </div>
            )}

            {/* Theme Breakdown */}
            <div style={{ marginBottom: '24px' }}>
              <h4 style={{ fontSize: '13px', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                Participants by Theme
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {Object.entries(activeCollegeDetail.themeBreakdown || {}).map(([thm, count]) => (
                  <div key={thm} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '6px 10px', background: '#F8FAFC', borderRadius: '6px' }}>
                    <span style={{ color: '#334155' }}>{thm}</span>
                    <strong style={{ color: '#0B0F19' }}>{count}</strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <a
                href={`/register?college=${activeCollegeDetail.college.id}&name=${encodeURIComponent(activeCollegeDetail.college.name)}`}
                className="btn-builder-orange"
                style={{ flex: 1, textAlign: 'center', padding: '10px 16px', fontSize: '13px', textDecoration: 'none' }}
              >
                Register Under This College →
              </a>
              <button
                type="button"
                onClick={() =>
                  handleShare({
                    rank: activeCollegeDetail.ranks.overall || 1,
                    collegeId: activeCollegeDetail.college.id,
                    collegeName: activeCollegeDetail.college.name,
                    verifiedCount: activeCollegeDetail.stats.verifiedParticipants,
                    score: activeCollegeDetail.stats.score,
                  })
                }
                className="btn-builder-white"
                style={{ padding: '10px 16px', fontSize: '13px', cursor: 'pointer' }}
              >
                {copiedCollegeId === activeCollegeDetail.college.id ? '✓ Link Copied!' : '🔗 Share Link'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scope Navigation Tabs & Search */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
        {/* Scope Tabs */}
        <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', scrollbarWidth: 'none' }}>
          {[
            { id: 'overall', label: 'Overall', icon: '🌍' },
            { id: 'large', label: 'Large Colleges (≥2k)', icon: '🏛️' },
            { id: 'small', label: 'Small Colleges (<2k)', icon: '🏫' },
            { id: 'per_capita', label: 'Per Capita', icon: '🎯' },
            { id: 'theme', label: 'By Theme', icon: '💡' },
            { id: 'rising', label: 'Rising (7-Day)', icon: '🚀' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id as any)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                fontSize: '13px',
                fontWeight: 700,
                borderRadius: '8px',
                border: '1.5px solid #0B0F19',
                background: scope === tab.id ? '#0B0F19' : '#FFFFFF',
                color: scope === tab.id ? '#FFFFFF' : '#0B0F19',
                cursor: 'pointer',
                boxShadow: scope === tab.id ? '2px 2px 0 #FF5500' : '2px 2px 0 #0B0F19',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Filter controls row: Theme selector (if theme scope) + Search */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          {scope === 'theme' && (
            <div style={{ flex: '1 1 280px' }}>
              <select
                value={selectedTheme}
                onChange={(e) => setSelectedTheme(e.target.value)}
                className="form-input"
                style={{ width: '100%', padding: '9px 12px', fontSize: '13px', background: '#FFFFFF' }}
              >
                {HACKATHON_THEMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ flex: '1 1 280px', position: 'relative' }}>
            <input
              type="text"
              placeholder="Search college, city, or state..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-input"
              style={{ width: '100%', padding: '9px 12px 9px 36px', fontSize: '13px' }}
            />
            <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }}>
              🔍
            </span>
          </div>
        </div>
      </div>

      {/* Top 3 Podium Cards (when viewing overall/large/small and not searching) */}
      {!loading && !search.trim() && top3.length >= 3 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '32px' }}>
          {/* Silver #2 */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '12px',
              padding: '20px',
              boxShadow: '4px 4px 0 #94A3B8',
              position: 'relative',
              order: 1,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '24px' }}>🥈</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#475569', background: '#F1F5F9', padding: '3px 8px', borderRadius: '4px' }}>
                RANK #2
              </span>
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 800, margin: '0 0 4px', color: '#0B0F19' }}>
              {top3[1].collegeName}
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '0 0 14px' }}>
              {[top3[1].city, top3[1].state].filter(Boolean).join(', ')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #F1F5F9' }}>
              <div>
                <span style={{ fontSize: '11px', color: '#64748B' }}>Score:</span>{' '}
                <strong style={{ fontSize: '16px', color: '#0B0F19' }}>{top3[1].score} pts</strong>
              </div>
              <a
                href={`/register?college=${top3[1].collegeId}&name=${encodeURIComponent(top3[1].collegeName)}`}
                style={{ fontSize: '12px', fontWeight: 700, color: '#FF5500', textDecoration: 'none' }}
              >
                Join Squad →
              </a>
            </div>
          </div>

          {/* Gold #1 */}
          <div
            style={{
              background: '#FFFBEB',
              border: '2.5px solid #0B0F19',
              borderRadius: '12px',
              padding: '24px 20px',
              boxShadow: '6px 6px 0 #FF5500',
              position: 'relative',
              order: 0,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '32px' }}>👑 🥇</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#B45309', background: '#FEF3C7', padding: '3px 8px', borderRadius: '4px', border: '1px solid #FDE68A' }}>
                LEADER #1
              </span>
            </div>
            <h3 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 4px', color: '#0B0F19' }}>
              {top3[0].collegeName}
            </h3>
            <p style={{ fontSize: '12.5px', color: '#64748B', margin: '0 0 14px' }}>
              {[top3[0].city, top3[0].state].filter(Boolean).join(', ')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1.5px solid #FDE68A' }}>
              <div>
                <span style={{ fontSize: '11px', color: '#64748B' }}>Score:</span>{' '}
                <strong style={{ fontSize: '18px', color: '#0B0F19' }}>{top3[0].score} pts</strong>{' '}
                <span style={{ fontSize: '11px', color: '#059669' }}>({top3[0].verifiedCount} builders)</span>
              </div>
              <a
                href={`/register?college=${top3[0].collegeId}&name=${encodeURIComponent(top3[0].collegeName)}`}
                className="btn-builder-orange"
                style={{ fontSize: '12px', padding: '6px 12px', textDecoration: 'none' }}
              >
                Join Squad →
              </a>
            </div>
          </div>

          {/* Bronze #3 */}
          <div
            style={{
              background: '#FFFFFF',
              border: '2px solid #0B0F19',
              borderRadius: '12px',
              padding: '20px',
              boxShadow: '4px 4px 0 #D97706',
              position: 'relative',
              order: 2,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '24px' }}>🥉</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#92400E', background: '#FEF3C7', padding: '3px 8px', borderRadius: '4px' }}>
                RANK #3
              </span>
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 800, margin: '0 0 4px', color: '#0B0F19' }}>
              {top3[2].collegeName}
            </h3>
            <p style={{ fontSize: '12px', color: '#64748B', margin: '0 0 14px' }}>
              {[top3[2].city, top3[2].state].filter(Boolean).join(', ')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #F1F5F9' }}>
              <div>
                <span style={{ fontSize: '11px', color: '#64748B' }}>Score:</span>{' '}
                <strong style={{ fontSize: '16px', color: '#0B0F19' }}>{top3[2].score} pts</strong>
              </div>
              <a
                href={`/register?college=${top3[2].collegeId}&name=${encodeURIComponent(top3[2].collegeName)}`}
                style={{ fontSize: '12px', fontWeight: 700, color: '#FF5500', textDecoration: 'none' }}
              >
                Join Squad →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Main Table / List */}
      <div
        style={{
          background: '#FFFFFF',
          border: '2px solid #0B0F19',
          borderRadius: '14px',
          boxShadow: '6px 6px 0 #0B0F19',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B' }}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>⏳</div>
            <p style={{ margin: 0, fontSize: '14px' }}>Computing real-time verified scores...</p>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B' }}>
            <div style={{ fontSize: '28px', marginBottom: '8px' }}>🏛️</div>
            <h3 style={{ margin: '0 0 6px', fontSize: '16px', color: '#0B0F19' }}>No colleges found</h3>
            <p style={{ margin: 0, fontSize: '13px' }}>
              {search.trim()
                ? `No colleges match "${search}". Try searching for another name or location.`
                : 'No colleges have verified participants in this category yet. Be the first to register!'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '640px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#475569' }}>
                  <th style={{ padding: '12px 16px', width: '70px' }}>RANK</th>
                  <th style={{ padding: '12px 12px', width: '60px' }}>24H</th>
                  <th style={{ padding: '12px 16px' }}>COLLEGE / INSTITUTION</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center', width: '100px' }}>BUILDERS</th>
                  {scope === 'per_capita' && (
                    <th style={{ padding: '12px 16px', textAlign: 'center', width: '120px' }}>PER 100 STU.</th>
                  )}
                  <th style={{ padding: '12px 16px', textAlign: 'center', width: '100px' }}>SCORE</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right', width: '220px' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.collegeId}
                    style={{
                      borderBottom: '1px solid #F1F5F9',
                      transition: 'background 0.15s ease',
                      cursor: 'pointer',
                    }}
                    onClick={() => loadCollegeDetail(row.collegeId)}
                    onMouseEnter={(e) => (e.currentTarget.style.background = '#F8FAFC')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = '#FFFFFF')}
                  >
                    {/* Rank */}
                    <td style={{ padding: '14px 16px', fontWeight: 800, fontSize: '15px', color: '#0B0F19' }}>
                      {row.rank === 1 ? '🥇 1' : row.rank === 2 ? '🥈 2' : row.rank === 3 ? '🥉 3' : `#${row.rank}`}
                    </td>

                    {/* Rank Change */}
                    <td style={{ padding: '14px 12px' }}>
                      {renderRankChange(row.rankChange24h)}
                    </td>

                    {/* College Details */}
                    <td style={{ padding: '14px 16px' }}>
                      <div style={{ fontWeight: 700, fontSize: '14px', color: '#0B0F19' }}>
                        {row.collegeName}
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#64748B', display: 'flex', gap: '8px', alignItems: 'center', marginTop: '2px' }}>
                        <span>{[row.city, row.state].filter(Boolean).join(', ') || 'Andhra Pradesh'}</span>
                        {row.sizeCategory && (
                          <span
                            style={{
                              fontFamily: "'JetBrains Mono', monospace",
                              fontSize: '9.5px',
                              padding: '1px 5px',
                              borderRadius: '3px',
                              background: row.sizeCategory === 'large' ? '#EEF2FF' : '#F1F5F9',
                              color: row.sizeCategory === 'large' ? '#4F46E5' : '#475569',
                              border: `1px solid ${row.sizeCategory === 'large' ? '#C7D2FE' : '#E2E8F0'}`,
                              textTransform: 'uppercase',
                            }}
                          >
                            {row.sizeCategory}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Verified Count */}
                    <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: '13.5px',
                          color: '#059669',
                          background: '#ECFDF5',
                          padding: '3px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        {row.verifiedCount}
                      </span>
                    </td>

                    {/* Per Capita (if applicable) */}
                    {scope === 'per_capita' && (
                      <td style={{ padding: '14px 16px', textAlign: 'center', fontWeight: 700, fontSize: '13px', color: '#334155' }}>
                        {row.perCapita !== undefined ? `${row.perCapita.toFixed(2)}` : '—'}
                      </td>
                    )}

                    {/* Score */}
                    <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                      <span
                        style={{
                          fontFamily: "'JetBrains Mono', monospace",
                          fontWeight: 800,
                          fontSize: '14px',
                          color: '#FF5500',
                          background: '#FFF1EB',
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: '1px solid #FFD9CC',
                        }}
                      >
                        {row.score}
                      </span>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '14px 16px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                        <a
                          href={`/register?college=${row.collegeId}&name=${encodeURIComponent(row.collegeName)}`}
                          className="btn-builder-orange"
                          style={{
                            fontSize: '11.5px',
                            padding: '6px 12px',
                            textDecoration: 'none',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Register →
                        </a>
                        <button
                          type="button"
                          onClick={() => handleShare(row)}
                          className="btn-builder-white"
                          title="Share campus standing"
                          style={{
                            fontSize: '11.5px',
                            padding: '6px 10px',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {copiedCollegeId === row.collegeId ? '✓ Copied' : '🔗 Share'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
