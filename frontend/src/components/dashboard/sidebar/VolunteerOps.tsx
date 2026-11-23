import React, { useState } from 'react';
import type { VolunteerParticipant } from '../types';

interface VolunteerOpsProps { participants: VolunteerParticipant[]; }

const pageSize = 50;

export default function VolunteerOps({ participants }: VolunteerOpsProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'pending'>('all');
  const [page, setPage] = useState(1);
  const query = searchQuery.toLowerCase().trim();
  const totalCount = participants.length;
  const checkedInCount = participants.filter((participant) => Boolean(participant.checkedInAt)).length;
  const pendingCount = totalCount - checkedInCount;
  const filtered = participants.filter((participant) => {
    const checkedIn = Boolean(participant.checkedInAt);
    if (statusFilter === 'checked_in' && !checkedIn) return false;
    if (statusFilter === 'pending' && checkedIn) return false;
    return !query || [participant.name, participant.email, participant.phone, participant.college, participant.teamName]
      .some((value) => value?.toLowerCase().includes(query));
  });

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const visible = filtered.slice(firstIndex, firstIndex + pageSize);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '14px', padding: '16px 20px', boxShadow: '3px 3px 0 #0B0F19', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {([
            ['all', `ALL (${totalCount})`, '#0B0F19'],
            ['checked_in', `CHECKED IN (${checkedInCount})`, '#059669'],
            ['pending', `PENDING (${pendingCount})`, '#EA580C'],
          ] as const).map(([value, label, color]) => (
            <button key={value} type="button" aria-pressed={statusFilter === value} onClick={() => { setStatusFilter(value); setPage(1); }} style={{ padding: '6px 14px', borderRadius: '8px', border: `1px solid ${statusFilter === value ? color : '#CBD5E1'}`, background: statusFilter === value ? color : '#FFFFFF', color: statusFilter === value ? '#FFFFFF' : color, fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: "'JetBrains Mono', monospace" }}>{label}</button>
          ))}
        </div>
        <input type="search" aria-label="Search roster" placeholder="Search builder, squad, or college…" value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setPage(1); }} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '13px', minWidth: '260px', flex: '1', maxWidth: '440px', fontFamily: 'inherit' }} />
      </div>

      <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: '16px', boxShadow: '4px 4px 0 #0B0F19', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: '520px', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
            <thead><tr style={{ background: '#F8FAFC', borderBottom: '2px solid #0B0F19', fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', color: '#475569' }}><th style={{ padding: '14px 18px' }}>BUILDER</th><th style={{ padding: '14px 18px' }}>SQUAD</th><th style={{ padding: '14px 18px' }}>STATUS</th></tr></thead>
            <tbody>{visible.map((participant) => {
              const checkedIn = Boolean(participant.checkedInAt);
              return <tr key={participant.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                <td style={{ padding: '14px 18px' }}><div style={{ fontWeight: 700, color: '#0B0F19' }}>{participant.name}{participant.isCaptain && <span style={{ marginLeft: '6px', fontSize: '10px', fontWeight: 800, padding: '1px 5px', borderRadius: '4px', background: '#FFF1EB', color: '#FF5500', border: '1px solid #FFD9CC' }}>CAPTAIN</span>}</div><div style={{ fontSize: '11px', color: '#64748B' }}>{participant.degree} ({participant.graduationYear})</div></td>
                <td style={{ padding: '14px 18px' }}><div style={{ fontWeight: 600, color: '#0B0F19' }}>{participant.teamName}</div><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', textTransform: 'uppercase', color: '#64748B' }}>{participant.solutionMedium}</span></td>
                <td style={{ padding: '14px 18px' }}><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', background: checkedIn ? '#ECFDF5' : '#F1F5F9', color: checkedIn ? '#059669' : '#64748B', border: `1px solid ${checkedIn ? '#A7F3D0' : '#CBD5E1'}` }}>{checkedIn ? '✓ CHECKED IN' : 'PENDING'}</span></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {visible.length === 0 && <p style={{ padding: '0 18px' }}>No builders match this filter.</p>}
        {pageCount > 1 && (
          <nav aria-label="Roster pagination" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, flexWrap: 'wrap' }}>
            <button className="btn-builder-white" type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
            <span role="status">{firstIndex + 1}–{firstIndex + visible.length} of {filtered.length} builders</span>
            <button className="btn-builder-white" type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
          </nav>
        )}
      </div>
    </div>
  );
}
