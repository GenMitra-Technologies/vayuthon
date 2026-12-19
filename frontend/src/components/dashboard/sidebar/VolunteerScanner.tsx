import VolunteerNoQrCheckIn from './VolunteerNoQrCheckIn';
import QrCameraFrame from '../QrCameraFrame';
import { resolveApiBase } from '../../../utils/api-base';
import "../../privacy/privacy.css";
import { useEffect, useRef, useState } from 'react';
import { useQrCamera } from '../useQrCamera';

interface VolunteerScannerProps {
  onCheckInToken: (token: string, ageDecision?: 'adult' | 'minor' | 'under13') => Promise<{ confirmationStatus?: string }>;
  initialMode?: string;
}

interface ScanStationMode {
  key: string;
  label: string;
  category?: string;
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
  const [scanMode, setScanMode] = useState<string | null>(initialMode && initialMode !== 'checkin' ? null : 'checkin');
  const [stationsError, setStationsError] = useState(false);
  const [stationsAttempt, setStationsAttempt] = useState(0);
  const [scanError, setScanError] = useState('');
  const [scanSuccess, setScanSuccess] = useState<string>('');
  const [blockedParticipantId, setBlockedParticipantId] = useState<string | null>(null);
  const [pendingToken, setPendingToken] = useState<string>('');
  const [submittingAge, setSubmittingAge] = useState(false);
  const ageInFlight = useRef(false);
  const [submittingRedemption, setSubmittingRedemption] = useState(false);
  const redemptionInFlight = useRef(false);
  const submittingScan = submittingAge || submittingRedemption;

  const apiBase = resolveApiBase();
  const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;

  useEffect(() => {
    const controller = new AbortController();
    setStationsError(false);
    setStationModes(DEFAULT_STATIONS);
    fetch(`${apiBase}/api/content/redemptions/items`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]), cache: 'no-store',
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success || !Array.isArray(data.items)) throw new Error('Stations unavailable');
        if (controller.signal.aborted) return;
        const modes: ScanStationMode[] = data.items
          .filter((item: any) => item?.isActive !== false && typeof item?.key === 'string' && item.key !== 'checkin' && typeof item.label === 'string')
          .map((item: any) => {
            const mealOnly = Array.isArray(item.eligiblePlans) && item.eligiblePlans.length === 1 && item.eligiblePlans[0] === 'team_pass_meals';
            return { key: item.key, category: item.category, label: `${getCategoryIcon(item.category, item.label)} ${item.label}${mealOnly ? ' — Meal Pass only' : ''}` };
          });
        setStationModes([...DEFAULT_STATIONS, ...modes]);
        const defaults = initialMode === 'meal'
          ? modes.filter((mode) => mode.category === 'meal')
          : modes.filter((mode) => mode.key === initialMode);
        // Do not treat an alias or a substring as a redemption item.
        setScanMode((current) => {
          if (current === 'checkin' || modes.some((mode) => mode.key === current)) return current;
          return defaults.length === 1 ? defaults[0].key : null;
        });
      })
      .catch(() => { if (!controller.signal.aborted) setStationsError(true); });
    return () => controller.abort();
  }, [initialMode, apiBase, stationsAttempt]);

  const selectedStation = stationModes.find((mode) => mode.key === scanMode);
  const handleScan = async (decodedText: string) => {
    if (!selectedStation || ageInFlight.current || redemptionInFlight.current || pendingToken) return;
    setScanError('');
    setScanSuccess('');

    if (scanMode === 'checkin') {
      setPendingToken(decodedText);
      return;
    }

    redemptionInFlight.current = true;
    setSubmittingRedemption(true);
    try {
      const res = await fetch(`${apiBase}/api/volunteer/redeem`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          participantToken: decodedText,
          itemType: selectedStation.key,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Redemption failed');
      }
      setScanSuccess(`Redemption Approved: ${data.participantName} (${data.squadName}) claimed ${data.itemType}`);
    } catch (err: any) {
      setScanError(err.message || 'Redemption request failed.');
    } finally {
      redemptionInFlight.current = false;
      setSubmittingRedemption(false);
    }
  };

  const camera = useQrCamera(
    'volunteer-qr-camera',
    (text) => { void handleScan(text); },
    () => setScanError('Camera access was unavailable. Allow camera permission and try again.'),
  );

  const startCamera = () => {
    if (!selectedStation || ageInFlight.current || redemptionInFlight.current || pendingToken) return;
    setScanError('');
    setScanSuccess('');
    camera.start();
  };

  const submitAgeDecision = async (age: 'adult' | 'minor' | 'under13') => {
    if (!pendingToken || ageInFlight.current) return;
    ageInFlight.current = true;
    setSubmittingAge(true);
    setScanError('');
    setBlockedParticipantId(null);
    try {
      const result = await onCheckInToken(pendingToken, age);
      if (age !== 'under13') {
        setScanSuccess(`Check-in confirmed successfully!${result.confirmationStatus !== 'confirmed' ? ' Consent confirmation is still pending.' : ''}`);
      }
    } catch (error: any) {
      setScanError(error.message || 'Check-in request failed.');
      if (error.participantId) setBlockedParticipantId(error.participantId);
    } finally {
      setPendingToken('');
      setSubmittingAge(false);
      ageInFlight.current = false;
    }
  };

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
              aria-pressed={isSelected}
              disabled={submittingScan}
              onClick={() => {
                if (ageInFlight.current || redemptionInFlight.current) return;
                camera.close();
                setPendingToken('');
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

      {stationsError && (
        <div><p role="alert">Couldn’t load the redemption stations.</p>
          <button type="button" className="btn-builder-white" disabled={submittingRedemption} onClick={() => setStationsAttempt((attempt) => attempt + 1)}>Retry loading stations</button>
        </div>
      )}
      {!selectedStation && <p role="status">Select a station before scanning.</p>}
      {scanMode === 'checkin' && token && !camera.open && !pendingToken && <VolunteerNoQrCheckIn apiBase={apiBase} token={token} />}
      <div style={{ marginTop: '22px', paddingTop: '18px', borderTop: '1px solid #E2E8F0' }}>
        <button type="button" onClick={camera.open ? camera.close : startCamera} disabled={submittingScan || (!camera.open && (!selectedStation || Boolean(pendingToken)))} className="btn-builder" style={{ padding: '10px 18px', fontSize: '13px', cursor: 'pointer' }}>
          {camera.open ? 'Close scanner' : `Open QR scanner${selectedStation ? ` (${selectedStation.label})` : ''}`}
        </button>
        {pendingToken && (
          <div role="region" aria-label="Entrance age check" style={{ marginTop: 14, padding: 14, background: '#FFF7ED', border: '1px solid #FDBA74', borderRadius: 8 }}>
            <strong>Physical ID age check</strong>
            <p>Confirm the participant’s age before check-in.</p>
            <button type="button" disabled={submittingAge} onClick={() => void submitAgeDecision('adult')}>18 or older</button>{' '}
            <button type="button" disabled={submittingAge} onClick={() => void submitAgeDecision('minor')}>Under 18 (13-17)</button>{' '}
            <button type="button" disabled={submittingAge} onClick={() => void submitAgeDecision('under13')}>Under 13 - not eligible</button>
            {' '}<button type="button" disabled={submittingAge} onClick={() => { if (!ageInFlight.current) setPendingToken(''); }}>
              Cancel age check
            </button>
            {submittingAge && <p role="status">Checking admission…</p>}
          </div>
        )}

        {submittingRedemption && <p role="status">Checking redemption…</p>}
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

        <QrCameraFrame id="volunteer-qr-camera" open={camera.open} loading={camera.loading} />
      </div>
    </section>
  );
}

