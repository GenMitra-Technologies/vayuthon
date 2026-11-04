import React, { useState, useEffect, useMemo, useRef, Component, type ReactNode } from 'react';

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
  tierBadge?: string;
  rankChange24h?: number | 'new' | null;
  rankChange7d?: number | 'new' | null;
}

export interface PartnerWallCollege {
  id: string;
  name: string;
  city?: string;
  state?: string;
  logoUrl?: string;
}

export interface SpotlightCollege {
  college?: {
    id: string;
    name: string;
    city?: string;
    state?: string;
    logoUrl?: string;
  };
  collegeId?: string;
  collegeName?: string;
  city?: string;
  state?: string;
  logoUrl?: string;
  headline: string;
  text: string;
  imageUrl?: string;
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
  recognitionStatus?: string;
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

function LeaderboardViewContent() {
  const [scope, setScope] = useState<'overall' | 'large' | 'small' | 'per_capita' | 'rising' | 'theme'>('overall');
  const [selectedTheme, setSelectedTheme] = useState('Open Innovation');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [partnerWall, setPartnerWall] = useState<PartnerWallCollege[]>([]);
  const [spotlightCollege, setSpotlightCollege] = useState<SpotlightCollege | null>(null);
  const [displayMode, setDisplayMode] = useState<'recognition' | 'full_ranking'>('recognition');
  const [displayLabel, setDisplayLabel] = useState('Campus Spotlight');
  const [showRankNumbersInTop10, setShowRankNumbersInTop10] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const rankingsRequest = useRef<AbortController | null>(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [frozenAt, setFrozenAt] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [activeCollegeDetail, setActiveCollegeDetail] = useState<CollegeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [copiedCollegeId, setCopiedCollegeId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [partnerWallFilter, setPartnerWallFilter] = useState('');

  const apiBase = (
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    ''
  ).replace(/\/+$/, '');

  const fetchRankings = async () => {
    rankingsRequest.current?.abort();
    const controller = new AbortController();
    rankingsRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setLoading(true);
    setLoadError('');
    try {
      let queryPath = `/api/leaderboard?scope=${scope}`;
      if (scope === 'theme') {
        queryPath += `&theme=${encodeURIComponent(selectedTheme)}`;
      }
      if (search.trim()) {
        queryPath += `&q=${encodeURIComponent(search.trim())}`;
      }

      let res: Response;
      const primaryUrl = apiBase ? `${apiBase}${queryPath}` : queryPath;
      try {
        res = await fetch(primaryUrl, { signal: controller.signal, cache: 'no-cache' });
      } catch (err: any) {
        if (controller.signal.aborted) throw err;
        // If primary call failed (e.g. CORS block from localhost or network failure), fallback to same-origin path
        if (apiBase) {
          res = await fetch(queryPath, { signal: controller.signal, cache: 'no-cache' });
        } else {
          throw err;
        }
      }

      if (!res.ok && apiBase) {
        const fallbackRes = await fetch(queryPath, { signal: controller.signal, cache: 'no-cache' }).catch(() => null);
        if (fallbackRes && fallbackRes.ok) {
          res = fallbackRes;
        }
      }

      if (!res.ok) throw new Error('Could not load campus spotlight.');
      const data = await res.json();
      if (!data.success || !Array.isArray(data.rankings)) throw new Error('Could not load campus spotlight.');
      if (rankingsRequest.current !== controller) return;
      setRows(data.rankings);
      setPartnerWall(Array.isArray(data.partnerWall) ? data.partnerWall : []);
      setSpotlightCollege(data.spotlightCollege || null);
      setDisplayMode(data.publicDisplayMode || data.displayMode || 'recognition');
      setDisplayLabel(data.publicDisplayLabel || data.displayLabel || 'Campus Spotlight');
      setShowRankNumbersInTop10(data.showRankNumbersInTop10 !== false);
      setIsFrozen(Boolean(data.isFrozen));
      setFrozenAt(data.frozenAt || null);
      setLastRefreshed(new Date());
    } catch (err) {
      if (rankingsRequest.current !== controller) return;
      setLoadError(controller.signal.aborted
        ? 'Campus spotlight took too long to load. Please try again.'
        : 'Could not load campus spotlight. Please try again.');
    } finally {
      clearTimeout(timeout);
      if (rankingsRequest.current === controller) {
        rankingsRequest.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void fetchRankings();
    return () => {
      rankingsRequest.current?.abort();
      rankingsRequest.current = null;
    };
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
      const detailPath = `/api/leaderboard/college/${collegeId}`;
      const primaryUrl = apiBase ? `${apiBase}${detailPath}` : detailPath;
      let res: Response;
      try {
        res = await fetch(primaryUrl, { cache: 'no-cache' });
      } catch (err) {
        if (apiBase) {
          res = await fetch(detailPath, { cache: 'no-cache' });
        } else {
          throw err;
        }
      }
      if (!res.ok && apiBase) {
        const fallbackRes = await fetch(detailPath, { cache: 'no-cache' }).catch(() => null);
        if (fallbackRes && fallbackRes.ok) res = fallbackRes;
      }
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

  const handleShare = async (col: { collegeId: string; collegeName: string; rank?: number; score?: number }) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com';
    const shareUrl = `${origin}/leaderboard?college=${col.collegeId}`;
    
    // Positive recognition wording
    const shareText = col.rank && col.rank <= 10 && showRankNumbersInTop10
      ? `🌟 ${col.collegeName} is recognized in the Top Campuses Spotlight for VAYUTHON 2026! Join our squad and build at Chalapathi University (19-20 Dec):`
      : `🌟 ${col.collegeName} is an Official Partner College of VAYUTHON 2026! Join our squad and build at Chalapathi University (19-20 Dec):`;

    if (typeof navigator !== 'undefined' && (navigator as any).share) {
      try {
        await navigator.share({
          title: `${col.collegeName} | VAYUTHON 2026 Partner Campus`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        // Fallback to clipboard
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

  // Milestone metric: total verified builders across spotlighted colleges
  const totalBuilders = useMemo(() => {
    return rows.reduce((acc, curr) => acc + (curr.verifiedCount || 0), 0);
  }, [rows]);

  const milestoneTarget = 500;
  const milestonePct = Math.min(100, Math.round((totalBuilders / milestoneTarget) * 100));

  // Filtered partner wall
  const filteredPartnerWall = useMemo(() => {
    if (!partnerWallFilter.trim()) return partnerWall;
    const q = partnerWallFilter.toLowerCase();
    return partnerWall.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.city && c.city.toLowerCase().includes(q)) ||
        (c.state && c.state.toLowerCase().includes(q))
    );
  }, [partnerWall, partnerWallFilter]);

  const renderRankOrTier = (row: LeaderboardRow) => {
    if (!showRankNumbersInTop10 && row.tierBadge) {
      const colors: Record<string, { bg: string; text: string; border: string }> = {
        'Premier Leader': { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
        'Spotlight Campus': { bg: '#EEF2FF', text: '#4338CA', border: '#C7D2FE' },
        'Distinguished Campus': { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
      };
      const style = colors[row.tierBadge] || { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' };
      return (
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '10px',
            fontWeight: 800,
            padding: '3px 8px',
            borderRadius: '6px',
            background: style.bg,
            color: style.text,
            border: `1px solid ${style.border}`,
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
          }}
        >
          {row.tierBadge}
        </span>
      );
    }

    if (row.rank === 1) return <span style={{ color: '#D97706', fontWeight: 800 }}>🥇 #1</span>;
    if (row.rank === 2) return <span style={{ color: '#475569', fontWeight: 800 }}>🥈 #2</span>;
    if (row.rank === 3) return <span style={{ color: '#B45309', fontWeight: 800 }}>🥉 #3</span>;
    return <span style={{ color: '#0B0F19', fontWeight: 800 }}>#{row.rank || '—'}</span>;
  };

  const renderRankChange = (delta?: number | 'new' | null) => {
    if (delta === 'new') {
      return (
        <span style={{ fontSize: '10px', fontWeight: 800, color: '#4F46E5', background: '#EEF2FF', padding: '1px 5px', borderRadius: '4px' }}>
          NEW
        </span>
      );
    }
    if (typeof delta === 'number' && delta > 0) {
      return (
        <span style={{ fontSize: '11px', fontWeight: 800, color: '#059669', display: 'inline-flex', alignItems: 'center' }}>
          ▲ +{delta}
        </span>
      );
    }
    return <span style={{ color: '#94A3B8', fontSize: '11px' }}>—</span>;
  };

  return (
    <div style={{ maxWidth: '1140px', margin: '0 auto', padding: '36px 16px 80px' }}>
      {/* Hero Header */}
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#FFF1EB', border: '1.5px solid #FFD9CC', padding: '4px 12px', borderRadius: '9999px', marginBottom: '12px' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: isFrozen ? '#64748B' : '#FF5500', display: 'inline-block', boxShadow: isFrozen ? 'none' : '0 0 8px rgba(255, 85, 0, 0.6)' }}></span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: isFrozen ? '#475569' : '#FF5500', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
            {isFrozen ? 'PROGRAMME RECOGNITION FINALIZED' : `PARTNER CAMPUS RECOGNITION • ${displayLabel.toUpperCase()}`}
          </span>
        </div>

        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 'clamp(28px, 5vw, 44px)', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
          {displayLabel}
        </h1>
        <p style={{ color: '#64748B', fontSize: '15.5px', maxWidth: '680px', margin: '0 auto 20px', lineHeight: 1.55 }}>
          Recognizing the premier higher-education innovation campuses of <strong>VAYUTHON 2026</strong> (19–20 Dec 2026 at Chalapathi University). Celebrating every partner institution empowering student builders.
        </p>

        {/* Action quick links */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '24px' }}>
          <a
            href="/partner-colleges"
            className="btn-builder-orange"
            style={{ fontSize: '12.5px', padding: '8px 16px', textDecoration: 'none' }}
          >
            🏛️ Institutional Partnership Info →
          </a>
          <a
            href="/college-portal"
            className="btn-builder-white"
            style={{ fontSize: '12.5px', padding: '8px 16px', textDecoration: 'none' }}
          >
            🔐 Institution SPOC Portal
          </a>
          <a
            href="/awards"
            className="btn-builder-white"
            style={{ fontSize: '12.5px', padding: '8px 16px', textDecoration: 'none' }}
          >
            🏆 Institutional Awards & Citations
          </a>
        </div>

        {/* State Milestone Progress */}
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#0B0F19' }}>
              🎯 {totalBuilders} / {milestoneTarget} verified builders
            </span>
            <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500' }}>
              {milestonePct}% of target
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

        {/* Refresh & Rules */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', flexWrap: 'wrap', fontSize: '12px', color: '#64748B' }}>
          <span>
            Updated: <strong>{lastRefreshed ? lastRefreshed.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Awaiting first update'}</strong>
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
            ↻ Refresh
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
            {rulesOpen ? 'Hide Recognition Framework' : '📖 Recognition Framework'}
          </button>
        </div>
      </div>

      {/* Rules & Recognition Framework */}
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
            <span>🏛️</span> Institutional Recognition & Spotlight Principles
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', fontSize: '13px', color: '#475569', lineHeight: 1.5 }}>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Inclusive Recognition:</strong>
              Every approved partner college is featured equally on our Partner Colleges Wall. Only top 10 campuses are highlighted in the Spotlight.
            </div>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Institutional Awards:</strong>
              Awards recognize diverse strengths (Best Small College, Per Capita, Innovation Champions, Hardware Ingenuity) so every active campus earns distinction.
            </div>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Private Faculty Insights:</strong>
              Institution SPOCs receive private portal access to monitor their own students' progress without public comparison.
            </div>
            <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', border: '1px solid #E2E8F0' }}>
              <strong style={{ color: '#0B0F19', display: 'block', marginBottom: '4px' }}>Builder Points Formula:</strong>
              Score = (Verified Participants × 1) + (Idea Submissions × 5) + (Attendance × 3).
            </div>
          </div>
        </div>
      )}

      {/* College of the Week Spotlight Banner (Admin-Selected) */}
      {spotlightCollege && (() => {
        const spotlightId = spotlightCollege.collegeId || spotlightCollege.college?.id || '';
        const spotlightName = spotlightCollege.collegeName || spotlightCollege.college?.name || 'Spotlight Campus';
        const spotlightLogo = spotlightCollege.imageUrl || spotlightCollege.logoUrl || spotlightCollege.college?.logoUrl;
        const spotlightHeadline = spotlightCollege.headline || spotlightName;
        return (
          <div
            style={{
              background: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
              border: '2.5px solid #0B0F19',
              borderRadius: '16px',
              padding: '24px 28px',
              marginBottom: '32px',
              boxShadow: '6px 6px 0 #0B0F19',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: '24px',
              flexWrap: 'wrap',
            }}
          >
            {spotlightLogo ? (
              <img
                src={spotlightLogo}
                alt={spotlightName}
                style={{
                  width: '84px',
                  height: '84px',
                  objectFit: 'contain',
                  background: '#FFFFFF',
                  borderRadius: '12px',
                  border: '2px solid #0B0F19',
                  padding: '6px',
                  boxShadow: '3px 3px 0 #0B0F19',
                }}
              />
            ) : (
              <div
                style={{
                  width: '84px',
                  height: '84px',
                  borderRadius: '12px',
                  background: '#FF5500',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '36px',
                  fontWeight: 900,
                  border: '2px solid #0B0F19',
                }}
              >
                🏛️
              </div>
            )}
            <div style={{ flex: 1, minWidth: '260px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#FDE68A', border: '1px solid #D97706', padding: '3px 10px', borderRadius: '4px', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px' }}>🌟</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#B45309', textTransform: 'uppercase' }}>
                  Featured Campus Spotlight
                </span>
              </div>
              <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>
                {spotlightHeadline}
              </h2>
              <p style={{ margin: '0 0 12px', fontSize: '14px', color: '#451A03', lineHeight: 1.5 }}>
                {spotlightCollege.text}
              </p>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                {spotlightId && (
                  <button
                    type="button"
                    onClick={() => loadCollegeDetail(spotlightId)}
                    className="btn-builder-orange"
                    style={{ fontSize: '12px', padding: '6px 14px', cursor: 'pointer' }}
                  >
                    View Campus Details →
                  </button>
                )}
                <a
                  href={`/register?college=${spotlightId}&name=${encodeURIComponent(spotlightName)}`}
                  className="btn-builder-white"
                  style={{ fontSize: '12px', padding: '6px 14px', textDecoration: 'none' }}
                >
                  Join Squad Under This Campus
                </a>
              </div>
            </div>
          </div>
        );
      })()}

      {/* College Detail Modal (Single College Isolated Profile) */}
      {activeCollegeDetail && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(11, 15, 25, 0.65)',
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
                  // PARTNER CAMPUS PROFILE
                </span>
                <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 2px' }}>
                  {activeCollegeDetail.college?.name || 'Partner College'}
                </h2>
                <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                  {[activeCollegeDetail.college?.city, activeCollegeDetail.college?.state].filter(Boolean).join(', ') || 'Andhra Pradesh'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCollegeDetail(null)}
                style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#64748B' }}
              >
                ✕
              </button>
            </div>

            {/* Recognition Badge Pill */}
            <div style={{ background: '#FFF7ED', border: '1.5px solid #FFEDD5', borderRadius: '8px', padding: '10px 14px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>🤝</span>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#9A3412' }}>
                {activeCollegeDetail.ranks?.overall && activeCollegeDetail.ranks.overall <= 10
                  ? `Top 10 Campus in VAYUTHON 2026 (${activeCollegeDetail.ranks.overall <= 3 ? `Rank #${activeCollegeDetail.ranks.overall}` : 'Spotlight Campus'})`
                  : 'Official Partner College of VAYUTHON 2026'}
              </span>
            </div>

            {/* Metric Cards - strictly positive counts */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px', marginBottom: '20px' }}>
              <div style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669' }}>VERIFIED BUILDERS</div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19' }}>
                  {activeCollegeDetail.stats?.verifiedParticipants ?? 0}
                </div>
              </div>
              <div style={{ background: '#EEF2FF', border: '1px solid #C7D2FE', borderRadius: '8px', padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#4F46E5' }}>CAMPUS SCORE</div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19' }}>
                  {activeCollegeDetail.stats?.score ?? 0}
                </div>
              </div>
            </div>

            {/* Theme Breakdown */}
            <div style={{ marginBottom: '24px' }}>
              <h4 style={{ fontSize: '12px', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace" }}>
                Builders Across Themes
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
                href={`/register?college=${activeCollegeDetail.college?.id || ''}&name=${encodeURIComponent(activeCollegeDetail.college?.name || '')}`}
                className="btn-builder-orange"
                style={{ flex: 1, textAlign: 'center', padding: '10px 16px', fontSize: '13px', textDecoration: 'none' }}
              >
                Register Under This Campus →
              </a>
              <button
                type="button"
                onClick={() => {
                  const cId = activeCollegeDetail.college?.id;
                  const cName = activeCollegeDetail.college?.name || 'Partner College';
                  if (cId) {
                    handleShare({
                      collegeId: cId,
                      collegeName: cName,
                      rank: activeCollegeDetail.ranks?.overall || undefined,
                    });
                  }
                }}
                className="btn-builder-white"
                style={{ padding: '10px 16px', fontSize: '13px', cursor: 'pointer' }}
              >
                {activeCollegeDetail.college?.id && copiedCollegeId === activeCollegeDetail.college.id ? '✓ Copied!' : '🔗 Share Recognition'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scope Navigation Tabs */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', scrollbarWidth: 'none' }}>
          {[
            { id: 'overall', label: 'Top 10 Spotlight', icon: '🌟' },
            { id: 'large', label: 'Large Campuses (≥2k)', icon: '🏛️' },
            { id: 'small', label: 'Small Campuses (<2k)', icon: '🏫' },
            { id: 'per_capita', label: 'Per Capita Leaders', icon: '🎯' },
            { id: 'theme', label: 'By Theme', icon: '💡' },
            { id: 'rising', label: 'Momentum Campuses', icon: '🚀' },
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

        {/* Filter controls row */}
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
              placeholder="Search spotlight campus by name or city..."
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

      {/* Main Top 10 Spotlight Table */}
      <div
        style={{
          background: '#FFFFFF',
          border: '2px solid #0B0F19',
          borderRadius: '14px',
          boxShadow: '6px 6px 0 #0B0F19',
          overflow: 'hidden',
          marginBottom: '50px',
        }}
      >
        <div style={{ padding: '16px 20px', background: '#F8FAFC', borderBottom: '2px solid #0B0F19', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h2 style={{ fontSize: '16px', fontWeight: 800, margin: 0, color: '#0B0F19', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>🌟</span> Top 10 Spotlight
            </h2>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              Campuses with verified participants (capped at Top 10 in accordance with Partner Recognition standards)
            </div>
          </div>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#4F46E5', background: '#EEF2FF', padding: '3px 8px', borderRadius: '4px' }}>
            {rows.length} Campuses Highlighted
          </span>
        </div>

        {loading ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B' }}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>⏳</div>
            <p style={{ margin: 0, fontSize: '14px' }} role="status">Loading campus spotlight…</p>
          </div>
        ) : loadError ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B' }}>
            <p style={{ margin: '0 0 12px', fontSize: '14px' }} role="alert">{loadError}</p>
            <button type="button" className="btn-builder-white" onClick={fetchRankings}>Try again</button>
          </div>
        ) : rows.length === 0 ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748B' }}>
            <div style={{ fontSize: '28px', marginBottom: '8px' }}>🏛️</div>
            <h3 style={{ margin: '0 0 6px', fontSize: '16px', color: '#0B0F19' }}>No campuses highlighted yet</h3>
            <p style={{ margin: 0, fontSize: '13px' }}>
              Partner campuses will appear here once verified builders are recorded.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '640px' }}>
              <thead>
                <tr style={{ background: '#FFFFFF', borderBottom: '2px solid #0B0F19', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#475569' }}>
                  <th style={{ padding: '12px 16px', width: '130px' }}>SPOTLIGHT / TIER</th>
                  <th style={{ padding: '12px 12px', width: '60px' }}>24H</th>
                  <th style={{ padding: '12px 16px' }}>COLLEGE / INSTITUTION</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center', width: '110px' }}>BUILDERS</th>
                  {scope === 'per_capita' && (
                    <th style={{ padding: '12px 16px', textAlign: 'center', width: '120px' }}>PER 100 STU.</th>
                  )}
                  <th style={{ padding: '12px 16px', textAlign: 'center', width: '110px' }}>POINTS</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right', width: '200px' }}>ACTIONS</th>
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
                    {/* Rank / Tier Badge */}
                    <td style={{ padding: '14px 16px', fontWeight: 800, fontSize: '14px' }}>
                      {renderRankOrTier(row)}
                    </td>

                    {/* Rank Change - only positive or new */}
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

                    {/* Per Capita */}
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
                          Join Squad →
                        </a>
                        <button
                          type="button"
                          onClick={() => handleShare(row)}
                          className="btn-builder-white"
                          title="Share recognition"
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

      {/* "Our Partner Colleges" Wall Section */}
      <div
        style={{
          background: '#FFFFFF',
          border: '2px solid #0B0F19',
          borderRadius: '16px',
          boxShadow: '6px 6px 0 #0B0F19',
          padding: '32px 24px',
          marginBottom: '40px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#F0FDF4', border: '1px solid #BBF7D0', padding: '3px 10px', borderRadius: '4px', marginBottom: '6px' }}>
              <span style={{ fontSize: '13px' }}>🤝</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
                All Approved Campuses
              </span>
            </div>
            <h2 style={{ fontSize: '24px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>
              Our Partner Colleges
            </h2>
            <p style={{ margin: 0, fontSize: '14px', color: '#64748B', maxWidth: '640px' }}>
              Every approved institution stands on this wall with equal prominence. Listed in alphabetical order, with zero ranks, zero scores, and zero comparison.
            </p>
          </div>

          <div style={{ minWidth: '240px' }}>
            <input
              type="text"
              placeholder="Filter partner colleges..."
              value={partnerWallFilter}
              onChange={(e) => setPartnerWallFilter(e.target.value)}
              className="form-input"
              style={{ width: '100%', padding: '8px 12px', fontSize: '13px' }}
            />
          </div>
        </div>

        {filteredPartnerWall.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 20px', color: '#64748B' }}>
            <p style={{ margin: 0, fontSize: '13.5px' }}>
              {partnerWallFilter
                ? `No partner colleges found matching "${partnerWallFilter}".`
                : 'Partner colleges are currently being onboarded.'}
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: '16px',
            }}
          >
            {filteredPartnerWall.map((col) => (
              <div
                key={col.id}
                style={{
                  background: '#F8FAFC',
                  border: '1.5px solid #0B0F19',
                  borderRadius: '10px',
                  padding: '16px',
                  boxShadow: '3px 3px 0 #0B0F19',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
                  {col.logoUrl ? (
                    <img
                      src={col.logoUrl}
                      alt={col.name}
                      style={{
                        width: '42px',
                        height: '42px',
                        objectFit: 'contain',
                        borderRadius: '6px',
                        background: '#FFFFFF',
                        border: '1px solid #CBD5E1',
                        padding: '2px',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '6px',
                        background: '#0B0F19',
                        color: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '18px',
                        fontWeight: 800,
                        flexShrink: 0,
                      }}
                    >
                      {(col.name || '?').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3
                      style={{
                        fontSize: '14px',
                        fontWeight: 800,
                        color: '#0B0F19',
                        margin: 0,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={col.name || ''}
                    >
                      {col.name || 'Partner College'}
                    </h3>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      {[col.city, col.state].filter(Boolean).join(', ') || 'Andhra Pradesh'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #E2E8F0' }}>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '9.5px',
                      fontWeight: 800,
                      color: '#059669',
                      background: '#ECFDF5',
                      padding: '2px 6px',
                      borderRadius: '4px',
                    }}
                  >
                    PARTNER CAMPUS
                  </span>
                  <a
                    href={`/register?college=${col.id}&name=${encodeURIComponent(col.name || '')}`}
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: '#FF5500',
                      textDecoration: 'none',
                    }}
                  >
                    Join Squad →
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Onboarding Callout Banner */}
      <div
        style={{
          background: '#0B0F19',
          color: '#FFFFFF',
          borderRadius: '16px',
          padding: '32px 28px',
          boxShadow: '6px 6px 0 #FF5500',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '20px',
        }}
      >
        <div>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500', textTransform: 'uppercase' }}>
            // INSTITUTIONAL INVITATION
          </span>
          <h3 style={{ fontSize: '22px', fontWeight: 800, margin: '6px 0 8px' }}>
            Want your college recognized as an Official Partner?
          </h3>
          <p style={{ margin: 0, color: '#94A3B8', fontSize: '14px', maxWidth: '600px', lineHeight: 1.5 }}>
            Principals and HODs can onboard their campus to receive an official On-Duty (OD) circular pack, customized posters, and private Institution SPOC monitoring.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <a
            href="/partner-colleges"
            className="btn-builder-orange"
            style={{ padding: '12px 20px', fontSize: '13.5px', textDecoration: 'none', whiteSpace: 'nowrap' }}
          >
            Onboard Your College →
          </a>
          <a
            href="/about-the-event"
            className="btn-builder-white"
            style={{ padding: '12px 20px', fontSize: '13.5px', textDecoration: 'none', whiteSpace: 'nowrap' }}
          >
            Why Trust Us
          </a>
        </div>
      </div>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack?: string;
}

class LeaderboardErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error),
      errorStack: error?.stack,
    };
  }

  componentDidCatch(error: Error, info: any) {
    console.error('Campus Spotlight Wall caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ maxWidth: '800px', margin: '40px auto', padding: '32px 24px', background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '16px', boxShadow: '6px 6px 0 #0B0F19', textAlign: 'center' }}>
          <div style={{ fontSize: '32px', marginBottom: '12px' }}>🏛️</div>
          <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '0 0 8px' }}>
            Campus Spotlight Wall is temporarily unavailable
          </h2>
          <p style={{ color: '#DC2626', fontSize: '14px', marginBottom: '12px', fontWeight: 700 }}>
            {this.state.errorMessage}
          </p>
          {this.state.errorStack && (
            <pre style={{ textAlign: 'left', background: '#F8FAFC', border: '1px solid #CBD5E1', padding: '12px', borderRadius: '8px', fontSize: '11px', color: '#B91C1C', overflowX: 'auto', maxHeight: '160px', marginBottom: '20px' }}>
              {this.state.errorStack}
            </pre>
          )}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px' }}>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '', errorStack: undefined })}
              className="btn-builder-orange"
              style={{ padding: '10px 20px', fontSize: '13px', cursor: 'pointer' }}
            >
              ↻ Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-builder-white"
              style={{ padding: '10px 20px', fontSize: '13px', cursor: 'pointer' }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function LeaderboardView() {
  return (
    <LeaderboardErrorBoundary>
      <LeaderboardViewContent />
    </LeaderboardErrorBoundary>
  );
}
