import { useState } from 'react';
import ListPagination, { useListPagination } from '../../../ListPagination';
import { formatEventTime } from '../../submission-window';

export interface PaidReferral {
  id: string;
  publicId: string | null;
  teamName: string;
  referralCode: string;
  referrerType: string | null;
  paidAt: string | null;
}

function sourceLabel(type: string | null) {
  if (type === 'squad') return 'Squad';
  if (type === 'student_ambassador') return 'Student ambassador';
  if (type === 'influencer') return 'Creator / influencer';
  return 'Other / not recorded';
}

export default function AdminReferralDetails({ rows, loading }: { rows?: PaidReferral[]; loading: boolean }) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = (rows ?? []).filter(row =>
    [row.teamName, row.publicId, row.referralCode, sourceLabel(row.referrerType)].some(value => value?.toLowerCase().includes(search)));
  const pages = useListPagination(matches, search);

  return (
    <section className="admin-referral-details" aria-labelledby="paid-referral-details-title">
      <header>
        <div>
          <h3 id="paid-referral-details-title">Paid referral details</h3>
          <p>Eligible paid squads and the referral codes they used.</p>
        </div>
        {!!rows?.length && <input className="dashboard-control" type="search" aria-label="Search referred squads"
          placeholder="Squad name, ID or referral code" value={query} onChange={event => setQuery(event.target.value)} />}
      </header>
      {!rows ? <p role="status">{loading ? 'Loading paid referrals…' : 'Paid referral details are unavailable.'}</p>
        : !rows.length ? <p>No squads have qualified as paid referrals.</p>
        : !matches.length ? <p>No paid referrals match your search.</p>
        : <>
          <ul className="admin-referral-detail-list" aria-label="Paid referred squads">
            {pages.items.map(row => (
              <li key={row.id}>
                <div><strong>{row.teamName}</strong>{row.publicId && <small>{row.publicId}</small>}</div>
                <div><small>{sourceLabel(row.referrerType)}</small><code>{row.referralCode}</code></div>
                <div><small>Paid at</small><span>{row.paidAt ? formatEventTime(row.paidAt) : 'Not recorded'}</span></div>
              </li>
            ))}
          </ul>
          <ListPagination label="Paid referrals" pagination={pages} />
        </>}
    </section>
  );
}
