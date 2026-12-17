import DashboardLoader from '../DashboardLoader';
import { useState, useEffect } from 'react';
import type { TeamData, AuthUser } from '../types';
import { createCertificateSvg, loadCertificateTemplate, loadIssuedProgramDesign } from '../../../utils/certificate-svg';
import type { CertificateTemplate, CertificateTemplateSet } from '../../../utils/certificate-svg';

interface ParticipantCredentialsViewProps {
  apiBase: string;
  team: TeamData | null;
  user: AuthUser | null;
  token: string | null;
}

export default function ParticipantCredentialsView({ apiBase, team, user, token }: ParticipantCredentialsViewProps) {
  const [credentials, setCredentials] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [designAttempt, setDesignAttempt] = useState(0);
  const [design, setDesign] = useState<
    { status: 'loading' | 'error' } | { status: 'ready'; template: CertificateTemplate | CertificateTemplateSet | undefined }
  >({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    if (!token) {
      setLoading(false);
      setLoadError('Sign in again to load your certificates.');
      return;
    }
    setLoading(true);
    setLoadError(null);
    fetch(`${apiBase}/api/squad/credentials`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.credentials)) {
          throw new Error(data.error || 'Could not load certificates.');
        }
        if (!controller.signal.aborted) setCredentials(data.credentials);
      })
      .catch((error) => { if (!controller.signal.aborted) setLoadError(error.message || 'Could not load certificates.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [apiBase, token, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    setDesign({ status: 'loading' });
    loadCertificateTemplate(`${apiBase}/api/config`, controller.signal).then(template => {
      if (!controller.signal.aborted) setDesign({ status: 'ready', template });
    }).catch(() => {
      if (!controller.signal.aborted) setDesign({ status: 'error' });
    });
    return () => controller.abort();
  }, [apiBase, designAttempt]);

  const [downloadError, setDownloadError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const handleDownloadSVG = async (cred: any) => {
    if (design.status !== 'ready' && !(cred.certificate_type === 'custom' && cred.program_design)) return;
    setDownloading(true); setDownloadError('');
    try {
      const programDesign = await loadIssuedProgramDesign(`${apiBase}/api`, cred.id, cred.program_design);
      const verifyUrl = new URL(`/verify?id=${encodeURIComponent(cred.id)}`, window.location.origin).toString();
      const svgData = createCertificateSvg({
        ...cred, program_design: programDesign,
        recipient_name: cred.recipient_name || user?.fullName,
        squad_name: cred.squad_name || team?.teamName,
        track: cred.track || team?.solutionMedium?.toUpperCase(),
      }, verifyUrl, design.status === 'ready' ? design.template : undefined);
      const blob = new Blob([svgData], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `VAYUTHON-Certificate-${String(cred.id).replace(/[^a-zA-Z0-9._-]/g, '_')}.svg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setDownloadError('Could not download the certificate. Try again.'); }
    finally { setDownloading(false); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {downloadError && <p role="alert">{downloadError}</p>}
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
            Eligible participants and winners can download and verify their official digital certificates here.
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
        <DashboardLoader>Loading your certificates…</DashboardLoader>
      )}

      {!loading && loadError && (
        <div role="alert" style={{ textAlign: 'center', padding: '24px', color: '#B91C1C', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '12px' }}>
          <p>{loadError}</p>
          {token && <button type="button" className="btn-builder-white" onClick={() => setAttempt((value) => value + 1)}>Retry loading certificates</button>}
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

      {!loading && !loadError && credentials.length > 0 && design.status === 'loading' && (
        <p role="status">Loading the certificate design…</p>
      )}
      {!loading && !loadError && credentials.length > 0 && design.status === 'error' && (
        <div>
          <p role="alert">The certificate design couldn’t be loaded. You can still verify your certificate.</p>
          <button type="button" className="btn-builder-white" onClick={() => setDesignAttempt(value => value + 1)}>Retry certificate design</button>
        </div>
      )}
      {!loading && !loadError && credentials.map((cred) => (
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
              {['participant', 'winner', 'special_award'].includes(cred.certificate_type || cred.role) && <p style={{ margin: '8px 0 0', fontSize: 12, color: '#475569', fontWeight: 800 }}>{cred.certificate_type === 'special_award' ? 'Special Award' : cred.role === 'winner' ? 'Winner' : 'Participation'}</p>}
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
                disabled={downloading || (design.status !== 'ready' && !(cred.certificate_type === 'custom' && cred.program_design))}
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
                href={`/verify?id=${encodeURIComponent(cred.id)}`}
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
