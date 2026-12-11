import ListPagination, { useListPagination } from '../../ListPagination';
import DashboardLoader from '../DashboardLoader';
import { useCallback, useEffect, useRef, useState } from 'react';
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

const summaryFields: Array<keyof Summary> = ['totalVisitors', 'paidVisitors', 'cashAmount', 'upiAmount', 'totalCollected'];
const validSummary = (value: Summary | null | undefined): value is Summary =>
  Boolean(value && summaryFields.every(key => Number.isFinite(value[key]) && value[key] >= 0));
const money = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export function VisitorReport({ apiBase, token, endpoint, view, admin = false }: {
  apiBase: string;
  token: string | null;
  endpoint: string;
  view: 'list' | 'collections';
  admin?: boolean;
}) {
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const collections = view === 'collections';
  const activeRead = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;
    setLoading(true);
    setError('');
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      if (!token) throw new Error('Sign in again to load visitor records.');
      const response = await fetch(`${apiBase}${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok || data?.success !== true) throw new Error(data?.error || 'Unable to load visitor records.');
      if (collections && !validSummary(data.summary)) throw new Error('Visitor collection totals are incomplete. Try again to refresh.');
      if (!collections && !Array.isArray(data.visitors)) throw new Error('The visitor register is incomplete. Try again to refresh.');
      if (activeRead.current === controller) {
        setVisitors(Array.isArray(data.visitors) ? data.visitors : []);
        setSummary(validSummary(data.summary) ? data.summary : null);
      }
    } catch (error) {
      if (activeRead.current === controller) {
        setError(controller.signal.aborted ? 'Visitor records took too long to load.'
          : error instanceof Error ? error.message : 'Unable to load visitor records.');
      }
    } finally {
      window.clearTimeout(timeout);
      if (activeRead.current === controller) {
        activeRead.current = null;
        setLoading(false);
      }
    }
  }, [apiBase, endpoint, token, collections]);

  useEffect(() => {
    void load();
    return () => { activeRead.current?.abort(); activeRead.current = null; };
  }, [load]);

  const pages = useListPagination(visitors, endpoint);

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
      {!loading && !error && (collections ? (summary &&
        <div className="visitor-stat-grid">
          <article><span>Total visitors</span><strong>{summary.totalVisitors}</strong><small>{summary.paidVisitors} paid admissions</small></article>
          <article><span>Cash collected</span><strong>{money(summary.cashAmount)}</strong><small>Physical cash at desk</small></article>
          <article><span>UPI collected</span><strong>{money(summary.upiAmount)}</strong><small>Verified UTR entries</small></article>
          <article className="visitor-stat-total"><span>Total collected</span><strong>{money(summary.totalCollected)}</strong><small>Cash + UPI visitor fees</small></article>
        </div>
      ) : visitors.length ? (<>
        <ListPagination label="Visitors" pagination={pages} />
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
            {pages.items.map((visitor) => (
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
                      <small>{Number.isFinite(visitor.fee) ? money(visitor.fee) : 'Amount unavailable'}{visitor.paymentMethod ? ` · ${visitor.paymentMethod.toUpperCase()}` : ''}</small>
                    </>
                  ) : <DashboardStatus>{visitor.paymentStatus === 'not_required' ? 'No fee required' : 'Payment status unavailable'}</DashboardStatus>}
                </td>
                <td>{visitor.paymentReference || '—'}</td>
                <td>{new Date(visitor.checkedInAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </DashboardTable>
      </>) : <p className="dashboard-empty">No visitors have been recorded yet.</p>)}
    </section>
  );
}

export const OnboarderVisitorList = (props: { apiBase: string; token: string | null }) => <VisitorReport {...props} endpoint="/api/onboarder/visitors" view="list" />;
export const OnboarderVisitorCollections = (props: { apiBase: string; token: string | null }) => <VisitorReport {...props} endpoint="/api/onboarder/visitors" view="collections" />;
