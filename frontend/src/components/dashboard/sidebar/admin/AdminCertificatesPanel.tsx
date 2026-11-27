import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';
import CertificateEditor from './CertificateEditor';

type Publication = 'loading' | 'unpublished' | 'published' | 'error';
type IssuedCertificate = { id: string; recipient_name: string };

export default function AdminCertificatesPanel({ apiBase, token }: { apiBase: string; token: string }) {
  const [view, setView] = useState<'issuing' | 'design'>('issuing');
  const [publication, setPublication] = useState<Publication>('loading');
  const [issuing, setIssuing] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [certificates, setCertificates] = useState<IssuedCertificate[]>([]);

  const checkPublication = useCallback(async (signal?: AbortSignal) => {
    setPublication('loading');
    try {
      const response = await fetch(`${apiBase}/api/admin/jury-workflow`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success || !('podiumLock' in data)) {
        throw new Error('Results status unavailable.');
      }
      if (!signal?.aborted) setPublication(data.podiumLock?.is_published === true ? 'published' : 'unpublished');
    } catch {
      if (!signal?.aborted) setPublication('error');
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    void checkPublication(controller.signal);
    return () => controller.abort();
  }, [checkPublication]);

  const issueCertificates = async () => {
    if (issuing || publication !== 'published') return;
    setIssuing(true);
    setFeedback(undefined);
    setCertificates([]);
    try {
      const response = await fetch(`${apiBase}/api/admin/credentials/generate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ overwrite: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not issue certificates.');
      setCertificates(Array.isArray(data.credentials) ? data.credentials : []);
      setFeedback({
        error: false,
        text: data.issuedCount > 0
          ? `Issued ${data.issuedCount} certificate${data.issuedCount === 1 ? '' : 's'} (${data.winnerCount || 0} winner, ${data.participantCount || 0} participation).`
          : 'No eligible participants found. Certificates require event processing consent and a confirmed participant in a confirmed or checked-in squad.',
      });
    } catch (error) {
      setFeedback({ error: true, text: error instanceof Error ? error.message : 'Could not issue certificates.' });
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div>
      <div className="admin-workspace-toolbar" role="group" aria-label="Certificate sections">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className={view === 'issuing' ? 'btn-builder' : 'btn-builder-white'} aria-pressed={view === 'issuing'} onClick={() => setView('issuing')}>Issue certificates</button>
          <button type="button" className={view === 'design' ? 'btn-builder' : 'btn-builder-white'} aria-pressed={view === 'design'} onClick={() => setView('design')}>Certificate design</button>
        </div>
        <a className="btn-builder-white" href="#admin/deliberation?tab=winners">Final Judging &amp; Results</a>
      </div>

      {view === 'design' ? <CertificateEditor apiBase={apiBase} token={token} /> : (
        <section className="dashboard-panel" aria-labelledby="certificate-issuance-heading">
          <h3 className="dashboard-panel-title" id="certificate-issuance-heading">Official certificate issuance</h3>
          <p className="dashboard-panel-copy">
            Each eligible builder receives a winner or participation certificate based on the published podium. Issuing again replaces certificates for builders whose award status changed.
          </p>
          {publication === 'loading' && <DashboardLoader compact>Checking official results…</DashboardLoader>}
          {publication === 'error' && <p role="alert">Couldn’t check the official results.</p>}
          {publication === 'unpublished' && <p role="status">Publish the official podium in Final Judging &amp; Results to enable issuance.</p>}
          {publication === 'published' && <p>Official results published.</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn-builder-orange" disabled={issuing || publication !== 'published'} onClick={() => void issueCertificates()}>
              {issuing ? 'Issuing certificates…' : 'Issue official certificates'}
            </button>
            {(publication === 'error' || publication === 'unpublished') && (
              <button type="button" className="btn-builder-white" onClick={() => void checkPublication()}>Check results again</button>
            )}
          </div>
          {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
          {certificates.length > 0 && (
            <ul aria-label="Newly issued certificates" style={{ maxHeight: 240, overflowY: 'auto', overflowWrap: 'anywhere' }}>
              {certificates.map((certificate) => (
                <li key={certificate.id}>
                  <a href={`/verify?id=${encodeURIComponent(certificate.id)}`} target="_blank" rel="noopener noreferrer">
                    Verify certificate for {certificate.recipient_name} ({certificate.id})
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
