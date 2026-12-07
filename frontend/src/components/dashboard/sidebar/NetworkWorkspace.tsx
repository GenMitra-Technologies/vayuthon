import { useState, useEffect, useRef } from 'react';
interface NetworkWorkspaceProps {
  apiBase?: string;
  token?: string | null;
  tableNumber?: string | null;
}

export default function NetworkWorkspace({ apiBase = '', token, tableNumber }: NetworkWorkspaceProps) {
  const [copied, setCopied] = useState(false);
  const [config, setConfig] = useState<{ token: string; apiBase: string; ssid: string; password: string; zone: string } | null>(null);
  const [networkError, setNetworkError] = useState('');
  const [copyError, setCopyError] = useState('');
  const [retryable, setRetryable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const copyTimer = useRef<number | undefined>(undefined);
  const copyScope = useRef(0);
  const configWifi = config?.token === token && config?.apiBase === apiBase ? config : null;

  useEffect(() => {
    setConfig(null);
    setCopied(false);
    setCopyError('');
    setRetryable(false);
    if (!token) {
      setNetworkError('Sign in again to view campus network details.');
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    setNetworkError('');
    const loadNetworkConfig = async () => {
      try {
        const res = await fetch(`${apiBase}/api/content/network-config`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json();
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setNetworkError(res.status === 401 ? 'Sign in again to view campus network details.'
            : typeof data?.error === 'string' ? data.error : 'This account cannot access campus network details.');
          return;
        }
        if (!res.ok || data?.success !== true || typeof data.network?.ssid !== 'string' ||
          typeof data.network?.password !== 'string' || !data.network.ssid.trim() || !data.network.password.trim()) {
          throw new Error();
        }
        setConfig({
          token, apiBase, ssid: data.network.ssid, password: data.network.password,
          zone: typeof data.network.zone === 'string' ? data.network.zone : '',
        });
      } catch {
        if (!cancelled) {
          setNetworkError('Campus Wi-Fi details are temporarily unavailable.');
          setRetryable(true);
        }
      } finally {
        window.clearTimeout(timeout);
      }
    };
    void loadNetworkConfig();
    return () => { cancelled = true; copyScope.current++; controller.abort(); window.clearTimeout(copyTimer.current); };
  }, [apiBase, token, attempt]);

  const ssid = configWifi?.ssid;
  const password = configWifi?.password;
  const zone = configWifi?.zone;

  const handleCopyPass = async () => {
    const from = copyScope.current;
    setCopyError('');
    setCopied(false);
    window.clearTimeout(copyTimer.current);
    try {
      if (!password || !navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(password);
      if (copyScope.current !== from) return;
      setCopied(true);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      if (copyScope.current === from) setCopyError('Could not copy the Wi-Fi key. You can select and copy it manually.');
    }
  };

  return (
    <section className="dash-card">
      <p className="dash-eyebrow">// CAMPUS CONNECTIVITY</p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <h2 className="dash-panel-title">Campus Wi-Fi & Network</h2>
        <span style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '11px',
          fontWeight: 800,
          padding: '4px 10px',
          borderRadius: '6px',
          background: configWifi ? '#DCFCE7' : networkError ? '#FEF2F2' : '#F1F5F9',
          color: configWifi ? '#15803D' : networkError ? '#B91C1C' : '#475569',
          border: `1px solid ${configWifi ? '#86EFAC' : networkError ? '#FCA5A5' : '#CBD5E1'}`,
        }}>
          {configWifi ? '● PRIVATE ACCESS' : networkError ? '● ACCESS UNAVAILABLE' : '● VERIFYING ACCESS'}
        </span>
      </div>
      <p className="dash-subtitle">
        Confidential campus wireless credentials, security passkeys, and table power specifications for registered participants.
      </p>

      {networkError && <p role="alert" className="dashboard-alert">{networkError}</p>}
      {retryable && <button type="button" className="btn-builder-white" onClick={() => setAttempt(value => value + 1)}>Retry network details</button>}
      {configWifi && copyError && <p role="alert" className="dashboard-alert">{copyError}</p>}

      {/* Details Grid */}
      <div className="dash-detail-grid">
        <div>
          <span>Campus SSID</span>
          <strong style={{ color: '#4F46E5', fontFamily: "'JetBrains Mono', monospace" }}>
            {ssid || (networkError ? 'Unavailable' : 'Loading…')}
          </strong>
        </div>
        <div>
          <span>Wi-Fi Passkey</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '4px' }}>
            <strong style={{ color: '#C2410C', fontFamily: "'JetBrains Mono', monospace" }}>
              {password || (networkError ? 'Unavailable' : 'Loading…')}
            </strong>
            <button
              type="button"
              onClick={handleCopyPass}
              disabled={!password}
              style={{
                background: copied ? '#15803D' : '#0B0F19',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '6px',
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {copied && password ? 'Copied! ✓' : 'Copy Key'}
            </button>
          </div>
        </div>
        <div>
          <span>Allocated Desk</span>
          <strong>{tableNumber || 'Assigned at Check-in'}</strong>
        </div>
        <div>
          <span>Coverage Zone</span>
          <strong>{zone || (configWifi ? 'Not specified' : networkError ? 'Unavailable' : 'Loading…')}</strong>
        </div>
      </div>

      {/* Specifications & Hardware Guidelines */}
      <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontSize: '12.5px', color: '#64748B', lineHeight: 1.5 }}>
          <strong style={{ color: '#0F172A' }}>📶 IoT & Devboards:</strong> WPA2-Personal (no captive portal). ESP32, Raspberry Pi, and microcontrollers connect directly via firmware.
        </div>
        <div style={{ fontSize: '12.5px', color: '#64748B', lineHeight: 1.5 }}>
          <strong style={{ color: '#991B1B' }}>⚠️ Power & LAN:</strong> 230V AC table sockets provided. Bring a 3-pin extension box. Wireless only (no wired Ethernet).
        </div>
        <div style={{ fontSize: '12px', color: '#475569', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '10px 14px' }}>
          <strong>IT NOC Helpline:</strong> Ground floor helpdesk or <a href="tel:+917399994699" style={{ color: '#FF5500', fontWeight: 700 }}>+91 7399994699</a>.
        </div>
      </div>
    </section>
  );
}
