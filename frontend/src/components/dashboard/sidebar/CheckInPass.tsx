import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface CheckInPassProps {
  pass: { token: string; name: string; checkedInAt?: string | null; teamName?: string | null } | null;
  loading?: boolean;
}

export default function CheckInPass({ pass, loading = false }: CheckInPassProps) {
  const [qrImage, setQrImage] = useState<string>('');

  useEffect(() => {
    if (!pass?.token) return;
    QRCode.toDataURL(pass.token, { width: 220, margin: 1, errorCorrectionLevel: 'M' }).then(setQrImage).catch(() => setQrImage(''));
  }, [pass?.token]);

  if (!pass) {
    return (
      <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '28px', boxShadow: '4px 4px 0 #0B0F19' }}>
        <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', fontWeight: 800, color: '#FF5500' }}>// CHECK-IN PASS</div>
        <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: '22px', margin: '6px 0 8px', color: '#0B0F19' }}>{loading ? 'Loading your event pass…' : 'Your event pass is not available yet'}</h1>
        <p style={{ margin: 0, color: '#64748B', fontSize: '13px', lineHeight: 1.55 }}>{loading ? 'Retrieving your secure personal QR pass.' : 'Register for or join a squad first. Your personal QR pass will appear here automatically once you are listed as a participant.'}</p>
      </section>
    );
  }
  const checkedIn = Boolean(pass.checkedInAt);
  return (
    <section style={{ background: checkedIn ? '#ECFDF5' : '#FFFFFF', border: `1px solid ${checkedIn ? '#86EFAC' : '#CBD5E1'}`, borderRadius: '16px', padding: '28px', boxShadow: '4px 4px 0 #0B0F19' }}>
      <div style={{ marginBottom: '22px' }}>
        <div style={{ fontFamily: "'Fira Code', monospace", fontSize: '10px', fontWeight: 800, color: checkedIn ? '#15803D' : '#FF5500' }}>// CHECK-IN PASS</div>
        <h1 style={{ fontFamily: "'Syne', sans-serif", fontSize: '22px', margin: '6px 0 0', color: '#0B0F19' }}>Your personal event pass</h1>
      </div>
      <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
        {qrImage && <img src={qrImage} width="132" height="132" alt="Personal event check-in QR code" style={{ background: '#FFF', borderRadius: '8px', padding: '6px' }} />}
        <div style={{ flex: 1, minWidth: 'min(210px, 100%)' }}>
          <h2 style={{ fontFamily: "'Syne', sans-serif", fontSize: '16px', margin: '4px 0 6px' }}>{checkedIn ? 'You are checked in' : 'Show this QR at the welcome desk'}</h2>
          <p style={{ color: '#64748B', fontSize: '12px', lineHeight: 1.5, margin: 0 }}>This pass belongs to {pass.name}. A volunteer scans it to record your arrival. Keep it private and do not share screenshots.</p>
        </div>
      </div>
    </section>
  );
}
