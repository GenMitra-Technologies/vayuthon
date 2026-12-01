import DashboardLoader from '../dashboard/DashboardLoader';
import { resolveApiBase } from '../../utils/api-base';
import React, { useEffect, useState } from 'react';
import { buildWhatsAppShareUrl } from '../../../../shared/referrals';

interface DashboardData {
  referralCode: string;
  referralLink: string;
  paidCount: number;
  rank: number | null;
  category: 'student_ambassador' | 'influencer';
  milestones: Array<{ threshold: number; reward_label: string; reached: boolean }>;
  nextMilestone: { threshold: number; reward_label: string; squadsAway: number } | null;
  contestEndAt: string | null;
}

export default function AmbassadorDashboard({ token }: { token: string }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const apiBase = resolveApiBase();

  useEffect(() => {
    fetch(`${apiBase}/api/ambassadors/me`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          if (response.status === 403) {
            setErrorMessage(result.error || 'Your ambassador profile is currently pending approval or not linked. Please contact the event team if your application was already approved.');
            setError(true);
            return;
          }
          throw new Error('not-found');
        }
        setData(result.dashboard);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [apiBase, token]);

  const copyLink = async () => {
    if (!data?.referralLink) return;
    try {
      await navigator.clipboard.writeText(data.referralLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="ambassador-dashboard">
      <header className="ambassador-dashboard__header">
        <div className="dashboard-eyebrow">// CAMPUS AMBASSADOR</div>
        <h1 className="dash-panel-title">Your referral dashboard</h1>
        <p className="dash-panel-copy">Track confirmed paid referrals and milestone progress.</p>
        <a href="/dashboard#profile">Manage your profile</a>
      </header>
      {loading ? <DashboardLoader>Loading your dashboard…</DashboardLoader> : error || !data ? (
        <div role="alert" style={{ padding: 20, border: '1px solid #FCA5A5', borderRadius: 12, background: '#FEF2F2', color: '#991B1B', lineHeight: 1.5 }}>
          <strong>Ambassador Portal Unavailable:</strong> {errorMessage || 'Your ambassador session is unavailable. Sign in again or contact the event team if you think this is an error.'}
        </div>
      ) : <>
        <section className="dash-card ambassador-dashboard__referral">
          <div style={{ fontSize: 12, color: '#9A3412', fontWeight: 700 }}>Share your referral link</div>
          <code style={{ display: 'block', fontSize: 20, fontWeight: 800, margin: '6px 0 12px' }}>{data.referralCode}</code>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={copyLink} style={buttonStyle}>{copied ? 'Copied' : 'Copy link'}</button>
            <a href={buildWhatsAppShareUrl(data.referralLink)} target="_blank" rel="noopener noreferrer" style={{ ...buttonStyle, textDecoration: 'none', background: '#16A34A', color: '#FFFFFF', borderColor: '#16A34A' }}>Share on WhatsApp</a>
          </div>
          <div style={{ marginTop: 12, padding: 10, background: '#FFFFFF', borderRadius: 8, overflowWrap: 'anywhere', fontSize: 13 }}>{data.referralLink}</div>
          <p role="status">{data.paidCount} referred {data.paidCount === 1 ? 'team has' : 'teams have'} completed payment. Referrals count once payment is confirmed.</p>
        </section>

        <section className="ambassador-dashboard__metrics">
          <Metric label="Category rank" value={data.rank ? `#${data.rank}` : '—'} />
          <Metric label="Contest ends" value={data.contestEndAt ? new Date(data.contestEndAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set'} />
        </section>

        <section className="dash-card ambassador-dashboard__milestones">
          <h2 style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 19, margin: '0 0 14px' }}>Milestones</h2>
          {data.nextMilestone ? <p style={{ margin: '0 0 14px', color: '#475569' }}>Next: <strong>{data.nextMilestone.threshold} squads</strong> · {data.nextMilestone.squadsAway} more to go{data.nextMilestone.reward_label ? ` · ${data.nextMilestone.reward_label}` : ''}</p> : <p style={{ margin: '0 0 14px', color: '#047857' }}>All configured milestones reached.</p>}
          <div style={{ display: 'grid', gap: 8 }}>
            {data.milestones.map((milestone) => <div key={milestone.threshold} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: 11, borderRadius: 8, background: milestone.reached ? '#ECFDF5' : '#F8FAFC', border: `1px solid ${milestone.reached ? '#A7F3D0' : '#E2E8F0'}` }}>
              <span><strong>{milestone.threshold}</strong> confirmed squads{milestone.reward_label ? ` · ${milestone.reward_label}` : ''}</span>
              <span style={{ fontWeight: 700, color: milestone.reached ? '#047857' : '#64748B' }}>{milestone.reached ? 'Reached' : 'In progress'}</span>
            </div>)}
          </div>
        </section>
      </>}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="dash-card ambassador-dashboard__metric"><div>{value}</div><span>{label}</span></div>;
}

const buttonStyle: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '9px 13px', border: '1px solid #CBD5E1', borderRadius: 8, background: '#FFFFFF', color: '#0F172A', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
