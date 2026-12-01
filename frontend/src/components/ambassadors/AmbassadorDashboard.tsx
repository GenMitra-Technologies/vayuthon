import DashboardLoader from '../dashboard/DashboardLoader';
import { resolveApiBase } from '../../utils/api-base';
import React, { useEffect, useState } from 'react';
import { buildWhatsAppShareUrl } from '../../../../shared/referrals';

interface DashboardData {
  referralCode: string;
  referralLink: string;
  paidCount: number;
  squadProgress: Array<{ id: string; teamName: string; status: 'paid' | 'pending'; paidAt?: string }>;
  rank: number | null;
  category: 'student_ambassador' | 'influencer';
  milestones: Array<{ threshold: number; reward_label: string; reached: boolean }>;
  nextMilestone: { threshold: number; reward_label: string; squadsAway: number } | null;
  contestEndAt: string | null;
}

export default function AmbassadorDashboard({ token, page = 'referrals' }: { token: string; page?: 'referrals' | 'milestones' }) {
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

  if (loading) return <div className="ambassador-dashboard"><DashboardLoader>Loading your dashboard…</DashboardLoader></div>;
  if (error || !data) return (
    <div className="ambassador-dashboard">
      <div className="ambassador-dashboard__error" role="alert">
        <strong>Ambassador Portal Unavailable:</strong> {errorMessage || 'Your ambassador session is unavailable. Sign in again or contact the event team if you think this is an error.'}
      </div>
    </div>
  );

  return (
    <div className="ambassador-dashboard">
      <header className="ambassador-dashboard__header">
        <div className="dashboard-eyebrow">// CAMPUS AMBASSADOR</div>
        <h1 className="dash-panel-title">{page === 'milestones' ? 'Milestone progress' : 'Your referral dashboard'}</h1>
        <p className="dash-panel-copy">{page === 'milestones' ? 'Track your confirmed squads and ambassador rewards.' : 'Track confirmed paid referrals and share your referral link.'}</p>
      </header>
      {page === 'referrals' ? <>
        <section className="dash-card ambassador-dashboard__referral">
          <div className="ambassador-dashboard__section-label">Share your referral link</div>
          <code className="ambassador-dashboard__code">{data.referralCode}</code>
          <div className="ambassador-dashboard__actions">
            <button type="button" className="btn-builder-white" onClick={copyLink}>{copied ? 'Copied' : 'Copy link'}</button>
            <a className="ambassador-dashboard__whatsapp" href={buildWhatsAppShareUrl(data.referralLink)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
          </div>
          <div className="ambassador-dashboard__link">{data.referralLink}</div>
          <p role="status">{data.paidCount} referred {data.paidCount === 1 ? 'team has' : 'teams have'} completed payment. Referrals count once payment is confirmed.</p>
        </section>

        <section className="ambassador-dashboard__metrics">
          <Metric label="Category rank" value={data.rank ? `#${data.rank}` : '—'} />
          <Metric label="Contest ends" value={data.contestEndAt ? new Date(data.contestEndAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set'} />
        </section>

      </> : null}
      {page === 'milestones' && <section className="dash-card ambassador-dashboard__milestones">
          <h2>Milestones</h2>
          {data.nextMilestone ? <p className="ambassador-dashboard__next">Next: <strong>{data.nextMilestone.threshold} squads</strong> · {data.nextMilestone.squadsAway} more to go{data.nextMilestone.reward_label ? ` · ${data.nextMilestone.reward_label}` : ''}</p> : <p className="ambassador-dashboard__next ambassador-dashboard__next--complete">All configured milestones reached.</p>}
          <div className="ambassador-journey-scroll">
            <ol className="ambassador-journey" aria-label="Ambassador squad milestones">
              {data.milestones.map((milestone, index) => <React.Fragment key={milestone.threshold}>
                <li className={`ambassador-journey__step${milestone.reached ? ' is-reached' : ''}`}>
                  <span className="ambassador-journey__circle">{index + 1}</span>
                  <strong className="ambassador-journey__label">{milestone.threshold} squads</strong>
                  {milestone.reward_label && <span className="ambassador-journey__reward">{milestone.reward_label}</span>}
                  <span className={`ambassador-journey__badge${milestone.reached ? ' is-reached' : ''}`}>
                    {milestone.reached ? 'Reached' : `${Math.max(0, milestone.threshold - data.paidCount)} to go`}
                  </span>
                </li>
                {index < data.milestones.length - 1 && <li className={`ambassador-journey__line${milestone.reached ? ' is-active' : ''}`} aria-hidden="true" />}
              </React.Fragment>)}
            </ol>
          </div>
        <div className="ambassador-dashboard__squad-progress">
          <div className="ambassador-dashboard__progress-heading">
            <h2>Referred squad progress</h2>
            <span>{data.paidCount} of {data.squadProgress.length} paid</span>
          </div>
          {data.squadProgress.length ? <div className="ambassador-dashboard__squad-list">
            {data.squadProgress.map((squad) => <article className="ambassador-dashboard__squad-row" key={squad.id}>
              <span className="ambassador-dashboard__squad-name">{squad.teamName}</span>
              <span className={`ambassador-dashboard__squad-status${squad.status === 'paid' ? ' is-paid' : ''}`}>
                <span aria-hidden="true" />{squad.status === 'paid' ? 'Payment confirmed' : 'Payment pending'}
              </span>
            </article>)}
          </div> : <p className="ambassador-dashboard__empty-progress">No squads have registered with your referral link yet.</p>}
        </div>
        </section>}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="dash-card ambassador-dashboard__metric"><div>{value}</div><span>{label}</span></div>;
}
