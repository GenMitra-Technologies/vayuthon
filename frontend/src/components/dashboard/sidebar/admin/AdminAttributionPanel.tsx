import DashboardLoader from '../../DashboardLoader';
import { useState, useEffect, useRef } from 'react';

interface AdminAttributionPanelProps {
  apiBase: string;
  token: string;
}

export default function AdminAttributionPanel({ apiBase, token }: AdminAttributionPanelProps) {
  const [loading, setLoading] = useState(Boolean(token));
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const activeRead = useRef<AbortController | null>(null);
  const [activeTab, setActiveTab] = useState<'registrations' | 'viewers' | 'builder'>('registrations');

  // Campaign URL Builder State
  const [builderPath, setBuilderPath] = useState('/');
  const [builderSource, setBuilderSource] = useState('instagram');
  const [builderMedium, setBuilderMedium] = useState('social_bio');
  const [builderCampaign, setBuilderCampaign] = useState('vayu_2026');
  const [builderRef, setBuilderRef] = useState('');
  const [copied, setCopied] = useState(false);

  const fetchAttribution = async () => {
    if (!token) {
      setLoading(false);
      setError('Sign in again to load attribution analytics.');
      return;
    }
    if (activeRead.current) return;
    const request = new AbortController();
    activeRead.current = request;
    const timeout = setTimeout(() => request.abort(), 12000);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/attribution/summary`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store', signal: request.signal,
      });
      const result = await res.json();
      const counts = [result?.registrations?.total, result?.registrations?.confirmed,
        result?.viewers?.totalViews, result?.viewers?.liveStreamViews];
      if (!res.ok || result?.success !== true ||
        !counts.every(value => typeof value === 'number' && Number.isInteger(value) && value >= 0) ||
        !Array.isArray(result.viewers.topPages) || !Array.isArray(result.viewers.topSources)) {
        throw new Error(result?.error || 'Failed to fetch attribution analytics.');
      }
      if (activeRead.current === request) setData(result);
    } catch (err) {
      if (activeRead.current === request) {
        setError(err instanceof Error && !request.signal.aborted ? err.message : 'Error loading attribution data');
      }
    } finally {
      clearTimeout(timeout);
      if (activeRead.current === request) {
        activeRead.current = null;
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    setData(null);
    void fetchAttribution();
    return () => {
      activeRead.current?.abort();
      activeRead.current = null;
    };
  }, [apiBase, token]);

  const generatedUrl = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://vayuthon.genmitra.com';
    const cleanPath = builderPath.startsWith('/') ? builderPath : `/${builderPath}`;
    const url = new URL(cleanPath, origin);
    if (builderSource.trim()) url.searchParams.set('utm_source', builderSource.trim().toLowerCase());
    if (builderMedium.trim()) url.searchParams.set('utm_medium', builderMedium.trim().toLowerCase());
    if (builderCampaign.trim()) url.searchParams.set('utm_campaign', builderCampaign.trim().toLowerCase());
    if (builderRef.trim()) url.searchParams.set('ref', builderRef.trim().toUpperCase());
    return url.toString();
  };

  const copyUrl = () => {
    navigator.clipboard.writeText(generatedUrl());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const reg = data?.registrations || {};
  const viewers = data?.viewers || {};

  if (loading && !data) return <DashboardLoader>Loading attribution analytics…</DashboardLoader>;

  return (
    <div style={{ padding: '4px 0 24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span style={{ fontFamily: 'var(--font-mono, monospace)', fontSize: 11, fontWeight: 800, color: '#FF5500', letterSpacing: '0.08em' }}>
            // ACQUISITION & ATTRIBUTION INTELLIGENCE
          </span>
          <h2 style={{ fontFamily: 'var(--font-display, "Space Grotesk", sans-serif)', fontSize: 24, fontWeight: 900, margin: '4px 0 0', color: '#0B0F19' }}>
            Source of Registrations & Viewers
          </h2>
        </div>
        <button
          type="button"
          onClick={fetchAttribution}
          disabled={loading}
          style={{
            background: '#FFFFFF',
            border: '1.5px solid #0B0F19',
            borderRadius: 8,
            padding: '6px 14px',
            fontSize: 13,
            fontWeight: 700,
            cursor: loading ? 'not-allowed' : 'pointer',
            boxShadow: '2px 2px 0 #0B0F19',
          }}
        >
          {loading ? 'Refreshing…' : '🔄 Refresh Data'}
        </button>
      </div>

      {error && (
        <div role="alert" style={{ padding: '12px 16px', background: '#FEE2E2', border: '1.5px solid #EF4444', borderRadius: 8, color: '#991B1B', marginBottom: 20, fontSize: 13 }}>
          {error}{data ? ' Showing the last verified report.' : ''}
        </div>
      )}

      {/* Top Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 24 }}>
        <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: '14px 18px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#64748B', fontWeight: 700 }}>TOTAL REGISTERED SQUADS</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#0B0F19', marginTop: 4 }}>{reg.total ?? '—'}</div>
          <div style={{ fontSize: 12, color: '#047857', fontWeight: 700, marginTop: 4 }}>{reg.confirmed ?? '—'} Confirmed Paid</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: '14px 18px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#64748B', fontWeight: 700 }}>PAID CONVERSION RATE</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#0B0F19', marginTop: 4 }}>
            {!data ? '—' : reg.total ? `${Math.round(((reg.confirmed || 0) / reg.total) * 100)}%` : '0%'}
          </div>
          <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>Across all marketing channels</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: '14px 18px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#64748B', fontWeight: 700 }}>TOTAL WEBSITE PAGEVIEWS</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#0B0F19', marginTop: 4 }}>{viewers.totalViews ?? '—'}</div>
          <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>First-party privacy tracking</div>
        </div>

        <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: '14px 18px', boxShadow: '3px 3px 0 #0B0F19' }}>
          <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#64748B', fontWeight: 700 }}>LIVE STREAM VIEWS</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: '#DC2626', marginTop: 4 }}>{viewers.liveStreamViews ?? '—'}</div>
          <div style={{ fontSize: 12, color: '#DC2626', fontWeight: 700, marginTop: 4 }}>Dais Broadcast Page</div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid #E2E8F0', marginBottom: 20 }}>
        <button
          type="button"
          onClick={() => setActiveTab('registrations')}
          style={{
            padding: '8px 16px',
            fontSize: 14,
            fontWeight: 800,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'registrations' ? '3px solid #FF5500' : '3px solid transparent',
            color: activeTab === 'registrations' ? '#FF5500' : '#64748B',
          }}
        >
          🎯 Registration Sources
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('viewers')}
          style={{
            padding: '8px 16px',
            fontSize: 14,
            fontWeight: 800,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'viewers' ? '3px solid #FF5500' : '3px solid transparent',
            color: activeTab === 'viewers' ? '#FF5500' : '#64748B',
          }}
        >
          👀 Viewer Traffic Sources
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('builder')}
          style={{
            padding: '8px 16px',
            fontSize: 14,
            fontWeight: 800,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'builder' ? '3px solid #FF5500' : '3px solid transparent',
            color: activeTab === 'builder' ? '#FF5500' : '#64748B',
          }}
        >
          🔗 Campaign Link Builder
        </button>
      </div>

      {/* TAB 1: REGISTRATIONS */}
      {data && activeTab === 'registrations' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20 }}>
          {/* UTM Source Breakdown */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px', color: '#0B0F19' }}>By UTM Source (`utm_source`)</h3>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: 11 }}>
                  <th style={{ padding: '6px 0' }}>SOURCE CHANNEL</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>TOTAL SQUADS</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>CONFIRMED</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(reg.bySource || {}).length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '12px 0', color: '#94A3B8', textAlign: 'center' }}>No source data recorded yet</td></tr>
                ) : (
                  Object.entries(reg.bySource || {}).map(([source, stats]: [string, any]) => (
                    <tr key={source} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 0', fontWeight: 700 }}>{source}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 800 }}>{stats.total}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', color: '#047857', fontWeight: 800 }}>{stats.confirmed}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* UTM Medium Breakdown */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px', color: '#0B0F19' }}>By UTM Medium (`utm_medium`)</h3>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: 11 }}>
                  <th style={{ padding: '6px 0' }}>MEDIUM</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>TOTAL</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>CONFIRMED</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(reg.byMedium || {}).length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '12px 0', color: '#94A3B8', textAlign: 'center' }}>No medium data recorded yet</td></tr>
                ) : (
                  Object.entries(reg.byMedium || {}).map(([medium, stats]: [string, any]) => (
                    <tr key={medium} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 0', fontWeight: 700 }}>{medium}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 800 }}>{stats.total}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', color: '#047857', fontWeight: 800 }}>{stats.confirmed}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Campaign Breakdown */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px', color: '#0B0F19' }}>By Campaign (`utm_campaign`)</h3>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: 11 }}>
                  <th style={{ padding: '6px 0' }}>CAMPAIGN</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>TOTAL</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>CONFIRMED</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(reg.byCampaign || {}).length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '12px 0', color: '#94A3B8', textAlign: 'center' }}>No campaign data recorded yet</td></tr>
                ) : (
                  Object.entries(reg.byCampaign || {}).map(([camp, stats]: [string, any]) => (
                    <tr key={camp} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 0', fontWeight: 700 }}>{camp}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 800 }}>{stats.total}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', color: '#047857', fontWeight: 800 }}>{stats.confirmed}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Referrer Domains */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px', color: '#0B0F19' }}>By Referring Domain</h3>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: 11 }}>
                  <th style={{ padding: '6px 0' }}>REFERRER HOST</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>TOTAL</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>CONFIRMED</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(reg.byReferrerDomain || {}).length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '12px 0', color: '#94A3B8', textAlign: 'center' }}>No referring domain data</td></tr>
                ) : (
                  Object.entries(reg.byReferrerDomain || {}).map(([dom, stats]: [string, any]) => (
                    <tr key={dom} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 0', fontWeight: 700 }}>{dom}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 800 }}>{stats.total}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', color: '#047857', fontWeight: 800 }}>{stats.confirmed}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: VIEWERS */}
      {data && activeTab === 'viewers' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20 }}>
          {/* Top Viewed Pages */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px', color: '#0B0F19' }}>Top Pages Viewed</h3>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: 11 }}>
                  <th style={{ padding: '6px 0' }}>PATH</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>VIEWS</th>
                </tr>
              </thead>
              <tbody>
                {(!viewers.topPages || viewers.topPages.length === 0) ? (
                  <tr><td colSpan={2} style={{ padding: '12px 0', color: '#94A3B8', textAlign: 'center' }}>No pageview logs recorded yet</td></tr>
                ) : (
                  viewers.topPages.map((item: any) => (
                    <tr key={item.path} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 0', fontFamily: 'monospace', fontWeight: 600 }}>{item.path}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 800 }}>{item.views}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Top Traffic Acquisition Sources */}
          <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 18, boxShadow: '3px 3px 0 #0B0F19' }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 12px', color: '#0B0F19' }}>Top Visitor Acquisition Sources</h3>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#64748B', fontSize: 11 }}>
                  <th style={{ padding: '6px 0' }}>TRAFFIC CHANNEL</th>
                  <th style={{ padding: '6px 0', textAlign: 'right' }}>PAGEVIEWS</th>
                </tr>
              </thead>
              <tbody>
                {(!viewers.topSources || viewers.topSources.length === 0) ? (
                  <tr><td colSpan={2} style={{ padding: '12px 0', color: '#94A3B8', textAlign: 'center' }}>No source channels recorded yet</td></tr>
                ) : (
                  viewers.topSources.map((item: any) => (
                    <tr key={item.source} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '8px 0', fontWeight: 700 }}>{item.source}</td>
                      <td style={{ padding: '8px 0', textAlign: 'right', fontWeight: 800 }}>{item.views}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CAMPAIGN LINK BUILDER */}
      {activeTab === 'builder' && (
        <div style={{ background: '#FFFFFF', border: '1.5px solid #0B0F19', borderRadius: 12, padding: 22, boxShadow: '3px 3px 0 #0B0F19', maxWidth: 720 }}>
          <h3 style={{ fontSize: 18, fontWeight: 900, margin: '0 0 6px', color: '#0B0F19' }}>
            Tracked Campaign Link Generator
          </h3>
          <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 20px', lineHeight: 1.5 }}>
            Create consistent, trackable links for your marketing campaigns, college circulars, and printed campus QR codes. Any squad registering from this link will automatically attribute their conversion.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#0B0F19', marginBottom: 4 }}>
                Target Landing Page
              </label>
              <select
                value={builderPath}
                onChange={(e) => setBuilderPath(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1.5px solid #CBD5E1', fontSize: 13 }}
              >
                <option value="/">Home Page (/)</option>
                <option value="/register/">Registration Page (/register/)</option>
                <option value="/live/">Live Stream Broadcast (/live/)</option>
                <option value="/schedule/">Schedule (/schedule/)</option>
                <option value="/prizes/">Prizes (/prizes/)</option>
                <option value="/hardware-hackathon-india/">Hardware Track Guide</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#0B0F19', marginBottom: 4 }}>
                Campaign Source (`utm_source`)
              </label>
              <input
                type="text"
                value={builderSource}
                onChange={(e) => setBuilderSource(e.target.value)}
                placeholder="e.g. instagram, whatsapp, qr_canteen"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1.5px solid #CBD5E1', fontSize: 13 }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#0B0F19', marginBottom: 4 }}>
                Campaign Medium (`utm_medium`)
              </label>
              <input
                type="text"
                value={builderMedium}
                onChange={(e) => setBuilderMedium(e.target.value)}
                placeholder="e.g. social_bio, broadcast, poster_qr"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1.5px solid #CBD5E1', fontSize: 13 }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#0B0F19', marginBottom: 4 }}>
                Campaign Name (`utm_campaign`)
              </label>
              <input
                type="text"
                value={builderCampaign}
                onChange={(e) => setBuilderCampaign(e.target.value)}
                placeholder="e.g. early_bird, chalapathi_circular"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1.5px solid #CBD5E1', fontSize: 13 }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: '#0B0F19', marginBottom: 4 }}>
                Optional Referral Code (`ref`)
              </label>
              <input
                type="text"
                value={builderRef}
                onChange={(e) => setBuilderRef(e.target.value)}
                placeholder="e.g. AMB-K7X92A or SQ-..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1.5px solid #CBD5E1', fontSize: 13 }}
              />
            </div>
          </div>

          {/* Generated URL Box */}
          <div style={{ background: '#F8FAFC', border: '1.5px solid #0B0F19', borderRadius: 8, padding: 14, marginTop: 16 }}>
            <div style={{ fontSize: 11, fontFamily: 'monospace', color: '#64748B', fontWeight: 700, marginBottom: 6 }}>
              READY-TO-USE TRACKED URL
            </div>
            <code style={{ display: 'block', fontSize: 13, wordBreak: 'break-all', color: '#0B0F19', fontWeight: 600, marginBottom: 12 }}>
              {generatedUrl()}
            </code>
            <button
              type="button"
              onClick={copyUrl}
              style={{
                background: copied ? '#047857' : '#FF5500',
                color: '#FFFFFF',
                border: '1.5px solid #0B0F19',
                borderRadius: 6,
                padding: '8px 16px',
                fontSize: 13,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '2px 2px 0 #0B0F19',
                transition: 'all 0.15s ease',
              }}
            >
              {copied ? '✓ Copied to Clipboard!' : '📋 Copy Tracked Link'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
