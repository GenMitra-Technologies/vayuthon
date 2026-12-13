import ListPagination, { useListPagination } from '../../ListPagination';
import DashboardLoader from '../DashboardLoader';
import { resolveApiBase } from '../../../utils/api-base';
import { useState, useEffect, useRef } from 'react';
import type { MentorTeam } from '../types';

type MentorView = 'roster' | 'tickets';

interface MentorDeskProps {
  teams: MentorTeam[];
  loading?: boolean;
  userId?: string;
  canUsePrivateNotes: boolean;
  activeView: MentorView;
  onViewChange?: (view: MentorView) => void;
}

function formatRequestAge(createdAt: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} hr ago` : `${Math.floor(hours / 24)} days ago`;
}

export default function MentorDesk({ teams, userId, canUsePrivateNotes, activeView, onViewChange }: MentorDeskProps) {
  const [localView, setLocalView] = useState<MentorView>(activeView);
  const activeTab = onViewChange ? activeView : localView;
  const setActiveTab = onViewChange || setLocalView;
  const [filterMedium, setFilterMedium] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savedNotes, setSavedNotes] = useState<Record<string, string>>({});
  const [notesReady, setNotesReady] = useState(false);
  const [notesError, setNotesError] = useState('');
  const [noteFeedback, setNoteFeedback] = useState<Record<string, { text: string; error?: boolean }>>({});
  const [savingTeamId, setSavingTeamId] = useState<string | null>(null);
  const noteWrite = useRef<string | null>(null);
  const noteRead = useRef<AbortController | null>(null);
  const noteScope = useRef(0);
  const notesLoaded = useRef(false);

  // Tickets state
  const ticketRefresh = useRef(0);
  const [tickets, setTickets] = useState<any[]>([]);
  const [showResolved, setShowResolved] = useState(false);
  const [ticketsLoaded, setTicketsLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [ticketError, setTicketError] = useState('');
  const [ticketNotice, setTicketNotice] = useState('');
  const updating = useRef(false);
  const [updatingTicket, setUpdatingTicket] = useState<string | null>(null);
  const [ticketFilter, setTicketFilter] = useState<string>('all');
  const [resolvingTicketId, setResolvingTicketId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<string>('');

  const apiBase = resolveApiBase();
  const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;

  const loadTickets = async () => {
    const refresh = ++ticketRefresh.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${apiBase}/api/mentor/tickets`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || !data.success || !Array.isArray(data.tickets)) throw new Error();
      if (refresh !== ticketRefresh.current) return;
      setTickets(data.tickets);
      setTicketsLoaded(true);
      setLoadError('');
    } catch {
      if (refresh !== ticketRefresh.current) return;
      setLoadError('Could not refresh help requests. The queue will retry automatically.');
    } finally {
      window.clearTimeout(timeout);
    }
  };

  useEffect(() => {
    if (activeTab !== 'tickets') return;
    void loadTickets();
    const interval = setInterval(loadTickets, 10000);
    return () => {
      clearInterval(interval);
      ticketRefresh.current++;
    };
  }, [apiBase, token, activeTab]);

  const updateTicket = async (ticketId: string, action: 'claim' | 'resolve' | 'release') => {
    if (updating.current) return;
    updating.current = true;
    setTicketError('');
    setTicketNotice('');
    setUpdatingTicket(ticketId);
    try {
      const response = await fetch(`${apiBase}/api/mentor/tickets/${ticketId}/${action}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: action === 'resolve' ? JSON.stringify({ resolutionNotes }) : undefined,
      });
      const data = await response.json();
      if (!response.ok || !data?.success || data.ticket?.id !== ticketId) throw new Error(data?.error || 'Could not verify the request update.');
      ticketRefresh.current++;
      setTickets((current) => current.map((ticket) => ticket.id === ticketId
        ? { ...ticket, ...data.ticket, claimed_by_name: action === 'release' ? null : ticket.claimed_by_name }
        : ticket));
      setTicketNotice(action === 'resolve' ? 'Request resolved.' : action === 'claim' ? 'Request claimed.' : 'Request returned to the queue.');
      if (action === 'resolve') {
        setResolvingTicketId(null);
        setResolutionNotes('');
      }
    } catch (error) {
      setTicketError(error instanceof Error ? error.message : 'Could not update the request.');
    } finally {
      await loadTickets();
      updating.current = false;
      setUpdatingTicket(null);
    }
  };

  const openTicketsCount = tickets.filter((ticket) => ticket.status === 'open').length;
  const visibleTickets = tickets.filter((ticket) =>
    (ticketFilter === 'all' || ticket.domain === ticketFilter) &&
    (showResolved || ticket.status !== 'resolved')
  );

  const filteredTeams = teams.filter((t) => {
    const matchesMedium = filterMedium === 'all' || t.medium.toLowerCase() === filterMedium.toLowerCase();
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      t.teamName.toLowerCase().includes(q) ||
      t.problemStatement.toLowerCase().includes(q) ||
      (t.submission?.tech_stack || []).some((tech) => tech.toLowerCase().includes(q));
    return matchesMedium && matchesSearch;
  });

  const rosterPage = useListPagination(filteredTeams, JSON.stringify([filterMedium, searchQuery]), 12);
  const ticketsPage = useListPagination(visibleTickets, JSON.stringify([ticketFilter, showResolved]), 12);

  const loadNotes = async () => {
    if (!canUsePrivateNotes) return;
    noteRead.current?.abort();
    const controller = new AbortController();
    noteRead.current = controller;
    notesLoaded.current = false;
    setNotesReady(false);
    setNotesError('');
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      if (!token) throw new Error();
      const response = await fetch(`${apiBase}/api/mentor/notes`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.notes) ||
        !data.notes.every((entry: any) => typeof entry?.teamId === 'string' && typeof entry.note === 'string')) throw new Error();
      if (noteRead.current !== controller) return;
      setSavedNotes(Object.fromEntries(data.notes.map((entry: { teamId: string; note: string }) => [entry.teamId, entry.note])));
      notesLoaded.current = true;
      setNotesReady(true);
    } catch {
      if (noteRead.current === controller) setNotesError('Private notes couldn’t be loaded. Try again before editing.');
    } finally {
      window.clearTimeout(timeout);
      if (noteRead.current === controller) noteRead.current = null;
    }
  };

  useEffect(() => {
    setNotes({});
    setSavedNotes({});
    setNoteFeedback({});
    notesLoaded.current = false;
    setNotesReady(false);
    setNotesError('');
    return () => {
      noteScope.current++;
      noteRead.current?.abort();
      noteRead.current = null;
    };
  }, [apiBase, token, canUsePrivateNotes]);

  useEffect(() => {
    if (canUsePrivateNotes && activeTab === 'roster' && !notesLoaded.current) void loadNotes();
    return () => { noteRead.current?.abort(); noteRead.current = null; };
  }, [apiBase, token, activeTab, canUsePrivateNotes]);

  const handleSaveNote = async (teamId: string) => {
    const note = notes[teamId]?.trim();
    if (!canUsePrivateNotes || !token || !notesReady || noteWrite.current || note === undefined || note === (savedNotes[teamId] || '')) return;
    const from = noteScope.current;
    noteWrite.current = teamId;
    setSavingTeamId(teamId);
    setNoteFeedback(current => ({ ...current, [teamId]: { text: '' } }));
    try {
      const response = await fetch(`${apiBase}/api/mentor/notes/${teamId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true || data.teamId !== teamId || typeof data.note !== 'string') {
        throw new Error(data?.error || 'The save could not be confirmed.');
      }
      if (noteScope.current !== from) return;
      setSavedNotes(current => ({ ...current, [teamId]: data.note }));
      setNotes(current => {
        const next = { ...current };
        delete next[teamId];
        return next;
      });
      setNoteFeedback(current => ({ ...current, [teamId]: { text: data.note ? 'Private note saved.' : 'Private note cleared.' } }));
    } catch (err) {
      if (noteScope.current === from) {
        setNoteFeedback(current => ({ ...current, [teamId]: { text: err instanceof Error ? err.message : 'Unable to save the note.', error: true } }));
      }
    } finally {
      noteWrite.current = null;
      setSavingTeamId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Top Banner Card */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 28px',
        boxShadow: '4px 4px 0 #0B0F19',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
      }}>
        <div>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#D97706', fontWeight: 700 }}>
            MENTORSHIP
          </span>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 0' }}>
            {activeTab === 'tickets' ? 'Help requests' : 'Assigned teams'}
          </h2>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="dashboard-tab-row mentor-workspace-tabs" role="tablist" aria-label="Mentor workspace">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'roster'}
          onClick={() => setActiveTab('roster')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: activeTab === 'roster' ? '2px solid #0B0F19' : '1px solid #CBD5E1',
            background: activeTab === 'roster' ? '#0B0F19' : '#FFFFFF',
            color: activeTab === 'roster' ? '#FFFFFF' : '#334155',
            fontSize: '13px',
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: activeTab === 'roster' ? '3px 3px 0 #FF5500' : 'none',
          }}
        >
          Assigned teams
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tickets'}
          onClick={() => setActiveTab('tickets')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: activeTab === 'tickets' ? '2px solid #0B0F19' : '1px solid #CBD5E1',
            background: activeTab === 'tickets' ? '#FF5500' : '#FFFFFF',
            color: activeTab === 'tickets' ? '#FFFFFF' : '#334155',
            fontSize: '13px',
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: activeTab === 'tickets' ? '3px 3px 0 #0B0F19' : 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span>🚨 Live Help-Ticket Dispatch</span>
          {openTicketsCount > 0 && (
            <span style={{
              background: activeTab === 'tickets' ? '#FFFFFF' : '#FF5500',
              color: activeTab === 'tickets' ? '#FF5500' : '#FFFFFF',
              borderRadius: '20px',
              padding: '2px 8px',
              fontSize: '11px',
              fontWeight: 900,
            }}>
              {openTicketsCount} Open
            </span>
          )}
        </button>
      </div>

      {activeTab === 'tickets' ? (
        /* LIVE HELP-TICKETS DISPATCH BOARD */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Domain Filter Bar */}
          <div style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: '14px',
            padding: '14px 18px',
            boxShadow: '3px 3px 0 #0B0F19',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
          }}>
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#475569', fontFamily: "'JetBrains Mono', monospace", marginRight: '6px' }}>DOMAIN:</span>
            {['all', 'hardware', 'robotics', 'software', 'ai', 'cloud', 'design'].map((dom) => (
              <button
                key={dom}
                type="button"
                onClick={() => setTicketFilter(dom)}
                style={{
                  padding: '5px 12px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: ticketFilter === dom ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                  background: ticketFilter === dom ? '#0B0F19' : '#FFFFFF',
                  color: ticketFilter === dom ? '#FFFFFF' : '#475569',
                  textTransform: 'uppercase',
                }}
              >
                {dom}
              </button>
            ))}
          </div>

          {/* Tickets Cards */}
          {ticketNotice && <p role="status">{ticketNotice}</p>}
          {loadError && <>
            <p role="alert">{loadError}</p>
            <button type="button" className="btn-builder-white" disabled={updatingTicket !== null} onClick={() => void loadTickets()}>Retry help requests</button>
          </>}
          {ticketError && <p role="alert">{ticketError}</p>}
          <label>
            <input type="checkbox" checked={showResolved} onChange={(event) => setShowResolved(event.target.checked)} />
            {' '}Show resolved requests
          </label>
          {ticketsLoaded && <ListPagination label="Mentor help requests" pagination={ticketsPage} disabled={updatingTicket !== null} />}
          {!ticketsLoaded ? (
            !loadError && <DashboardLoader>Loading help requests…</DashboardLoader>
          ) : visibleTickets.length === 0 ? (
            <div style={{ background: '#FFFFFF', border: '1px dashed #CBD5E1', borderRadius: '14px', padding: '36px', textAlign: 'center', color: '#64748B' }}>
              <p style={{ margin: '4px 0 0', fontSize: '13px' }}>No help requests match these filters.</p>
            </div>
          ) : (
            ticketsPage.items.map((ticket) => (
                <div
                  key={ticket.id}
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '14px',
                    padding: '20px',
                    boxShadow: '3px 3px 0 #0B0F19',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 800,
                          fontFamily: "'JetBrains Mono', monospace",
                          background: ticket.urgency === 'critical' || ticket.urgency === 'high' ? '#FEE2E2' : '#FEF3C7',
                          color: ticket.urgency === 'critical' || ticket.urgency === 'high' ? '#B91C1C' : '#92400E',
                        }}>
                          URGENCY: {ticket.urgency.toUpperCase()}
                        </span>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '10px',
                          fontWeight: 800,
                          fontFamily: "'JetBrains Mono', monospace",
                          background: '#E0E7FF',
                          color: '#3730A3',
                        }}>
                          {ticket.domain.toUpperCase()}
                        </span>
                        <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
                          📍 {ticket.table_number || 'Desk TBA'}
                        </span>
                      </div>
                      <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 800, color: '#0B0F19' }}>
                        {ticket.title}
                      </h3>
                      <div style={{ fontSize: '12px', color: '#4F46E5', fontWeight: 700, marginBottom: '8px' }}>
                        {ticket.squad_name} ({ticket.squad_track})
                        {ticket.created_at && (
                          <> · Requested <time dateTime={ticket.created_at} title={new Date(ticket.created_at).toLocaleString()}>
                            {formatRequestAge(ticket.created_at)}
                          </time></>
                        )}
                        {ticket.claimed_by && (
                          <> · Claimed by {ticket.claimed_by === userId ? 'you' : ticket.claimed_by_name || 'another mentor'}</>
                        )}
                      </div>
                      <p style={{ margin: 0, fontSize: '13px', color: '#334155', lineHeight: 1.5, maxWidth: '650px' }}>
                        {ticket.description}
                      </p>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                      <span style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 800,
                        fontFamily: "'JetBrains Mono', monospace",
                        background: ticket.status === 'resolved' ? '#DCFCE7' : ticket.status === 'claimed' ? '#EFF6FF' : '#FEF3C7',
                        color: ticket.status === 'resolved' ? '#166534' : ticket.status === 'claimed' ? '#1E40AF' : '#B45309',
                        border: '1px solid #CBD5E1',
                      }}>
                        {ticket.status.toUpperCase()}
                      </span>

                      {ticket.status === 'open' && (
                        <button
                          type="button"
                          disabled={updatingTicket !== null}
                          onClick={() => void updateTicket(ticket.id, 'claim')}
                          style={{
                            padding: '8px 16px',
                            background: '#0B0F19',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            boxShadow: '2px 2px 0 #FF5500',
                          }}
                        >
                          🙋 Claim Ticket
                        </button>
                      )}

                      {ticket.status === 'claimed' && ticket.claimed_by === userId && resolvingTicketId !== ticket.id && (
                        <button
                          type="button"
                          disabled={updatingTicket !== null}
                          onClick={() => {
                            setResolutionNotes('');
                            setResolvingTicketId(ticket.id);
                          }}
                          style={{
                            padding: '8px 16px',
                            background: '#15803D',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          ✓ Mark Resolved
                        </button>
                      )}
                      {ticket.status === 'claimed' && ticket.claimed_by === userId && resolvingTicketId !== ticket.id && (
                        <button
                          type="button"
                          className="btn-builder-white"
                          disabled={updatingTicket !== null}
                          onClick={() => void updateTicket(ticket.id, 'release')}
                        >
                          Return to queue
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Resolution Input Drawer */}
                  {resolvingTicketId === ticket.id && ticket.status === 'claimed' && ticket.claimed_by === userId && (
                    <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #E2E8F0' }}>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '4px' }}>
                        Resolution Guidance & Technical Notes
                      </label>
                      <textarea
                        value={resolutionNotes}
                        disabled={updatingTicket !== null}
                        maxLength={1000}
                        onChange={(e) => setResolutionNotes(e.target.value)}
                        placeholder="Detail the technical fix or guidance delivered to the squad..."
                        rows={2}
                        style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #CBD5E1', fontSize: '12px', marginBottom: '8px' }}
                      />
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          disabled={updatingTicket !== null}
                          onClick={() => void updateTicket(ticket.id, 'resolve')}
                          style={{ padding: '6px 14px', background: '#166534', color: '#FFF', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Save & Complete Ticket
                        </button>
                        <button
                          type="button"
                          disabled={updatingTicket !== null}
                          onClick={() => setResolvingTicketId(null)}
                          style={{ padding: '6px 14px', background: '#E2E8F0', color: '#475569', border: 'none', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {ticket.resolution_notes && (
                    <div style={{ marginTop: '12px', padding: '10px 14px', background: '#F0FDF4', borderRadius: '6px', border: '1px solid #BBF7D0', fontSize: '12px', color: '#14532D' }}>
                      <strong>Resolution Note:</strong> {ticket.resolution_notes}
                    </div>
                  )}
                </div>
              ))
          )}
        </div>
      ) : (
        <>
      {canUsePrivateNotes && (notesError ? (
        <div role="alert">
          <p>{notesError}</p>
          <button type="button" className="btn-builder-white" onClick={() => void loadNotes()}>Retry notes</button>
        </div>
      ) : !notesReady && <p role="status">Loading private notes…</p>)}
      {/* Filter and Search Bar */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '14px',
        padding: '16px 20px',
        boxShadow: '3px 3px 0 #0B0F19',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '14px',
      }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {['all', 'software', 'hardware', 'hybrid'].map((med) => (
            <button
              key={med}
              type="button"
              onClick={() => setFilterMedium(med)}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: filterMedium === med ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
                background: filterMedium === med ? '#0B0F19' : '#FFFFFF',
                color: filterMedium === med ? '#FFFFFF' : '#475569',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: "'JetBrains Mono', monospace",
                textTransform: 'uppercase',
              }}
            >
              {med}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search by squad name, challenge, or tech stack..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            padding: '8px 14px',
            borderRadius: '8px',
            border: '1px solid #CBD5E1',
            fontSize: '13px',
            minWidth: '280px',
            flex: '1',
            maxWidth: '420px',
            fontFamily: 'inherit',
          }}
        />
      </div>

      <ListPagination label="Assigned mentor squads" pagination={rosterPage} disabled={savingTeamId !== null} />
      {/* Squad Cards Grid */}
      {filteredTeams.length === 0 ? (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '16px',
          padding: '48px 24px',
          textAlign: 'center',
          boxShadow: '4px 4px 0 #0B0F19',
        }}>
          <div style={{ fontSize: '28px', marginBottom: '8px' }}>🔍</div>
          <h4 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800 }}>No Squads Matched</h4>
          <p style={{ color: '#64748B', fontSize: '13.5px', marginTop: '4px' }}>
            No registered teams found matching your search or medium filters.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {rosterPage.items.map((team) => (
            <div
              key={team.id}
              style={{
                background: '#FFFFFF',
                border: '1.5px solid #0B0F19',
                borderRadius: '16px',
                padding: '24px 28px',
                boxShadow: '4px 4px 0 #0B0F19',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
              }}
            >
              {/* Header row */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h3 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, margin: 0, color: '#0B0F19' }}>
                      {team.teamName}
                    </h3>
                    <span style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      textTransform: 'uppercase',
                      background: team.medium === 'hardware' ? '#FFF1EB' : team.medium === 'software' ? '#EEF2FF' : '#F5F3FF',
                      color: team.medium === 'hardware' ? '#FF5500' : team.medium === 'software' ? '#4F46E5' : '#7C3AED',
                      border: `1px solid ${team.medium === 'hardware' ? '#FFD9CC' : team.medium === 'software' ? '#C7D2FE' : '#DDD6FE'}`,
                    }}>
                      {team.medium}
                    </span>
                    <span style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      background: '#ECFDF5',
                      color: '#059669',
                      border: '1px solid #A7F3D0',
                      textTransform: 'uppercase',
                    }}>
                      {team.status}
                    </span>
                  </div>
                  <div style={{ color: '#475569', fontSize: '14px', fontWeight: 600, marginTop: '6px' }}>
                    {team.problemStatement}
                  </div>
                </div>

                <div style={{ textAlign: 'right', fontSize: '12px', color: '#64748B' }}>
                  <div>Captain: <strong>{team.captainName}</strong></div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px' }}>{team.captainEmail}</div>
                </div>
              </div>

              {/* Hardware Details (if any) */}
              {team.hardwareDetails && (
                <div style={{
                  background: '#F8FAFC',
                  border: '1px dashed #CBD5E1',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '12.5px',
                  color: '#334155',
                }}>
                  <strong style={{ color: '#0B0F19' }}>Hardware Spec / Sensor Stack:</strong> {team.hardwareDetails}
                </div>
              )}

              {/* Roster & Colleges */}
              {team.participants && team.participants.length > 0 && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#64748B', fontWeight: 700 }}>
                    ROSTER:
                  </span>
                  {team.participants.map((p, idx) => (
                    <span
                      key={idx}
                      style={{
                        background: p.isCaptain ? '#FFF1EB' : '#F1F5F9',
                        border: `1px solid ${p.isCaptain ? '#FF5500' : '#CBD5E1'}`,
                        borderRadius: '6px',
                        padding: '3px 8px',
                        fontSize: '11.5px',
                        color: p.isCaptain ? '#FF5500' : '#475569',
                        fontWeight: p.isCaptain ? 700 : 500,
                      }}
                    >
                      {p.name} ({p.college.split(',')[0]}) {p.isCaptain ? '★' : ''}
                    </span>
                  ))}
                </div>
              )}

              {/* Deliverables Block */}
              {team.submission ? (
                <div style={{
                  background: '#F0FDF4',
                  border: '1px solid #BBF7D0',
                  borderRadius: '12px',
                  padding: '14px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '14px', fontWeight: 800, color: '#166534' }}>
                      PROJECT: {team.submission.title}
                    </div>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {team.submission.github_url && (
                        <a
                          href={team.submission.github_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            color: '#0B0F19',
                            background: '#FFFFFF',
                            border: '1px solid #CBD5E1',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <span>GitHub Code</span> ↗
                        </a>
                      )}
                      {team.submission.demo_video_url && (
                        <a
                          href={team.submission.demo_video_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            color: '#DC2626',
                            background: '#FFFFFF',
                            border: '1px solid #CBD5E1',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <span>Demo Video</span> ↗
                        </a>
                      )}
                      {team.submission.live_demo_url && (
                        <a
                          href={team.submission.live_demo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            color: '#2563EB',
                            background: '#FFFFFF',
                            border: '1px solid #CBD5E1',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <span>Live Demo</span> ↗
                        </a>
                      )}
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '13px', color: '#14532D', lineHeight: 1.5 }}>
                    {team.submission.summary}
                  </p>
                  {team.submission.source_archive_url && <a href={team.submission.source_archive_url} target="_blank" rel="noopener noreferrer">Source archive</a>}
                  {team.submission.evidence_url && <a href={team.submission.evidence_url} target="_blank" rel="noopener noreferrer">Project evidence</a>}
                  {team.submission.results_summary && <p><strong>Results summary</strong> {team.submission.results_summary}</p>}
                  {team.submission.tech_stack && team.submission.tech_stack.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                      {team.submission.tech_stack.map((t, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontFamily: "'JetBrains Mono', monospace",
                            fontSize: '11px',
                            background: '#DCFCE7',
                            color: '#15803D',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontWeight: 600,
                          }}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{
                  background: '#F8FAFC',
                  border: '1px dashed #CBD5E1',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  fontSize: '12.5px',
                  color: '#64748B',
                }}>
                  ⏳ Squad is actively hacking. Deliverables have not yet been submitted to the portal.
                </div>
              )}

              {/* Mentor Advisory Notes */}
              {canUsePrivateNotes && <div style={{
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '12px',
                padding: '14px 18px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11.5px', fontWeight: 700, color: '#B45309' }}>
                    PRIVATE MENTOR ADVISORY NOTE
                  </span>
                </div>
                <p className="dash-subtitle">Only you can read this note. It is not sent to the squad.</p>
                {noteFeedback[team.id]?.text && (
                  <p role={noteFeedback[team.id].error ? 'alert' : 'status'}>{noteFeedback[team.id].text}</p>
                )}
                <textarea
                  aria-label={`Private note for ${team.teamName}`}
                  placeholder="Keep a private note about your guidance for this squad."
                  value={notes[team.id] ?? (notesReady ? savedNotes[team.id] || '' : '')}
                  onChange={e => {
                    const text = e.target.value;
                    setNotes(current => ({ ...current, [team.id]: text }));
                    setNoteFeedback(current => ({ ...current, [team.id]: { text: '' } }));
                  }}
                  disabled={!notesReady || savingTeamId === team.id}
                  maxLength={2000}
                  rows={2}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #FCD34D',
                    fontSize: '12.5px',
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                    background: '#FFFFFF',
                    resize: 'vertical',
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => void handleSaveNote(team.id)}
                    disabled={!notesReady || savingTeamId !== null || notes[team.id] === undefined || notes[team.id].trim() === (savedNotes[team.id] || '')}
                    style={{
                      background: '#D97706',
                      color: '#FFFFFF',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '6px 14px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {savingTeamId === team.id ? 'Saving note…' : notes[team.id] !== undefined && !notes[team.id].trim() && savedNotes[team.id] ? 'Clear saved note' : 'Save advisory note'}
                  </button>
                </div>
              </div>}
            </div>
          ))}
        </div>
      )}
      </>
      )}
    </div>
  );
}
