import React, { useState } from 'react';
import type { MentorTeam } from '../types';

interface MentorDeskProps {
  teams: MentorTeam[];
  loading?: boolean;
}

export default function MentorDesk({ teams, loading }: MentorDeskProps) {
  const [filterMedium, setFilterMedium] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savedNotes, setSavedNotes] = useState<Record<string, string>>({});
  const [savingTeamId, setSavingTeamId] = useState<string | null>(null);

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

  const handleSaveNote = (teamId: string) => {
    setSavingTeamId(teamId);
    setTimeout(() => {
      setSavedNotes((prev) => ({
        ...prev,
        [teamId]: notes[teamId] || 'Reviewed: Technical architecture cleared for checkpoint demo.',
      }));
      setSavingTeamId(null);
    }, 400);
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
          <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#D97706', fontWeight: 700 }}>
            // MENTORSHIP & TECHNICAL ARCHITECTURE DESK
          </span>
          <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 0' }}>
            Active Squad Technical Advisory
          </h2>
          <p style={{ color: '#64748B', fontSize: '12px', margin: '3px 0 0' }}>
            Review architecture, inspect live code repositories, verify sensor interfaces, and deliver guidance to builder teams.
          </p>
        </div>
        <div style={{
          background: '#FEF3C7',
          border: '1px solid #FDE68A',
          borderRadius: '10px',
          padding: '8px 14px',
          textAlign: 'center',
        }}>
          <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, color: '#B45309' }}>
            {teams.length}
          </div>
          <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#92400E', fontWeight: 700 }}>
            ASSIGNED SQUADS
          </div>
        </div>
      </div>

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
                fontFamily: "'Fira Code', monospace",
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
          <h4 style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800 }}>No Squads Matched</h4>
          <p style={{ color: '#64748B', fontSize: '13.5px', marginTop: '4px' }}>
            No registered teams found matching your search or medium filters.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {filteredTeams.map((team) => (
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
                    <h3 style={{ fontFamily: "'Syne', sans-serif", fontSize: '20px', fontWeight: 800, margin: 0, color: '#0B0F19' }}>
                      {team.teamName}
                    </h3>
                    <span style={{
                      fontFamily: "'Fira Code', monospace",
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
                      fontFamily: "'Fira Code', monospace",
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
                  <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '11px' }}>{team.captainEmail}</div>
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
                  <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#64748B', fontWeight: 700 }}>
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
                    <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '14px', fontWeight: 800, color: '#166534' }}>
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
                  {team.submission.tech_stack && team.submission.tech_stack.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>
                      {team.submission.tech_stack.map((t, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontFamily: "'Fira Code', monospace",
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
              <div style={{
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '12px',
                padding: '14px 18px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '11.5px', fontWeight: 700, color: '#B45309' }}>
                    MENTOR GUIDANCE & ADVISORY NOTE
                  </span>
                  {savedNotes[team.id] && (
                    <span style={{ fontSize: '11px', color: '#059669', fontWeight: 700 }}>
                      ✓ Advisory Note Logged
                    </span>
                  )}
                </div>
                <textarea
                  placeholder="Leave architectural feedback, hardware debugging tips, or checkpoint requirements for this squad..."
                  value={notes[team.id] ?? (savedNotes[team.id] || '')}
                  onChange={(e) => setNotes({ ...notes, [team.id]: e.target.value })}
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
                    onClick={() => handleSaveNote(team.id)}
                    disabled={savingTeamId === team.id}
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
                    {savingTeamId === team.id ? 'Saving Note...' : 'Save Advisory Note'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
