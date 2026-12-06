import DashboardLoader from '../DashboardLoader';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { AuthUser } from '../types';

interface JudgeDeliberationViewProps {
  user: AuthUser | null;
  apiBase: string;
  token?: string | null;
}

export default function JudgeDeliberationView({ apiBase, token }: JudgeDeliberationViewProps) {
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const sessionRequest = useRef(0);
  const currentSessionId = useRef<string | null>(null);
  const [session, setSession] = useState<any | null>(null);
  const [selectedSquadId, setSelectedSquadId] = useState<string>('');
  const [rationale, setRationale] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const getAuthToken = () => token || (typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null);

  const loadSession = useCallback(async (quiet = false) => {
    const request = ++sessionRequest.current;
    if (!quiet) setLoading(true);
    try {
      const authToken = token || localStorage.getItem('vayuthon_token');
      if (!authToken) throw new Error('Sign in again to check deliberation status.');
      const res = await fetch(`${apiBase}/api/judge/deliberation/current`, {
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data.success || !('session' in data)) throw new Error('Couldn’t check deliberation status. Try refreshing.');
      if (request !== sessionRequest.current) return;
      const nextSession = data.session || null;
      if (currentSessionId.current !== (nextSession?.id ?? null)) {
        currentSessionId.current = nextSession?.id ?? null;
        setSelectedSquadId('');
        setRationale('');
        setMsg(null);
      }
      setSession(nextSession);
      setSessionError('');
    } catch (error) {
      if (request === sessionRequest.current) setSessionError(error instanceof Error ? error.message : 'Couldn’t check deliberation status.');
    } finally {
      if (request === sessionRequest.current) setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    void loadSession();
    const interval = setInterval(() => { void loadSession(true); }, 12000);
    return () => { clearInterval(interval); sessionRequest.current++; };
  }, [loadSession]);

  const handleVote = async (squadId: string) => {
    if (!session || sessionError || loading || submitting) return;
    setSubmitting(true);
    setMsg(null);
    const authToken = getAuthToken();
    try {
      const res = await fetch(`${apiBase}/api/judge/deliberation/vote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          deliberationId: session.id,
          selectedSquadId: squadId,
          rationale: rationale || 'Superior prototype execution and technical depth.',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to submit vote');
      setSelectedSquadId(squadId);
      setMsg({ type: 'success', text: 'Your vote has been submitted successfully!' });
      void loadSession(true);
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Error submitting vote' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !session) {
    return (
      <DashboardLoader>Loading final winners deliberation…</DashboardLoader>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Top Banner */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '3px 3px 0 #0B0F19',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <span style={{ fontSize: '24px' }}>⚖️</span>
            <h2 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19' }}>
              Final Winners Deliberation & Voting
            </h2>
          </div>
          <p style={{ margin: 0, color: '#64748B', fontSize: '13.5px', maxWidth: '640px', lineHeight: 1.5 }}>
            When the top teams are neck-and-neck, judges cast a direct confidential vote to decide the champions and certify the podium.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadSession()}
          disabled={loading || submitting}
          style={{
            padding: '8px 14px',
            background: '#F8FAFC',
            border: '1px solid #CBD5E1',
            borderRadius: '8px',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ⟳ Refresh Status
        </button>
      </div>

      {sessionError && <p role="alert">{sessionError}</p>}

      {msg && (
        <div style={{
          padding: '14px 18px',
          borderRadius: '10px',
          background: msg.type === 'success' ? '#ECFDF5' : '#FEF2F2',
          border: `1px solid ${msg.type === 'success' ? '#A7F3D0' : '#FECACA'}`,
          color: msg.type === 'success' ? '#065F46' : '#991B1B',
          fontSize: '13.5px',
          fontWeight: 700,
        }}>
          {msg.type === 'success' ? '✓ ' : '⚠ '}{msg.text}
        </div>
      )}

      {/* No Active Deliberation State */}
      {!sessionError && (!session || !['active', 'head_to_head'].includes(session.status)) && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '16px',
          padding: '50px 24px',
          textAlign: 'center',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>
            {session?.status === 'certified' ? '🏆' : '⏳'}
          </div>
          <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '19px', fontWeight: 800, color: '#0B0F19' }}>
            {session?.status === 'certified'
              ? 'Final Winners Certified'
              : 'Deliberation Voting Has Not Started'}
          </h3>
          <p style={{ color: '#64748B', fontSize: '13.5px', maxWidth: '520px', margin: '8px auto 0', lineHeight: 1.55 }}>
            {session?.status === 'certified'
              ? 'The final deliberation session has concluded and the official podium has been locked.'
              : 'Organizers will initiate the final winners round after table scores are compiled. Check back shortly.'}
          </p>
        </div>
      )}

      {/* Active Deliberation Voting Ballot */}
      {session && ['active', 'head_to_head'].includes(session.status) && (
        <div style={{
          background: '#0B0F19',
          color: '#FFFFFF',
          borderRadius: '16px',
          padding: '24px',
          boxShadow: '4px 4px 0 #FF5500',
          border: '1.5px solid #FF5500',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <span style={{ fontSize: '11px', color: '#FF5500', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                {sessionError ? 'VOTING STATUS UNAVAILABLE' : 'LIVE VOTING OPEN'}
              </span>
              <h3 style={{ margin: '4px 0 0', fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#FFFFFF' }}>
                {session.title || 'Grand Finale Lead Jury Deliberation'}
              </h3>
            </div>
            <span style={{ padding: '4px 12px', background: '#FF5500', borderRadius: '6px', fontSize: '12px', fontWeight: 800 }}>
              Cast Your Vote
            </span>
          </div>

          <p style={{ margin: '0 0 20px', fontSize: '13px', color: '#94A3B8', lineHeight: 1.5 }}>
            Review the top contenders below. Select the team you believe delivered the most impactful, complete project and cast your vote.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '20px' }}>
            {(session.topSquads || []).map((squad: any, idx: number) => {
              const isSelected = selectedSquadId === squad.id;
              return (
                <div
                  key={squad.id}
                  style={{
                    background: isSelected ? '#1E293B' : '#111827',
                    border: isSelected ? '2px solid #FF5500' : '1px solid #334155',
                    borderRadius: '12px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '16px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '11px', color: '#FF5500', fontWeight: 800, fontFamily: "'JetBrains Mono', monospace" }}>
                        CONTENDER #{idx + 1}
                      </span>
                      <span style={{ fontSize: '11px', color: '#94A3B8' }}>
                        📍 {squad.tableNumber || 'Desk TBA'}
                      </span>
                    </div>

                    <h4 style={{ margin: '4px 0 6px', fontSize: '18px', fontWeight: 800, color: '#FFFFFF' }}>
                      {squad.name}
                    </h4>
                    <div style={{ fontSize: '12px', color: '#94A3B8', marginBottom: '8px' }}>
                      Track: <strong style={{ color: '#CBD5E1' }}>{squad.track?.toUpperCase()}</strong>
                    </div>
                    <p style={{ margin: 0, fontSize: '13px', color: '#CBD5E1', lineHeight: 1.45 }}>
                      {squad.projectTitle || squad.problemStatement}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={submitting || loading || Boolean(sessionError)}
                    onClick={() => handleVote(squad.id)}
                    style={{
                      padding: '10px 16px',
                      borderRadius: '8px',
                      background: isSelected ? '#FF5500' : '#FFFFFF',
                      color: isSelected ? '#FFFFFF' : '#0B0F19',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: submitting ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {isSelected ? '✓ Voted for this Team' : `Vote for ${squad.name}`}
                  </button>
                </div>
              );
            })}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#94A3B8', marginBottom: '6px' }}>
              Optional Reason / Note for Your Vote:
            </label>
            <input
              type="text"
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="e.g. Most robust live hardware demonstration and clear practical utility"
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '8px',
                border: '1px solid #334155',
                background: '#111827',
                color: '#FFFFFF',
                fontSize: '13px',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
