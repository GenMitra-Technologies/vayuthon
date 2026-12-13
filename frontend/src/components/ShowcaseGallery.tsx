import ListPagination, { useListPagination } from './ListPagination';
import { resolveApiBase } from '../utils/api-base';
import { useState, useEffect } from 'react';

interface ShowcaseSquad {
  id: string;
  name: string;
  track: string;
  project_title: string;
  project_description: string;
  demo_url?: string | null;
  repo_url?: string | null;
  video_url?: string | null;
  table_number?: string | null;
  votes: number;
}

export default function ShowcaseGallery() {
  const [squads, setSquads] = useState<ShowcaseSquad[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedTrack, setSelectedTrack] = useState('All');
  const [votingSquadId, setVotingSquadId] = useState<string | null>(null);
  const [isSubmittingVote, setIsSubmittingVote] = useState(false);
  const [voterToken, setVoterToken] = useState('');
  const [voteMsg, setVoteMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [hasVotedLocally, setHasVotedLocally] = useState<string | 'already-voted' | null>(null);

  const apiBase = resolveApiBase();

  useEffect(() => {
    // Check if voter token exists in localStorage
    const savedToken = localStorage.getItem('vayu_checkin_token') || localStorage.getItem('vayuthon_token');
    if (savedToken) setVoterToken(savedToken);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    setLoading(true);
    setLoadError('');
    let disposed = false;
    fetch(`${apiBase}/api/content/showcase`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load projects. Please try again.');
        const data = await response.json();
        if (!data.success || !Array.isArray(data.squads)) throw new Error('Unable to load projects. Please try again.');
        if (!disposed) setSquads(data.squads);
      })
      .catch(() => { if (!disposed) setLoadError('Unable to load projects. Please try again.'); })
      .finally(() => { clearTimeout(timeout); if (!disposed) setLoading(false); });
    return () => { disposed = true; controller.abort(); clearTimeout(timeout); };
  }, [apiBase, loadAttempt]);

  const tracks = ['All', ...Array.from(new Set(squads.map((s) => s.track).filter(Boolean)))];

  const filteredSquads = squads.filter((s) => {
    const matchesTrack = selectedTrack === 'All' || (s.track || '').toLowerCase() === selectedTrack.toLowerCase();
    const q = search.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (s.name || '').toLowerCase().includes(q) ||
      (s.project_title || '').toLowerCase().includes(q) ||
      (s.project_description || '').toLowerCase().includes(q);
    return matchesTrack && matchesSearch;
  });

  const pages = useListPagination(filteredSquads, JSON.stringify([search, selectedTrack]), 12);

  const handleVote = async (squadId: string) => {
    setVotingSquadId(squadId);
    if (!voterToken.trim()) {
      setVoteMsg({ type: 'error', text: 'Enter your builder check-in token or visitor ID to verify your vote.' });
      return;
    }

    try {
      setIsSubmittingVote(true);
      setVoteMsg(null);
      const res = await fetch(`${apiBase}/api/content/showcase/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voterToken: voterToken.trim(), squadId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to submit vote');
      }

      setVoteMsg({ type: 'success', text: 'Vote counted! Thank you for supporting builder innovation.' });
      setHasVotedLocally(squadId);
      // Update live vote count locally
      setSquads((prev) =>
        prev.map((s) => (s.id === squadId ? { ...s, votes: (s.votes || 0) + 1 } : s))
      );
      setTimeout(() => {
        setVotingSquadId(null);
        setVoteMsg(null);
      }, 2500);
    } catch (err: any) {
      if (String(err.message || '').toLowerCase().includes('already cast your community vote')) {
        setHasVotedLocally('already-voted');
      }
      setVoteMsg({ type: 'error', text: err.message || 'Unable to record vote' });
    } finally {
      setIsSubmittingVote(false);
    }
  };

  return (
    <div className="showcase-gallery" style={{ maxWidth: '1200px', margin: '0 auto', padding: '32px 20px', fontFamily: "'Inter', sans-serif" }}>
      {/* Hero Header */}
      <div className="showcase-gallery__hero" style={{ textAlign: 'center', marginBottom: '36px' }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#FF5500', letterSpacing: '0.08em', marginBottom: '6px' }}>
          // VAYUTHON EXPO & COMMUNITY SHOWCASE
        </div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '36px', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px' }}>
          Project Innovation Gallery
        </h1>
        <p style={{ color: '#475569', fontSize: '15px', maxWidth: '640px', margin: '0 auto', lineHeight: 1.6 }}>
          Explore hardware prototypes, autonomous drones, AI systems, and hybrid inventions built during the 24-hour sprint. Cast your vote for the Community Choice Award!
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="showcase-gallery__filters" style={{
        background: '#FFFFFF',
        border: '1.5px solid #0B0F19',
        borderRadius: '16px',
        padding: '20px 24px',
        boxShadow: '4px 4px 0 #0B0F19',
        marginBottom: '32px',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '16px',
      }}>
        {/* Track Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {tracks.map((tr) => (
            <button
              key={tr}
              type="button"
              onClick={() => setSelectedTrack(tr)}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                border: selectedTrack === tr ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                background: selectedTrack === tr ? '#0B0F19' : '#FFFFFF',
                color: selectedTrack === tr ? '#FFFFFF' : '#475569',
                boxShadow: selectedTrack === tr ? '2px 2px 0 #FF5500' : 'none',
                textTransform: 'capitalize',
              }}
            >
              {tr}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="showcase-gallery__search" style={{ minWidth: '240px', flex: '1', maxWidth: '360px' }}>
          <input
            type="text"
            aria-label="Search projects, squad names, or tags"
            placeholder="Search projects, squad names, tags..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 14px',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              fontSize: '13px',
              boxSizing: 'border-box',
            }}
          />
        </div>
      </div>

      {/* Voting Token Bar (Sticky or In-Page Notice) */}
      <div className="showcase-gallery__vote-bar" style={{
        background: '#FFFBEB',
        border: '1px solid #FDE68A',
        borderRadius: '12px',
        padding: '14px 20px',
        marginBottom: '28px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        fontSize: '13px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '18px' }}>🗳️</span>
          <div>
            <strong>Community Choice Award:</strong> Every verified attendee and squad builder can cast 1 vote.
          </div>
        </div>
        <div className="showcase-gallery__token" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="text"
            aria-label="Builder check-in token or visitor ID for voting"
            placeholder="Enter Check-in Token / Pass ID"
            value={voterToken}
            onChange={(e) => setVoterToken(e.target.value)}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid #CBD5E1',
              fontSize: '12px',
              fontFamily: "'JetBrains Mono', monospace",
              width: '220px',
            }}
          />
        </div>
      </div>

      {/* Squad Cards Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748B' }}>
          Loading builder projects…
        </div>
      ) : loadError ? (
        <div role="alert" style={{
          background: '#FFFFFF',
          border: '1.5px solid #FCA5A5',
          borderRadius: '16px',
          padding: '36px 20px',
          textAlign: 'center',
          color: '#991B1B',
          boxShadow: '4px 4px 0 #F87171',
        }}>
          <div style={{ fontSize: '32px', marginBottom: '10px' }}>⚠️</div>
          <h3 style={{ margin: '0 0 8px', fontSize: '18px', color: '#991B1B' }}>Unable to load showcase projects</h3>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#7F1D1D' }}>{loadError}</p>
          <button
            type="button"
            className="btn-builder-white"
            onClick={() => setLoadAttempt((value) => value + 1)}
            style={{ cursor: 'pointer' }}
          >
            Try again
          </button>
        </div>
      ) : filteredSquads.length === 0 ? (
        <div style={{
          background: '#FFFFFF',
          border: '1px dashed #CBD5E1',
          borderRadius: '16px',
          padding: '48px 24px',
          textAlign: 'center',
          color: '#64748B',
        }}>
          <div style={{ fontSize: '32px', marginBottom: '10px' }}>🚀</div>
          <h3 style={{ margin: 0, fontSize: '18px', color: '#0B0F19' }}>No Projects Found</h3>
          <p style={{ margin: '6px 0 0', fontSize: '13px' }}>Try selecting a different domain or clearing your search term.</p>
        </div>
      ) : (<>
          <ListPagination label="Showcase projects" pagination={pages} disabled={isSubmittingVote} />
          <div className="showcase-gallery__grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '24px' }}>
          {pages.items.map((squad) => {
            const isVotingThis = votingSquadId === squad.id;
            const hasVotedThis = hasVotedLocally !== null;
            const votedForThis = hasVotedLocally === squad.id;

            return (
              <div
                key={squad.id}
                style={{
                  background: '#FFFFFF',
                  border: '1.5px solid #0B0F19',
                  borderRadius: '16px',
                  padding: '24px',
                  boxShadow: '4px 4px 0 #0B0F19',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '16px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                    <span style={{
                      padding: '3px 8px',
                      borderRadius: '4px',
                      fontSize: '10px',
                      fontWeight: 800,
                      fontFamily: "'JetBrains Mono', monospace",
                      background: '#EEF2FF',
                      color: '#4338CA',
                    }}>
                      {(squad.track || 'Open Innovation').toUpperCase()}
                    </span>
                    <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                      📍 {squad.table_number || 'Desk TBA'}
                    </span>
                  </div>

                  <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, margin: '0 0 4px', color: '#0B0F19' }}>
                    {squad.project_title}
                  </h3>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#FF5500', marginBottom: '10px' }}>
                    by {squad.name}
                  </div>

                  <p style={{ color: '#475569', fontSize: '13px', lineHeight: 1.55, margin: 0 }}>
                    {squad.project_description}
                  </p>
                </div>

                {/* External links */}
                {(squad.demo_url || squad.repo_url || squad.video_url) ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '11px' }}>
                    {squad.demo_url && (
                      <a
                        href={squad.demo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          padding: '4px 8px',
                          background: '#F1F5F9',
                          borderRadius: '4px',
                          color: '#0F172A',
                          textDecoration: 'none',
                          fontWeight: 600,
                        }}
                      >
                        🔗 Live Demo ↗
                      </a>
                    )}
                    {squad.repo_url && (
                      <a
                        href={squad.repo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          padding: '4px 8px',
                          background: '#F1F5F9',
                          borderRadius: '4px',
                          color: '#0F172A',
                          textDecoration: 'none',
                          fontWeight: 600,
                        }}
                      >
                        💻 Code Repo ↗
                      </a>
                    )}
                    {squad.video_url && (
                      <a
                        href={squad.video_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          padding: '4px 8px',
                          background: '#F1F5F9',
                          borderRadius: '4px',
                          color: '#0F172A',
                          textDecoration: 'none',
                          fontWeight: 600,
                        }}
                      >
                        📺 Pitch Video ↗
                      </a>
                    )}
                  </div>
                ) : null}

                {/* Footer with Upvote Button */}
                <div style={{ paddingTop: '14px', borderTop: '1px solid #E2E8F0', display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '14px' }}>⭐</span>
                    <strong style={{ fontSize: '14px', color: '#0B0F19' }}>{squad.votes || 0}</strong>
                    <span style={{ fontSize: '11px', color: '#64748B' }}>votes</span>
                  </div>

                  <button
                    type="button"
                    disabled={hasVotedThis || isSubmittingVote}
                    onClick={() => {
                      if (!voterToken) {
                        setVotingSquadId(squad.id);
                        setVoteMsg({ type: 'error', text: 'Please enter your check-in token in the top banner to vote.' });
                        return;
                      }
                      handleVote(squad.id);
                    }}
                    style={{
                      padding: '8px 16px',
                      borderRadius: '8px',
                      background: votedForThis ? '#DCFCE7' : '#0B0F19',
                      color: votedForThis ? '#166534' : '#FFFFFF',
                      border: votedForThis ? '1px solid #86EFAC' : 'none',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: hasVotedThis || isSubmittingVote ? 'default' : 'pointer',
                      boxShadow: hasVotedThis ? 'none' : '2px 2px 0 #FF5500',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      opacity: isSubmittingVote && isVotingThis ? 0.7 : 1,
                    }}
                  >
                    {votedForThis ? '✓ Voted' : hasVotedThis ? 'Vote already cast' : isSubmittingVote && isVotingThis ? 'Voting…' : '▲ Upvote'}
                  </button>
                </div>

                {isVotingThis && voteMsg && (
                  <div role={voteMsg.type === 'error' ? 'alert' : 'status'} aria-live={voteMsg.type === 'error' ? 'assertive' : 'polite'} style={{
                    padding: '8px 12px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    background: voteMsg.type === 'error' ? '#FEE2E2' : '#DCFCE7',
                    color: voteMsg.type === 'error' ? '#991B1B' : '#166534',
                  }}>
                    {voteMsg.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </>)}
    </div>
  );
}
