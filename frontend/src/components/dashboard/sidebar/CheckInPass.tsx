import DashboardLoader from '../DashboardLoader';
import { resolveApiBase } from '../../../utils/api-base';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export interface EventPass { token: string; name: string; checkedInAt?: string | null; teamName?: string | null; plan?: string | null }

interface CheckInPassProps {
  pass: EventPass | null;
  loading?: boolean;
  loadFailed?: boolean;
  onRetry?: () => void;
}

interface ConfiguredRedemptionItem {
  key: string;
  label: string;
  category?: string;
  maxCount?: number;
  isActive?: boolean;
  registrationPlan?: string;
}

export default function CheckInPass({ pass, loading = false, loadFailed = false, onRetry }: CheckInPassProps) {
  const [qrImage, setQrImage] = useState<string>('');
  const [redemptionItems, setRedemptionItems] = useState<ConfiguredRedemptionItem[]>([]);
  const [redemptions, setRedemptions] = useState<string[]>([]);

  const apiBase = resolveApiBase();
  const token = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;

  useEffect(() => {
    // Fetch dynamically configured redemption items for this edition
    fetch(`${apiBase}/api/content/redemptions/items`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.items)) {
          setRedemptionItems(data.items.filter((it: any) => it.isActive !== false && (it.category !== 'meal' || pass?.plan === 'team_pass_meals')));
        }
      })
      .catch(() => {});

    if (!pass?.token) return;
    QRCode.toDataURL(pass.token, { width: 220, margin: 1, errorCorrectionLevel: 'M' }).then(setQrImage).catch(() => setQrImage(''));

    // Fetch personal redemptions
    fetch(`${apiBase}/api/squad/redemptions`, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.redemptions)) {
          setRedemptions(data.redemptions.map((r: any) => r.item_type));
        }
      })
      .catch(() => {});
  }, [pass?.token, pass?.plan, token]);

  if (!pass && loading) return <DashboardLoader>Loading your event pass…</DashboardLoader>;

  if (loadFailed) {
    return (
      <section className="dash-card">
        <h1 className="dash-panel-title">Couldn’t load your event pass</h1>
        <p role="alert">Try again to check whether your pass is available.</p>
        <button type="button" className="btn-builder-orange" onClick={onRetry}>Retry loading pass</button>
      </section>
    );
  }

  if (!pass) {
    return (
      <section style={{ background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '28px', boxShadow: '4px 4px 0 #0B0F19' }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: 800, color: '#FF5500' }}>// CHECK-IN PASS</div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', margin: '6px 0 8px', color: '#0B0F19' }}>Your event pass is not available yet</h1>
        <p style={{ margin: 0, color: '#64748B', fontSize: '13px', lineHeight: 1.55 }}>Your pass appears here once it’s linked to your account and your squad payment is confirmed.</p>
      </section>
    );
  }

  const checkedIn = Boolean(pass.checkedInAt);

  return (
    <section style={{ background: checkedIn ? '#ECFDF5' : '#FFFFFF', border: `1px solid ${checkedIn ? '#86EFAC' : '#CBD5E1'}`, borderRadius: '16px', padding: '28px', boxShadow: '4px 4px 0 #0B0F19' }}>
      <div style={{ marginBottom: '22px' }}>
        <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '10px', fontWeight: 800, color: checkedIn ? '#15803D' : '#FF5500' }}>{pass.plan === 'team_pass_meals' ? '// CHECK-IN & MEALS' : '// CHECK-IN & SWAG'}</div>
        <h1 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '22px', margin: '6px 0 0', color: '#0B0F19' }}>Your Personal Event Pass</h1>
      </div>
      <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
        {qrImage && <img src={qrImage} width="132" height="132" alt="Personal event check-in QR code" style={{ background: '#FFF', borderRadius: '8px', padding: '6px', border: '1px solid #CBD5E1' }} />}
        <div style={{ flex: 1, minWidth: 'min(210px, 100%)' }}>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', margin: '4px 0 6px' }}>{checkedIn ? 'You are checked in' : 'Show this QR at the welcome desk'}</h2>
          <p style={{ color: '#64748B', fontSize: '12px', lineHeight: 1.5, margin: 0 }}>{pass.plan === 'team_pass_meals' ? 'Show this QR at the welcome desk for check-in, lunch and dinner tokens, and your swag kit.' : 'Show this QR at the welcome desk for check-in and your swag kit. Food is available from on-site stalls, paid separately.'}</p>
        </div>
      </div>

      {/* Meal & Swag Redemption Pills */}
      {redemptionItems.length > 0 && (
        <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '10px' }}>{pass.plan === 'team_pass_meals' ? 'MEAL & SWAG STATUS' : 'SWAG STATUS'}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {redemptionItems.map((item) => {
              const claimedCount = redemptions.filter((k) => k === item.key).length;
              const maxAllowed = item.maxCount || 1;
              const isFullyRedeemed = claimedCount >= maxAllowed;
              return (
                <div
                  key={item.key}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 12px',
                    borderRadius: '20px',
                    fontSize: '11px',
                    fontWeight: 600,
                    fontFamily: "'JetBrains Mono', monospace",
                    background: isFullyRedeemed ? '#DCFCE7' : '#F1F5F9',
                    color: isFullyRedeemed ? '#166534' : '#64748B',
                    border: `1px solid ${isFullyRedeemed ? '#86EFAC' : '#CBD5E1'}`,
                  }}
                >
                  <span>{isFullyRedeemed ? '✓' : '○'}</span>
                  <span>{item.label}</span>
                  <span style={{ fontSize: '9px', opacity: 0.8 }}>
                    ({isFullyRedeemed ? 'Claimed' : `${claimedCount}/${maxAllowed} Claimed`})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

