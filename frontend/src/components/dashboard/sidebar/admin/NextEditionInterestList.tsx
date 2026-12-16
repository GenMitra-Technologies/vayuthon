import { useEffect, useState } from 'react';

type Entry = { email: string; mobileNumber: string | null; joinedAt: string; afterEdition: string };
type Page = { entries: Entry[]; hasMore: boolean };
const timestamp = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

export default function NextEditionInterestList({ apiBase, token }: { apiBase: string; token: string }) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Page | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setFailed(false);
    fetch(apiBase + '/api/admin/next-edition-interest?page=' + page, {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    }).then(async response => {
      const data = await response.json();
      if (!response.ok || data?.success !== true || !Array.isArray(data.entries) || typeof data.hasMore !== 'boolean') {
        throw new Error('Unexpected interest list response');
      }
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [apiBase, token, page, attempt]);

  return <div>
    <div className="registration-follow-up-list-heading">
      <div><h2>Next-edition interest</h2><p>Contact opt-ins, not squad registrations or current waitlist entries. Contact details are self-reported and unverified.</p></div>
      <button className="btn-builder-white" type="button" onClick={() => setAttempt(value => value + 1)}>Refresh interest list</button>
    </div>
    {failed ? <p role="alert">Couldn’t load next-edition interest. Refresh to try again.</p>
      : !result ? <p role="status">Loading next-edition interest…</p>
      : result.entries.length === 0 ? <p>No interest entries on this page.</p>
      : <ul className="dashboard-list" aria-label="Next-edition contact opt-ins" style={{ padding: 0 }}>
        {result.entries.map(entry => <li className="dashboard-list-card" key={entry.afterEdition + ':' + entry.email}>
          <div className="dashboard-list-card-copy">
            <strong style={{ overflowWrap: 'anywhere' }}>{entry.email}</strong>
            <div>Mobile: {entry.mobileNumber || 'Not provided'}</div>
            <div>Edition after {entry.afterEdition}</div>
            <div>{Number.isFinite(Date.parse(entry.joinedAt)) ? timestamp.format(new Date(entry.joinedAt)) + ' IST' : 'Date unavailable'}</div>
          </div>
        </li>)}
      </ul>}
    {(page > 1 || result?.hasMore) && <nav aria-label="Interest list pages" className="registration-bulk-toolbar-actions">
      <button className="btn-builder-white" type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span>Page {page}</span>
      <button className="btn-builder-white" type="button" disabled={!result?.hasMore || page >= 10_000} onClick={() => setPage(value => value + 1)}>Next</button>
    </nav>}
  </div>;
}
