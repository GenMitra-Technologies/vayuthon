import "../../privacy/privacy.css";
import React, { useEffect, useRef, useState } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

interface VolunteerScannerProps {
  onCheckInToken: (token: string, ageDecision?: 'adult' | 'minor' | 'under13') => Promise<{ confirmationStatus?: string }>;
  initialMode?: string;
}

interface ScanStationMode {
  key: string;
  label: string;
}

const DEFAULT_STATIONS: ScanStationMode[] = [
  { key: 'checkin', label: '🎫 General Check-In Desk' },
];

function getCategoryIcon(category?: string, label?: string) {
  if (category === 'meal' || label?.toLowerCase().includes('dinner') || label?.toLowerCase().includes('lunch') || label?.toLowerCase().includes('meal')) return '🍽️';
  if (label?.toLowerCase().includes('snack') || label?.toLowerCase().includes('coffee') || label?.toLowerCase().includes('tea')) return '☕';
  if (category === 'swag' || label?.toLowerCase().includes('swag') || label?.toLowerCase().includes('kit')) return '🎒';
  if (label?.toLowerCase().includes('shirt')) return '👕';
  return '🎟️';
}

/** Camera desk for arrivals, meal tokens, and swag kit distribution. */
export default function VolunteerScanner({ onCheckInToken, initialMode }: VolunteerScannerProps) {
  const [stationModes, setStationModes] = useState<ScanStationMode[]>(DEFAULT_STATIONS);
  const [scanMode, setScanMode] = useState<string>(initialMode || 'checkin');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanSuccess, setScanSuccess] = useState<string>('');
  const [blockedParticipantId, setBlockedParticipantId] = useState<string | null>(null);
  const [pendingToken, setPendingToken] = useState<string>('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanningRef = useRef(false);

  const apiBase =
    (typeof window !== 'undefined' && (window as any).PUBLIC_API_URL) ||
    import.meta.env.PUBLIC_API_URL ||
    '';
  const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;

  useEffect(() => {
    // Dynamically load configured redemption items from server
    fetch(`${apiBase}/api/content/redemptions/items`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success && Array.isArray(data.items)) {
          const dynamicModes: ScanStationMode[] = data.items
            .filter((it: any) => it.isActive !== false)
            .map((it: any) => {
              const isMealPassOnly = Array.isArray(it.eligiblePlans) && it.eligiblePlans.length === 1 && it.eligiblePlans[0] === 'team_pass_meals';
              const planSuffix = isMealPassOnly ? ' — Meal Pass only' : '';
              return {
                key: it.key,
                label: `${getCategoryIcon(it.category, it.label)} ${it.label}${planSuffix}`,
              };
            });
          setStationModes([...DEFAULT_STATIONS, ...dynamicModes]);
          if (initialMode && initialMode !== 'checkin') {
            const found = dynamicModes.find((m) => m.key === initialMode || m.key.includes(initialMode));
            if (found) setScanMode(found.key);
            else if (dynamicModes.length > 0) setScanMode(dynamicModes[0].key);
          }
        }
      })
      .catch(() => {});
  }, [initialMode, apiBase]);

  const stopCamera = async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    scanningRef.current = false;
    if (scanner) {
      try { await scanner.stop(); } catch (_) {}
      try { await scanner.clear(); } catch (_) {}
    }
    setCameraOpen(false);
    setCameraLoading(false);
  };

  const handleScan = async (decodedText: string) => {
    setScanError('');
    setScanSuccess('');

    if (scanMode === 'checkin') {
      setPendingToken(decodedText);
      return;
    }

    try {
      const res = await fetch(`${apiBase}/api/volunteer/redeem`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          participantToken: decodedText,
          itemType: scanMode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Redemption failed');
      }
      setScanSuccess(`Redemption Approved: ${data.participantName} (${data.squadName}) claimed ${data.itemType}`);
    } catch (err: any) {
      setScanError(err.message || 'Redemption request failed.');
    }
  };

  const startCamera = async () => {
    setScanError('');
    setScanSuccess('');
    setCameraOpen(true);
    setCameraLoading(true);
    window.setTimeout(async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        const scanner = new Html5Qrcode('volunteer-qr-camera');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            if (scanningRef.current) return;
            scanningRef.current = true;
            await stopCamera();
            await handleScan(decodedText);
          },
          () => undefined,
        );
        setCameraLoading(false);
      } catch (error: any) {
        setScanError(error?.message || 'Camera access was unavailable. Allow camera permission and try again.');
        await stopCamera();
      }
    }, 0);
  };

  useEffect(() => () => { void stopCamera(); }, []);

  return (
    <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '28px', boxShadow: '4px 4px 0 #0B0F19' }}>
      <div style={{ maxWidth: '640px' }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: 800, color: '#9333EA' }}>// VOLUNTEER STATION SCANNER</div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', lineHeight: 1.2, margin: '6px 0 8px', color: '#0B0F19' }}>Scan Builder QR Pass</h1>
        <p style={{ margin: 0, color: '#64748B', fontSize: '13px', lineHeight: 1.55 }}>Select your counter role below to validate check-in, serve meals, or distribute swag kits with one tap.</p>
      </div>

      {/* Mode Selector */}
      <div style={{ marginTop: '20px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {stationModes.map((mode) => {
          const isSelected = scanMode === mode.key;
          return (
            <button
              key={mode.key}
              type="button"
              onClick={() => {
                setScanMode(mode.key);
                setScanError('');
                setScanSuccess('');
              }}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                border: isSelected ? '2px solid #0B0F19' : '1px solid #CBD5E1',
                background: isSelected ? '#FF5500' : '#F8FAFC',
                color: isSelected ? '#FFFFFF' : '#334155',
                boxShadow: isSelected ? '2px 2px 0 #0B0F19' : 'none',
                transition: 'all 0.15s ease',
              }}
            >
              {mode.label}
            </button>
          );
        })}
      </div>

      <div style={{ marginTop: '22px', paddingTop: '18px', borderTop: '1px solid #E2E8F0' }}>
        <button type="button" onClick={cameraOpen ? stopCamera : startCamera} disabled={cameraLoading} className="btn-builder" style={{ padding: '10px 18px', fontSize: '13px', cursor: cameraLoading ? 'wait' : 'pointer' }}>
          {cameraLoading ? 'Opening camera…' : cameraOpen ? 'Close scanner' : `Open QR scanner (${stationModes.find(m => m.key === scanMode)?.label.split(' ')[1] || 'Check-In'})`}
        </button>
        {pendingToken && (
          <div role="region" aria-label="Entrance age check" style={{ marginTop: 14, padding: 14, background: '#FFF7ED', border: '1px solid #FDBA74', borderRadius: 8 }}>
            <strong>Physical ID age check</strong>
            <p>Confirm the participant’s age before check-in.</p>
            <button
              type="button"
              onClick={async () => {
                setScanError('');
                setBlockedParticipantId(null);
                try {
                  const result = await onCheckInToken(pendingToken, 'adult');
                  setScanSuccess(`Check-in confirmed successfully!${result.confirmationStatus !== 'confirmed' ? ' Consent confirmation is still pending.' : ''}`);
                } catch (e: any) {
                  setScanError(e.message);
                  if (e.participantId) setBlockedParticipantId(e.participantId);
                } finally {
                  setPendingToken('');
                }
              }}
            >
              18 or older
            </button>{' '}
            <button
              type="button"
              onClick={async () => {
                setScanError('');
                setBlockedParticipantId(null);
                try {
                  const result = await onCheckInToken(pendingToken, 'minor');
                  setScanSuccess(`Check-in confirmed successfully!${result.confirmationStatus !== 'confirmed' ? ' Consent confirmation is still pending.' : ''}`);
                } catch (e: any) {
                  setScanError(e.message);
                  if (e.participantId) setBlockedParticipantId(e.participantId);
                } finally {
                  setPendingToken('');
                }
              }}
            >
              Under 18 (13-17)
            </button>{' '}
            <button
              type="button"
              onClick={async () => {
                setScanError('');
                setBlockedParticipantId(null);
                try {
                  await onCheckInToken(pendingToken, 'under13');
                } catch (e: any) {
                  setScanError(e.message);
                  if (e.participantId) setBlockedParticipantId(e.participantId);
                } finally {
                  setPendingToken('');
                }
              }}
            >
              Under 13 - not eligible
            </button>
          </div>
        )}

        {scanSuccess && (
          <div role="status" className="privacy-scan-note">
            ✓ {scanSuccess}
          </div>
        )}
        {scanError && (
          <div role="alert" style={{ margin: '14px 0 0', padding: '12px 16px', background: '#FEE2E2', border: '1px solid #FCA5A5', borderRadius: '8px', color: '#991B1B', fontSize: '13px', fontWeight: 600 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span>✕ {scanError}</span>
              {(blockedParticipantId || scanError.toLowerCase().includes('onboarder desk')) && (
                <a
                  href={blockedParticipantId ? `/desk/consent?id=${encodeURIComponent(blockedParticipantId)}` : '/desk/consent'}
                  className="btn-builder-white"
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    padding: '6px 12px',
                    minHeight: '34px',
                    textDecoration: 'none',
                    color: '#0B0F19',
                    background: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    boxShadow: '1px 1px 0 #0B0F19',
                  }}
                >
                  Send to Onboarder desk →
                </a>
              )}
            </div>
          </div>
        )}

        {cameraOpen && (
          <div style={{ width: '100%', maxWidth: '420px', marginTop: '16px', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '10px', overflow: 'hidden' }}>
            <div id="volunteer-qr-camera" />
          </div>
        )}
      </div>
    </section>
  );
}

