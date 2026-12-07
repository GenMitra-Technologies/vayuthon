import { resolveApiBase } from '../../utils/api-base';
import { useState, useEffect } from 'react';

interface PublicAward { id: string; categoryId: string; collegeName: string; note?: string | null }

export default function PublicAwardsView() {
  const [categories, setCategories] = useState<any[]>([]);
  const [awardsByCategory, setAwardsByCategory] = useState<Map<string, PublicAward[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const apiBase = resolveApiBase();

  useEffect(() => {
    fetchAwards();
  }, []);

  const fetchAwards = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(`${apiBase}/api/content/awards`);
      if (!res.ok) throw new Error(`Awards request failed (${res.status})`);
      const data = await res.json();
      if (!data.success || !Array.isArray(data.categories) || !Array.isArray(data.publishedAwards)) {
        throw new Error('Awards response is invalid');
      }
      const grouped = new Map<string, PublicAward[]>();
      for (const award of data.publishedAwards) {
        if (!award || typeof award.id !== 'string' || typeof award.categoryId !== 'string' || typeof award.collegeName !== 'string') {
          throw new Error('Awards response is invalid');
        }
        const existing = grouped.get(award.categoryId);
        if (existing) existing.push(award);
        else grouped.set(award.categoryId, [award]);
      }
      setCategories(data.categories);
      setAwardsByCategory(grouped);
    } catch (err) {
      console.error(err);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '40px 16px 80px' }}>
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: '40px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', background: '#FEF3C7', border: '1.5px solid #FDE68A', padding: '4px 14px', borderRadius: '9999px', marginBottom: '12px' }}>
          <span style={{ fontSize: '14px' }}>🏆</span>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 800, color: '#B45309', letterSpacing: '0.05em' }}>
            PARTNER RECOGNITION & ACCOLADES
          </span>
        </div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 'clamp(28px, 5vw, 42px)', fontWeight: 800, color: '#0B0F19', margin: '0 0 10px', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
          Institutional Awards & Honours
        </h1>
        <p style={{ color: '#64748B', fontSize: '15.5px', maxWidth: '680px', margin: '0 auto 24px', lineHeight: 1.55 }}>
          Celebrating technical ingenuity, inclusivity, and participation across our partner colleges at <strong>VAYUTHON 2026</strong>.
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <a
            href="/partner-colleges"
            className="btn-builder-orange"
            style={{ fontSize: '12.5px', padding: '8px 16px', textDecoration: 'none' }}
          >
            Onboard Your College →
          </a>
          <a
            href="/leaderboard"
            className="btn-builder-white"
            style={{ fontSize: '12.5px', padding: '8px 16px', textDecoration: 'none' }}
          >
            View Campus Spotlight
          </a>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748B' }}>
          <div style={{ fontSize: '28px', marginBottom: '8px' }}>⏳</div>
          <p style={{ margin: 0, fontSize: '14px' }}>Loading institutional awards and citations...</p>
        </div>
      ) : loadError ? (
        <div role="alert" style={{ background: '#FFF7ED', border: '2px solid #9A3412', borderRadius: '16px', padding: '36px 24px', textAlign: 'center', boxShadow: '6px 6px 0 #9A3412' }}>
          <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#7C2D12', margin: '0 0 8px' }}>Awards could not be loaded</h3>
          <p style={{ fontSize: '14px', color: '#7C2D12', margin: '0 0 16px' }}>Check your connection and try again.</p>
          <button type="button" className="btn-builder-orange" onClick={fetchAwards}>Try again</button>
        </div>
      ) : categories.length === 0 ? (
        <div style={{ background: '#FFFFFF', border: '2px solid #0B0F19', borderRadius: '16px', padding: '48px 24px', textAlign: 'center', boxShadow: '6px 6px 0 #0B0F19' }}>
          <div style={{ fontSize: '32px', marginBottom: '10px' }}>🏛️</div>
          <h3 style={{ fontSize: '18px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>Awards Announcement Pending</h3>
          <p style={{ fontSize: '14px', color: '#64748B', margin: 0 }}>
            Official award announcements will be published as student verifications proceed toward the grand finale.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
          {categories.map((cat) => {
            const assigned = awardsByCategory.get(cat.id) ?? [];
            return (
              <div
                key={cat.id}
                style={{
                  background: '#FFFFFF',
                  border: '2px solid #0B0F19',
                  borderRadius: '14px',
                  padding: '24px',
                  boxShadow: '4px 4px 0 #0B0F19',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                    <span style={{ fontSize: '24px' }}>🏅</span>
                    <span
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: '9.5px',
                        fontWeight: 800,
                        color: cat.rule_type === 'auto' ? '#4338CA' : '#B45309',
                        background: cat.rule_type === 'auto' ? '#EEF2FF' : '#FEF3C7',
                        padding: '2px 6px',
                        borderRadius: '4px',
                        textTransform: 'uppercase',
                      }}
                    >
                      {cat.rule_type === 'auto' ? 'Automated Metric' : 'Jury Commendation'}
                    </span>
                  </div>

                  <h3 style={{ fontSize: '17px', fontWeight: 800, color: '#0B0F19', margin: '0 0 6px' }}>
                    {cat.name}
                  </h3>
                  <p style={{ fontSize: '13px', color: '#64748B', margin: '0 0 16px', lineHeight: 1.5 }}>
                    {cat.description}
                  </p>
                </div>

                <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '14px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 800, color: '#0B0F19', textTransform: 'uppercase', fontFamily: "'JetBrains Mono', monospace", marginBottom: '8px' }}>
                    Recognized Campuses:
                  </div>
                  {assigned.length === 0 ? (
                    <div style={{ fontSize: '12px', color: '#94A3B8', fontStyle: 'italic' }}>
                      Nominations and verifications in progress...
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {assigned.map((aw) => (
                        <div
                          key={aw.id}
                          style={{
                            background: '#F8FAFC',
                            border: '1px solid #E2E8F0',
                            borderRadius: '6px',
                            padding: '8px 10px',
                            fontSize: '12.5px',
                          }}
                        >
                          <strong style={{ color: '#0B0F19' }}>{aw.collegeName}</strong>
                          {aw.note && <div style={{ fontSize: '11px', color: '#475569', marginTop: '2px' }}>{aw.note}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
