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
  maxAllowed?: number;
  isActive?: boolean;
  eligiblePlans?: string[];
}

type PerkRead = {
  passToken: string;
  authToken: string | null;
  plan: string;
} & ({ status: 'ready'; items: ConfiguredRedemptionItem[]; claimed: string[] } | { status: 'error' });

function isEligible(item: ConfiguredRedemptionItem, plan: string) {
  if (item.isActive === false) return false;
  if (Array.isArray(item.eligiblePlans) && item.eligiblePlans.length > 0) {
    return item.eligiblePlans.some(eligible => eligible === plan || eligible === '*' || eligible === 'all');
  }
  return item.category !== 'meal' || plan === 'team_pass_meals';
}

export default function CheckInPass({ pass, loading = false, loadFailed = false, onRetry }: CheckInPassProps) {
  const [qr, setQr] = useState<{ passToken: string; image?: string } | null>(null);
  const [qrAttempt, setQrAttempt] = useState(0);
  const [perks, setPerks] = useState<PerkRead | null>(null);
  const [perkAttempt, setPerkAttempt] = useState(0);

  const apiBase = resolveApiBase();
  const authToken = typeof window !== 'undefined' ? localStorage.getItem('vayuthon_token') : null;
  const passToken = pass?.token;
  const plan = pass?.plan || 'team_pass';
  const currentQr = qr?.passToken === passToken ? qr : null;
  const currentPerks = perks?.passToken === passToken && perks?.authToken === authToken && perks?.plan === plan ? perks : null;

  useEffect(() => {
    if (!passToken) return;
    let current = true;
    setQr(null);
    QRCode.toDataURL(passToken, { width: 220, margin: 1, errorCorrectionLevel: 'M' })
      .then(image => { if (current) setQr({ passToken, image }); })
      .catch(() => { if (current) setQr({ passToken }); });
    return () => { current = false; };
  }, [passToken, qrAttempt]);

  useEffect(() => {
    if (!passToken) return;
    let current = true;
    const controller = new AbortController();
    const scope = { passToken, authToken, plan };
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    setPerks(null);
    const read = async (path: string, headers?: Record<string, string>) => {
      const response = await fetch(`${apiBase}${path}`, { headers, signal: controller.signal });
      const data = await response.json();
      if (!response.ok || data?.success !== true) throw new Error('Perk status unavailable');
      return data;
    };
    void Promise.all([
      read('/api/content/redemptions/items'),
      read('/api/squad/redemptions', authToken ? { Authorization: `Bearer ${authToken}` } : undefined),
    ]).then(([catalog, history]) => {
      if (!Array.isArray(catalog.items) || !Array.isArray(history.redemptions)
        || !history.redemptions.every((row: { item_type?: unknown } | null) => typeof row?.item_type === 'string')) {
        throw new Error('Incomplete perk status');
      }
      if (current) setPerks({ ...scope, status: 'ready',
        items: catalog.items.filter((item: ConfiguredRedemptionItem | null) =>
          item && typeof item.key === 'string' && typeof item.label === 'string' && isEligible(item, plan)),
        claimed: history.redemptions.map((row: { item_type: string }) => row.item_type),
      });
    }).catch(() => {
      controller.abort();
      if (current) setPerks({ ...scope, status: 'error' });
    }).finally(() => window.clearTimeout(timeout));
    return () => { current = false; window.clearTimeout(timeout); controller.abort(); };
  }, [apiBase, passToken, plan, authToken, perkAttempt]);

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
        {currentQr?.image && <img src={currentQr.image} width="132" height="132" alt="Personal event check-in QR code" style={{ background: '#FFF', borderRadius: '8px', padding: '6px', border: '1px solid #CBD5E1' }} />}
        <div style={{ flex: 1, minWidth: 'min(210px, 100%)' }}>
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: '16px', margin: '4px 0 6px' }}>{checkedIn ? 'You are checked in' : currentQr?.image ? 'Show this QR at the welcome desk' : 'Your check-in QR'}</h2>
          {currentQr?.image && <p style={{ color: '#64748B', fontSize: '12px', lineHeight: 1.5, margin: 0 }}>Use this QR for check-in and the perks included in your pass.</p>}
          {!currentQr && <p role="status">Preparing your QR code…</p>}
          {currentQr && !currentQr.image && <div><p role="alert">Couldn’t prepare your QR code.</p>
            <button type="button" className="btn-builder-white" onClick={() => { setQr(null); setQrAttempt(value => value + 1); }}>Retry QR code</button>
          </div>}
        </div>
      </div>

      {/* Meal & Swag Redemption Pills */}
      {!currentPerks && <p role="status">Loading perk status…</p>}
      {currentPerks?.status === 'error' && <div>
        <p role="alert">Couldn’t load your meal and swag status.</p>
        <button type="button" className="btn-builder-white" onClick={() => { setPerks(null); setPerkAttempt(value => value + 1); }}>Retry perk status</button>
      </div>}
      {currentPerks?.status === 'ready' && currentPerks.items.length > 0 && (
        <div style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #E2E8F0' }}>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '11px', fontWeight: 700, color: '#475569', marginBottom: '10px' }}>{currentPerks.items.some(item => item.category === 'meal') ? 'MEAL & SWAG STATUS' : 'SWAG STATUS'}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {currentPerks.items.map((item) => {
              const claimedCount = currentPerks.claimed.filter((k) => k === item.key).length;
              const maxAllowed = item.maxCount || item.maxAllowed || 1;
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

