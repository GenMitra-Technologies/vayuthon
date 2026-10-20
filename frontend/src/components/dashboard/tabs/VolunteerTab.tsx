import React, { useState } from 'react';
import type { VolunteerParticipant } from '../types';

interface VolunteerTabProps {
  participants: VolunteerParticipant[];
  onToggleCheckIn: (participantId: string, checkedIn: boolean) => Promise<void>;
  loading?: boolean;
}

export default function VolunteerTab({
  participants,
  onToggleCheckIn,
  loading,
}: VolunteerTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'pending'>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const totalCount = participants.length;
  const checkedInCount = participants.filter((p) => Boolean(p.checkedInAt)).length;
  const pendingCount = totalCount - checkedInCount;

  const filtered = participants.filter((p) => {
    const isChecked = Boolean(p.checkedInAt);
    if (statusFilter === 'checked_in' && !isChecked) return false;
    if (statusFilter === 'pending' && isChecked) return false;

    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.phone.includes(q) ||
      p.college.toLowerCase().includes(q) ||
      p.teamName.toLowerCase().includes(q)
    );
  });

  const handleCheckInClick = async (p: VolunteerParticipant) => {
    setUpdatingId(p.id);
    try {
      await onToggleCheckIn(p.id, !p.checkedInAt);
    } finally {
      setUpdatingId(null);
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
          <span style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#9333EA', fontWeight: 700 }}>
            // VOLUNTEER DESK & LOGISTICS OPS
          </span>
          <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '17px', fontWeight: 800, margin: '2px 0 0' }}>
            On-Site Check-In & Builder Welcome
          </h2>
          <p style={{ color: '#64748B', fontSize: '12px', margin: '3px 0 0' }}>
            Validate builder arrivals, distribute lanyard credentials and hardware toolkits, and monitor venue entry in real-time.
          </p>
        </div>
      </div>

      {/* KPI Metrics Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
        gap: '10px',
      }}>
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #CBD5E1',
          borderRadius: '10px',
          padding: '12px 14px',
          boxShadow: '2px 2px 0 #0B0F19',
        }}>
          <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>
            TOTAL REGISTERED
          </div>
          <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, color: '#0B0F19', marginTop: '2px' }}>
            {totalCount}
          </div>
        </div>

        <div style={{
          background: '#ECFDF5',
          border: '1px solid #A7F3D0',
          borderRadius: '10px',
          padding: '12px 14px',
          boxShadow: '2px 2px 0 #059669',
        }}>
          <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#065F46', fontWeight: 700 }}>
            CHECKED IN ON-SITE
          </div>
          <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, color: '#059669', marginTop: '2px' }}>
            {checkedInCount}
          </div>
        </div>

        <div style={{
          background: '#FFF7ED',
          border: '1px solid #FED7AA',
          borderRadius: '10px',
          padding: '12px 14px',
          boxShadow: '2px 2px 0 #EA580C',
        }}>
          <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#9A3412', fontWeight: 700 }}>
            PENDING ARRIVAL
          </div>
          <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, color: '#EA580C', marginTop: '2px' }}>
            {pendingCount}
          </div>
        </div>

        <div style={{
          background: '#FAF5FF',
          border: '1px solid #E9D5FF',
          borderRadius: '10px',
          padding: '12px 14px',
          boxShadow: '2px 2px 0 #9333EA',
        }}>
          <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', color: '#6B21A8', fontWeight: 700 }}>
            ATTENDANCE RATE
          </div>
          <div style={{ fontFamily: "'Syne', sans-serif", fontSize: '18px', fontWeight: 800, color: '#9333EA', marginTop: '2px' }}>
            {totalCount > 0 ? Math.round((checkedInCount / totalCount) * 100) : 0}%
          </div>
        </div>
      </div>

      {/* Search and Filter Row */}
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
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: statusFilter === 'all' ? '1.5px solid #0B0F19' : '1px solid #CBD5E1',
              background: statusFilter === 'all' ? '#0B0F19' : '#FFFFFF',
              color: statusFilter === 'all' ? '#FFFFFF' : '#475569',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: "'Fira Code', monospace",
            }}
          >
            ALL ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('checked_in')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: statusFilter === 'checked_in' ? '1.5px solid #059669' : '1px solid #CBD5E1',
              background: statusFilter === 'checked_in' ? '#059669' : '#FFFFFF',
              color: statusFilter === 'checked_in' ? '#FFFFFF' : '#059669',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: "'Fira Code', monospace",
            }}
          >
            CHECKED IN ({checkedInCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('pending')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: statusFilter === 'pending' ? '1.5px solid #EA580C' : '1px solid #CBD5E1',
              background: statusFilter === 'pending' ? '#EA580C' : '#FFFFFF',
              color: statusFilter === 'pending' ? '#FFFFFF' : '#EA580C',
              fontSize: '12px',
              fontWeight: 700,
              cursor: 'pointer',
              fontFamily: "'Fira Code', monospace",
            }}
          >
            PENDING ({pendingCount})
          </button>
        </div>

        <input
          type="text"
          placeholder="Search by name, email, phone, squad, or college..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            padding: '8px 14px',
            borderRadius: '8px',
            border: '1px solid #CBD5E1',
            fontSize: '13px',
            minWidth: '280px',
            flex: '1',
            maxWidth: '440px',
            fontFamily: 'inherit',
          }}
        />
      </div>

      {/* Roster Table */}
      <div style={{
        background: '#FFFFFF',
        border: '1.5px solid #0B0F19',
        borderRadius: '16px',
        boxShadow: '4px 4px 0 #0B0F19',
        overflow: 'hidden',
      }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontFamily: "'Fira Code', monospace", fontSize: '11px', color: '#475569' }}>
                <th style={{ padding: '14px 18px' }}>BUILDER</th>
                <th style={{ padding: '14px 18px' }}>SQUAD</th>
                <th style={{ padding: '14px 18px' }}>COLLEGE</th>
                <th style={{ padding: '14px 18px' }}>CONTACT</th>
                <th style={{ padding: '14px 18px' }}>STATUS</th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const isChecked = Boolean(p.checkedInAt);
                return (
                  <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ fontWeight: 700, color: '#0B0F19', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{p.name}</span>
                        {p.isCaptain && (
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '1px 5px',
                            borderRadius: '4px',
                            background: '#FFF1EB',
                            color: '#FF5500',
                            border: '1px solid #FFD9CC',
                          }}>
                            CAPTAIN
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>{p.degree} ({p.graduationYear})</div>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      <div style={{ fontWeight: 600, color: '#0B0F19' }}>{p.teamName}</div>
                      <span style={{
                        fontFamily: "'Fira Code', monospace",
                        fontSize: '10px',
                        textTransform: 'uppercase',
                        color: '#64748B',
                      }}>
                        {p.solutionMedium}
                      </span>
                    </td>
                    <td style={{ padding: '14px 18px', fontSize: '12px', color: '#475569', maxWidth: '200px' }}>
                      {p.college}
                    </td>
                    <td style={{ padding: '14px 18px', fontFamily: "'Fira Code', monospace", fontSize: '11.5px', color: '#334155' }}>
                      <div>{p.phone}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>{p.email}</div>
                    </td>
                    <td style={{ padding: '14px 18px' }}>
                      {isChecked ? (
                        <span style={{
                          fontFamily: "'Fira Code', monospace",
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '4px',
                          background: '#ECFDF5',
                          color: '#059669',
                          border: '1px solid #A7F3D0',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}>
                          <span>✓ CHECKED IN</span>
                        </span>
                      ) : (
                        <span style={{
                          fontFamily: "'Fira Code', monospace",
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '4px',
                          background: '#F1F5F9',
                          color: '#64748B',
                          border: '1px solid #CBD5E1',
                        }}>
                          PENDING
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => handleCheckInClick(p)}
                        disabled={updatingId === p.id}
                        style={{
                          padding: '7px 14px',
                          borderRadius: '6px',
                          border: isChecked ? '1px solid #CBD5E1' : '1.5px solid #059669',
                          background: isChecked ? '#FFFFFF' : '#059669',
                          color: isChecked ? '#64748B' : '#FFFFFF',
                          fontSize: '12px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {updatingId === p.id ? 'Updating...' : isChecked ? 'Undo Check-In' : '✓ Check In'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Logistics & Venue Desk Quick Reference */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px 28px',
        boxShadow: '4px 4px 0 #0B0F19',
      }}>
        <h4 style={{ fontFamily: "'Syne', sans-serif", fontSize: '16px', fontWeight: 800, marginBottom: '14px' }}>
          Venue Logistics & Operations Quick Reference
        </h4>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px',
          fontSize: '13px',
        }}>
          <div style={{ background: '#F8FAFC', padding: '14px', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <strong style={{ color: '#0B0F19' }}>📶 Venue High-Speed WiFi</strong>
            <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '12px', color: '#475569', marginTop: '4px' }}>
              SSID: VAYUTHON-BUILDERS-5G<br />
              Pass: Innovate24H!
            </div>
          </div>
          <div style={{ background: '#F8FAFC', padding: '14px', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <strong style={{ color: '#0B0F19' }}>🛠 Hardware Lab Desk</strong>
            <div style={{ color: '#475569', marginTop: '4px' }}>
              Ground Floor Electronics Lab 3<br />
              Soldering stations, oscilloscopes, ESP32 kits available 24H.
            </div>
          </div>
          <div style={{ background: '#F8FAFC', padding: '14px', borderRadius: '10px', border: '1px solid #E2E8F0' }}>
            <strong style={{ color: '#0B0F19' }}>🚨 Emergency & Helpdesk</strong>
            <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '12px', color: '#DC2626', marginTop: '4px' }}>
              Hotline: +91 7399994699<br />
              Medical: Room 102 (Campus Health Center)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
