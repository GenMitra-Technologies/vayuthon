import CollegePageHeader from './CollegePageHeader';
import { resolveApiBase } from '../../utils/api-base';
import CollegePagination from './CollegePagination';
import './spotlight.css';
import { useState, useEffect, useRef, Component, type ReactNode } from 'react';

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
    partner_status?: string | null;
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
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [spotlightCollege, setSpotlightCollege] = useState<SpotlightCollege | null>(null);
  const [displayMode, setDisplayMode] = useState<'recognition' | 'full_ranking'>('recognition');
  const [displayLabel, setDisplayLabel] = useState('Campus Spotlight');
  const [showRankNumbersInTop10, setShowRankNumbersInTop10] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const rankingsRequest = useRef<AbortController | null>(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [, setFrozenAt] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [activeCollegeDetail, setActiveCollegeDetail] = useState<CollegeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailProblem, setDetailProblem] = useState<{ collegeId: string; notFound: boolean } | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const [copiedCollegeId, setCopiedCollegeId] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const apiBase = resolveApiBase();

  const fetchRankings = async () => {
    rankingsRequest.current?.abort();
    const controller = new AbortController();
    rankingsRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setLoading(true);
    setLoadError('');
    try {
      let queryPath = `/api/leaderboard?scope=${scope}&limit=10&offset=${(page - 1) * 10}`;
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
      setTotal(Number.isFinite(data.total) ? data.total : data.rankings.length);
      setRows(data.rankings.slice(0, 10).map((row: any) => ({
        rank: row.rank,
        collegeId: row.college_id ?? row.collegeId,
        collegeName: row.college_name ?? row.collegeName,
        city: row.city, state: row.state,
        logoUrl: row.logo_url ?? row.logoUrl,
        sizeCategory: row.size_category ?? row.sizeCategory,
        verifiedCount: row.verified_participants ?? row.verifiedCount ?? 0,
        score: row.score ?? 0,
        perCapita: row.per_capita ?? row.perCapita,
        tierBadge: row.tier_badge ?? row.tierBadge,
      })));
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
  }, [scope, selectedTheme, search, page]);

  // Read URL query params for ?college=<id> on initial load
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const colId = params.get('college');
      if (colId) void loadCollegeDetail(colId);
    }
    return () => {
      detailRequest.current?.abort();
      detailRequest.current = null;
    };
  }, []);

  const loadCollegeDetail = async (collegeId: string) => {
    detailRequest.current?.abort();
    const request = new AbortController();
    detailRequest.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setActiveCollegeDetail(null);
    setDetailProblem(null);
    setDetailLoading(true);
    try {
      const detailPath = `/api/leaderboard/college/${encodeURIComponent(collegeId)}`;
      const primaryUrl = apiBase ? `${apiBase}${detailPath}` : detailPath;
      const options: RequestInit = { cache: 'no-cache', signal: request.signal };
      let res = await fetch(primaryUrl, options).catch(() => null);
      if ((!res || (!res.ok && res.status !== 404)) && apiBase && !request.signal.aborted) {
        res = await fetch(detailPath, options).catch(() => res);
      }
      if (detailRequest.current !== request) return;
      if (!res?.ok) {
        setDetailProblem({ collegeId, notFound: res?.status === 404 });
        return;
      }
      const data = await res.json();
      if (detailRequest.current !== request) return;
      if (data?.success !== true || data.detail?.college?.id !== collegeId) throw new Error('Unexpected campus profile');
      const detail = data.detail;
      setActiveCollegeDetail({
        ...detail,
        ranks: detail.ranks ?? { overall: detail.rank_overall, sizeCategory: detail.rank_size, perCapita: detail.rank_per_capita },
        stats: detail.stats ?? { verifiedParticipants: detail.verified_participants ?? 0, score: detail.total_score ?? 0, perCapita: detail.per_capita, nextRankPointsNeeded: detail.points_to_next_rank ?? 0 },
        themeBreakdown: detail.theme_breakdown ?? detail.themeBreakdown ?? {},
        recognitionStatus: detail.recognition_status ?? detail.recognitionStatus,
      });
    } catch {
      if (detailRequest.current === request) setDetailProblem({ collegeId, notFound: false });
    } finally {
      clearTimeout(timeout);
      if (detailRequest.current === request) {
        detailRequest.current = null;
        setDetailLoading(false);
      }
    }
  };

  const handleShare = async (col: { collegeId: string; collegeName: string; rank?: number; score?: number }) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com';
    const shareUrl = `${origin}/leaderboard?college=${encodeURIComponent(col.collegeId)}`;
    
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

  const renderRankOrTier = (row: LeaderboardRow) => {
    if (!showRankNumbersInTop10) {
      const colors: Record<string, { bg: string; text: string; border: string }> = {
        'Premier Leader': { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A' },
        'Spotlight Campus': { bg: '#EEF2FF', text: '#4338CA', border: '#C7D2FE' },
        'Distinguished Campus': { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
      };
      const style = colors[row.tierBadge || 'Top 10 Campus'] || { bg: '#F1F5F9', text: '#334155', border: '#CBD5E1' };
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
          {row.tierBadge || 'Top 10 Campus'}
        </span>
      );
    }

    if (row.rank === 1) return <span style={{ color: '#D97706', fontWeight: 800 }}>🥇 #1</span>;
    if (row.rank === 2) return <span style={{ color: '#475569', fontWeight: 800 }}>🥈 #2</span>;
    if (row.rank === 3) return <span style={{ color: '#B45309', fontWeight: 800 }}>🥉 #3</span>;
    return <span style={{ color: '#0B0F19', fontWeight: 800 }}>#{row.rank || '—'}</span>;
  };

  return (
    <div className="campus-spotlight" style={{ maxWidth: '1140px', margin: '0 auto', padding: '36px 16px 80px' }}>
      <CollegePageHeader
        current="/leaderboard/"
        title={displayLabel}
        description={<>Recognizing the higher-education innovation campuses of <strong>VAYUTHON 2026</strong> (19–20 Dec 2026 at Chalapathi University).</>}
      >
        {isFrozen && <p className="directory-kicker">Programme recognition finalized</p>}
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
      </CollegePageHeader>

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
              Every approved partner college is featured equally on our Partner Colleges Wall. The top 10 campuses are highlighted here. Explore all partner colleges in the college directory.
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
                  href={`/dashboard?action=register&college=${encodeURIComponent(spotlightId)}&name=${encodeURIComponent(spotlightName)}`}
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

      {detailLoading && <p role="status">Loading campus profile…</p>}
      {detailProblem && <div role="alert">
        <p>{detailProblem.notFound ? 'This campus profile was not found.' : 'Could not load the campus profile.'}</p>
        {!detailProblem.notFound && <button type="button" className="btn-builder-white"
          onClick={() => void loadCollegeDetail(detailProblem.collegeId)}>Retry campus profile</button>}
      </div>}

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
                  // CAMPUS PROFILE
                </span>
                <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0B0F19', margin: '4px 0 2px' }}>
                  {activeCollegeDetail.college?.name || 'Partner College'}
                </h2>
                <div style={{ fontSize: '12.5px', color: '#64748B' }}>
                  {[activeCollegeDetail.college?.city, activeCollegeDetail.college?.state].filter(Boolean).join(', ') || 'Location not provided'}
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
                  : activeCollegeDetail.college?.partner_status === 'partner'
                    ? 'Official Partner College of VAYUTHON 2026' : 'VAYUTHON 2026 Campus'}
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
                href={`/dashboard?action=register&college=${encodeURIComponent(activeCollegeDetail.college?.id || '')}&name=${encodeURIComponent(activeCollegeDetail.college?.name || '')}`}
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
              onClick={() => { setScope(tab.id as any); setPage(1); }}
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
                onChange={(e) => { setSelectedTheme(e.target.value); setPage(1); }}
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
              aria-label="Search spotlight colleges"
              placeholder="Search spotlight campus by name or city..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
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
              <span>🌟</span> {scope === 'overall' ? (displayMode === 'full_ranking' ? 'Campus Rankings' : 'Top 10 Spotlight') : `${displayMode === 'full_ranking' ? 'Rankings' : 'Top 10'} · ${{ large: 'Large Campuses', small: 'Small Campuses', per_capita: 'Per Capita', rising: 'Momentum', theme: selectedTheme }[scope]}`}
            </h2>
            <div style={{ fontSize: '12px', color: '#64748B' }}>
              Colleges ranked by verified participation and builder points.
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
            <table className="campus-ranking" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '640px' }}>
              <thead>
                <tr style={{ background: '#FFFFFF', borderBottom: '2px solid #0B0F19', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#475569' }}>
                  <th style={{ padding: '12px 16px', width: '130px' }}>{showRankNumbersInTop10 ? 'RANK' : 'RECOGNITION'}</th>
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

                    {/* College Details */}
                    <td style={{ padding: '14px 16px' }}>
                      <button className="campus-name-button" type="button" onClick={(event) => { event.stopPropagation(); void loadCollegeDetail(row.collegeId); }}>{row.collegeName}</button>
                      <div style={{ fontSize: '11.5px', color: '#64748B', display: 'flex', gap: '8px', alignItems: 'center', marginTop: '2px' }}>
                        <span>{[row.city, row.state].filter(Boolean).join(', ') || 'Location not provided'}</span>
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
                      <td className="campus-per-capita" style={{ padding: '14px 16px', textAlign: 'center', fontWeight: 700, fontSize: '13px', color: '#334155' }}>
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
                          href={`/dashboard?action=register&college=${encodeURIComponent(row.collegeId)}&name=${encodeURIComponent(row.collegeName)}`}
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

      {!loadError && <CollegePagination page={page} total={total} onChange={setPage} disabled={loading} />}

      <a className="spotlight-directory-link" href="/colleges/">
        <span><strong>Our Partner Colleges</strong><small>Explore every approved campus in our college directory.</small></span>
        <span aria-hidden="true">View colleges →</span>
      </a>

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
