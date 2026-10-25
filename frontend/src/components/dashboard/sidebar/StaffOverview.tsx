import React from 'react';

interface StaffOverviewProps {
  eyebrow: string;
  title: string;
  description: string;
  countLabel?: string;
  count?: number;
  actionLabel?: string;
  onOpenQueue?: () => void;
  availability?: 'open' | 'closed' | 'ready';
}

export default function StaffOverview({
  eyebrow,
  title,
  description,
  countLabel,
  count,
  actionLabel,
  onOpenQueue,
  availability = 'ready',
}: StaffOverviewProps) {
  const isClosed = availability === 'closed';
  const statusText = isClosed ? 'NOT OPEN YET' : availability === 'open' ? 'ACTIVE NOW' : 'READY';
  const statusColor = isClosed ? '#B45309' : availability === 'open' ? '#15803D' : '#475569';
  const statusBackground = isClosed ? '#FEF3C7' : availability === 'open' ? '#DCFCE7' : '#F1F5F9';
  const statusBorder = isClosed ? '#FDE68A' : availability === 'open' ? '#86EFAC' : '#CBD5E1';

  return (
    <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '28px', boxShadow: '4px 4px 0 #0B0F19' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '20px' }}>
        <div style={{ maxWidth: '640px' }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: 800, color: '#4F46E5' }}>{eyebrow}</div>
          <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', lineHeight: 1.2, margin: '6px 0 8px', color: '#0B0F19' }}>{title}</h1>
          <p style={{ margin: 0, color: '#64748B', fontSize: '13px', lineHeight: 1.55 }}>{description}</p>
        </div>
        {typeof count === 'number' && <div style={{ minWidth: '130px', padding: '12px 16px', border: '1px solid #CBD5E1', borderRadius: '10px', textAlign: 'center', background: '#F8FAFC' }}>
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '26px', fontWeight: 800 }}>{count}</div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', color: '#64748B', fontWeight: 700 }}>{countLabel}</div>
        </div>}
      </div>

      <div style={{ marginTop: '22px', paddingTop: '18px', borderTop: '1px solid #E2E8F0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: 800, color: statusColor, background: statusBackground, border: `1px solid ${statusBorder}`, borderRadius: '6px', padding: '5px 9px' }}>{statusText}</span>
        {actionLabel && onOpenQueue && <button type="button" onClick={onOpenQueue} className="btn-builder" style={{ padding: '9px 14px', fontSize: '12px', cursor: 'pointer' }}>
          {actionLabel}
        </button>}
      </div>
    </section>
  );
}
