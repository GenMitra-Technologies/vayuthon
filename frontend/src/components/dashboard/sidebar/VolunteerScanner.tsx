import React, { useEffect, useRef, useState } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

interface VolunteerScannerProps {
  onCheckInToken: (token: string) => Promise<void>;
}

/** Camera-only desk for arrivals. The roster intentionally lives on its own tab. */
export default function VolunteerScanner({ onCheckInToken }: VolunteerScannerProps) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [scanError, setScanError] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanningRef = useRef(false);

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

  const startCamera = async () => {
    setScanError('');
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
            try {
              await onCheckInToken(decodedText);
            } catch (error: any) {
              setScanError(error?.message || 'Unable to check in this pass.');
            }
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
        <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', fontWeight: 800, color: '#9333EA' }}>// ARRIVAL DESK</div>
        <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: '22px', lineHeight: 1.2, margin: '6px 0 8px', color: '#0B0F19' }}>Scan a builder check-in pass</h1>
        <p style={{ margin: 0, color: '#64748B', fontSize: '13px', lineHeight: 1.55 }}>Use the camera to validate the QR pass shown in a captain or participant dashboard. Check-in is available only through a scanned pass.</p>
      </div>

      <div style={{ marginTop: '22px', paddingTop: '18px', borderTop: '1px solid #E2E8F0' }}>
        <button type="button" onClick={cameraOpen ? stopCamera : startCamera} disabled={cameraLoading} className="btn-builder" style={{ padding: '10px 15px', fontSize: '12px', cursor: cameraLoading ? 'wait' : 'pointer' }}>
          {cameraLoading ? 'Opening camera…' : cameraOpen ? 'Close scanner' : 'Open QR scanner'}
        </button>
        {scanError && <p role="alert" style={{ margin: '12px 0 0', color: '#B91C1C', fontSize: '12px' }}>{scanError}</p>}
        {cameraOpen && <div style={{ width: '100%', maxWidth: '420px', marginTop: '16px', border: '1px solid #CBD5E1', borderRadius: '10px', padding: '10px', overflow: 'hidden' }}><div id="volunteer-qr-camera" /></div>}
      </div>
    </section>
  );
}
