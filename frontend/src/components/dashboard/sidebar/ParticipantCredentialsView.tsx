import React, { useState, useEffect } from 'react';
import type { TeamData, AuthUser } from '../types';

interface ParticipantCredentialsViewProps {
  apiBase: string;
  team: TeamData | null;
  user: AuthUser | null;
}

export default function ParticipantCredentialsView({ apiBase, team, user }: ParticipantCredentialsViewProps) {
  const [credentials, setCredentials] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadCredentials = () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
    if (!token) return;
    setLoading(true);
    setLoadError(null);
    fetch(`${apiBase}/api/squad/credentials`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Could not load certificates.');
        setCredentials(Array.isArray(data.credentials) ? data.credentials : []);
      })
      .catch((error) => setLoadError(error.message || 'Could not load certificates.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCredentials();
  }, [apiBase]);

  const handleDownloadSVG = (cred: any) => {
    const xmlEntities: Record<string, string> = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' };
    const escapeXml = (value: unknown) => String(value ?? '').replace(/[<>&"']/g, (character) => xmlEntities[character]);
    const svgData = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="#0B0F19" rx="16"/>
      <rect x="20" y="20" width="760" height="460" fill="#FAFAFC" rx="12" stroke="#FF5500" stroke-width="3"/>
      <text x="400" y="80" font-family="'Space Grotesk', sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#0B0F19">VAYUTHON 2026</text>
      <text x="400" y="110" font-family="'JetBrains Mono', monospace" font-size="12" text-anchor="middle" fill="#FF5500">// OFFICIAL VERIFIABLE CREDENTIAL</text>
      <text x="400" y="175" font-family="'Inter', sans-serif" font-size="14" text-anchor="middle" fill="#64748B">THIS IS PRESENTED TO</text>
      <text x="400" y="225" font-family="'Space Grotesk', sans-serif" font-size="32" font-weight="bold" text-anchor="middle" fill="#0B0F19">${escapeXml(cred.recipient_name || user?.fullName)}</text>
      <text x="400" y="265" font-family="'Inter', sans-serif" font-size="15" text-anchor="middle" fill="#475569">Squad: ${escapeXml(cred.squad_name || team?.teamName || 'Builder')} • ${escapeXml(cred.track || team?.solutionMedium?.toUpperCase() || 'Open Innovation')}</text>
      <text x="400" y="315" font-family="'Space Grotesk', sans-serif" font-size="18" font-weight="bold" text-anchor="middle" fill="#D97706">${escapeXml(cred.award_title || 'Certificate of Achievement')}</text>
      <line x1="80" y1="370" x2="720" y2="370" stroke="#CBD5E1" stroke-width="1"/>
      <text x="100" y="415" font-family="'JetBrains Mono', monospace" font-size="11" fill="#64748B">ID: ${escapeXml(cred.id)}</text>
      <text x="700" y="415" font-family="'JetBrains Mono', monospace" font-size="11" text-anchor="end" fill="#15803D">✓ VERIFIED BY VAYUTHON LEDGER</text>
    </svg>`;
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VAYUTHON-Certificate-${String(cred.id).replace(/[^a-zA-Z0-9._-]/g, '_')}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header Banner */}
      <div style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <span style={{ fontSize: '24px' }}>🏆</span>
            <h2 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19' }}>
              Your Certificates & Badges
            </h2>
          </div>
          <p style={{ margin: 0, color: '#64748B', fontSize: '13.5px', maxWidth: '620px', lineHeight: 1.5 }}>
            Every participant and winner receives an official digital certificate that can be downloaded and verified online.
          </p>
        </div>

        <a
          href="/verify"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            padding: '10px 18px',
            background: '#F8FAFC',
            border: '1px solid #CBD5E1',
            borderRadius: '8px',
            color: '#0B0F19',
            fontSize: '13px',
            fontWeight: 700,
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          Verify a Certificate ↗
        </a>
      </div>

      {loading && (
        <div style={{ textAlign: 'center', padding: '40px', color: '#64748B' }}>
          Loading your certificates…
        </div>
      )}

      {!loading && loadError && (
        <div role="alert" style={{ textAlign: 'center', padding: '24px', color: '#B91C1C', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '12px' }}>
          {loadError}
        </div>
      )}

      {!loading && !loadError && credentials.length === 0 && (
        <div style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '16px',
          padding: '48px 24px',
          textAlign: 'center',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}>
          <div style={{ fontSize: '36px', marginBottom: '12px' }}>📜</div>
          <h3 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: '18px', fontWeight: 800, color: '#0B0F19' }}>
            Certificates Will Be Available Soon
          </h3>
          <p style={{ color: '#64748B', fontSize: '13.5px', maxWidth: '500px', margin: '8px auto 0', lineHeight: 1.55 }}>
            Official certificates will be issued by the organizers after project submissions and final winner presentations.
          </p>
        </div>
      )}

      {credentials.map((cred) => (
        <div
          key={cred.id}
          style={{
            background: '#FFFFFF',
            border: '2px solid #0B0F19',
            borderRadius: '16px',
            padding: '24px',
            boxShadow: '4px 4px 0 #0B0F19',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <span style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '12px',
                fontWeight: 800,
                color: '#4F46E5',
                background: '#EEF2FF',
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid #C7D2FE',
              }}>
                {cred.id}
              </span>
              <h3 style={{ margin: '10px 0 4px', fontFamily: "'Space Grotesk', sans-serif", fontSize: '20px', fontWeight: 800, color: '#0B0F19' }}>
                {cred.recipient_name}
              </h3>
              <div style={{ fontSize: '13px', color: '#64748B', fontWeight: 600 }}>
                Squad: <strong>{cred.squad_name || team?.teamName || 'Contender'}</strong> • Award: <span style={{ color: '#D97706', fontWeight: 700 }}>{cred.award_title || 'Official Participant'}</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleDownloadSVG(cred)}
                className="btn-builder"
                style={{
                  padding: '9px 16px',
                  background: '#0B0F19',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ⬇ Download Certificate (SVG)
              </button>
              <a
                href={`/verify?id=${cred.id}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '9px 16px',
                  background: '#ECFDF5',
                  border: '1.5px solid #10B981',
                  color: '#065F46',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                ✓ Verify Certificate ↗
              </a>
            </div>
          </div>

          <div style={{
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            padding: '12px 16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '11.5px',
            color: '#475569',
          }}>
            <div>
              <span style={{ fontWeight: 700, color: '#1E293B' }}>Verification Code: </span>
              <span>{cred.verification_hash}</span>
            </div>
            <div style={{ color: '#166534', fontWeight: 700 }}>
              OFFICIALLY VERIFIED • {new Date(cred.issued_at || Date.now()).toLocaleDateString()}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
