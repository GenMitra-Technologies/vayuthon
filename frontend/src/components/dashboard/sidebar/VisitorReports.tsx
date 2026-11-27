import DashboardLoader from '../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';
import DashboardStatus from '../DashboardStatus';
import DashboardTable from '../DashboardTable';

interface Visitor {
  id: string;
  publicId?: string;
  fullName: string;
  phone?: string;
  email?: string;
  organization?: string;
  purpose?: string;
  fee: number;
  paymentStatus: string;
  paymentMethod?: string;
  paymentReference?: string;
  checkedInAt: string;
}

interface Summary {
  totalVisitors: number;
  paidVisitors: number;
  cashAmount: number;
  upiAmount: number;
  totalCollected: number;
}

const emptySummary: Summary = { totalVisitors: 0, paidVisitors: 0, cashAmount: 0, upiAmount: 0, totalCollected: 0 };
const money = (amount: number) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

export function VisitorReport({ apiBase, token, endpoint, view, admin = false }: {
  apiBase: string;
  token: string | null;
  endpoint: string;
  view: 'list' | 'collections';
  admin?: boolean;
}) {
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [summary, setSummary] = useState<Summary>(emptySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const collections = view === 'collections';

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${apiBase}${endpoint}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Unable to load visitor records.');
      setVisitors(data.visitors || []);
      setSummary(data.summary || emptySummary);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to load visitor records.');
    } finally {
      setLoading(false);
    }
  }, [apiBase, endpoint, token]);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="dashboard-panel visitor-report">
      <div className="visitor-report-head">
        <div>
          {admin && <div className="dashboard-eyebrow">Admission audit</div>}
          <h1 className="dashboard-panel-title">{collections ? 'Visitor collections' : 'Visitor list'}</h1>
          <p className="dashboard-panel-copy">
            {collections ? 'Payment totals for visitor admissions collected at the onboarding desk.' : 'Visitor registrations, contacts, and payments recorded at the desk.'}
          </p>
        </div>
        <button className="btn-builder-white visitor-refresh" type="button" onClick={load} disabled={loading}>
          {error ? 'Try again' : 'Refresh'}
        </button>
      </div>
      {loading && <DashboardLoader>Loading visitor records…</DashboardLoader>}
      {error && <p className="visitor-error" role="alert">{error}</p>}
      {!loading && !error && (collections ? (
        <div className="visitor-stat-grid">
          <article><span>Total visitors</span><strong>{summary.totalVisitors}</strong><small>{summary.paidVisitors} paid admissions</small></article>
          <article><span>Cash collected</span><strong>{money(summary.cashAmount)}</strong><small>Physical cash at desk</small></article>
          <article><span>UPI collected</span><strong>{money(summary.upiAmount)}</strong><small>Verified UTR entries</small></article>
          <article className="visitor-stat-total"><span>Total collected</span><strong>{money(summary.totalCollected)}</strong><small>Cash + UPI visitor fees</small></article>
        </div>
      ) : visitors.length ? (
        <DashboardTable label="Visitor register" minWidth={840}>
          <thead>
            <tr>
              <th scope="col">Visitor</th>
              <th scope="col">Organisation</th>
              <th scope="col">Purpose</th>
              <th scope="col">Payment</th>
              <th scope="col">Reference</th>
              <th scope="col">Recorded</th>
            </tr>
          </thead>
          <tbody>
            {visitors.map((visitor) => (
              <tr key={visitor.id}>
                <td>
                  <strong>{visitor.fullName}</strong>
                  <small>{visitor.publicId || visitor.phone || visitor.email || 'No contact recorded'}</small>
                </td>
                <td>{visitor.organization || '—'}</td>
                <td>{visitor.purpose || '—'}</td>
                <td>
                  {visitor.paymentStatus === 'paid' ? (
                    <>
                      <DashboardStatus tone="success">Paid</DashboardStatus>
                      <small>{money(visitor.fee)}{visitor.paymentMethod ? ` · ${visitor.paymentMethod.toUpperCase()}` : ''}</small>
                    </>
                  ) : <DashboardStatus>No fee required</DashboardStatus>}
                </td>
                <td>{visitor.paymentReference || '—'}</td>
                <td>{new Date(visitor.checkedInAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </DashboardTable>
      ) : <p className="dashboard-empty">No visitors have been recorded yet.</p>)}
    </section>
  );
}

export const OnboarderVisitorList = (props: { apiBase: string; token: string | null }) => <VisitorReport {...props} endpoint="/api/onboarder/visitors" view="list" />;
export const OnboarderVisitorCollections = (props: { apiBase: string; token: string | null }) => <VisitorReport {...props} endpoint="/api/onboarder/visitors" view="collections" />;
