import CollegePageHeader from './CollegePageHeader';
import { resolveApiBase } from '../../utils/api-base';
import CollegePagination from './CollegePagination';
import { useEffect, useState } from 'react';
import type { PartnerWallCollege } from './LeaderboardView';
import './spotlight.css';

export default function PartnerCollegeDirectory() {
  const [colleges, setColleges] = useState<PartnerWallCollege[]>([]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const api = resolveApiBase();
    setStatus('loading');
    let disposed = false;
    (async () => {
      try {
        let response: Response;
        try {
          response = await fetch(`${api}/api/colleges/partner-wall`, { signal: controller.signal });
          if (!response.ok) throw new Error('Request failed');
        } catch (error) {
          if (controller.signal.aborted) throw error;
          try {
            response = await fetch(`${api}/api/leaderboard?scope=overall`, { signal: controller.signal });
            if (!response.ok) throw new Error('Request failed');
          } catch (innerError) {
            if (controller.signal.aborted) throw innerError;
            response = await fetch('/api/colleges/partner-wall', { signal: controller.signal });
          }
        }
        if (!response.ok) throw new Error('Request failed');
        const data = await response.json();
        const list = Array.isArray(data.colleges)
          ? data.colleges
          : Array.isArray(data.partnerWall)
            ? data.partnerWall
            : Array.isArray(data.rankings)
              ? data.rankings.map((row: any) => ({
                  id: row.college_id ?? row.collegeId,
                  name: row.college_name ?? row.collegeName,
                  city: row.city,
                  state: row.state,
                  logoUrl: row.logo_url ?? row.logoUrl,
                }))
              : [];
        if (!data.success) throw new Error('Invalid directory');
        if (controller.signal.aborted) return;
        setColleges([...list].sort((a, b) => a.name.localeCompare(b.name)));
        setStatus('ready');
      } catch { if (!disposed) setStatus('error'); }
      finally { clearTimeout(timeout); }
    })();
    return () => { disposed = true; controller.abort(); clearTimeout(timeout); };
  }, [attempt]);
  const search = query.trim().toLowerCase();
  const visible = colleges.filter(college => [college.name, college.city, college.state].some(value => value?.toLowerCase().includes(search)));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / 10)));
  const pageColleges = visible.slice((currentPage - 1) * 10, currentPage * 10);
  return <div className="college-directory">
    <CollegePageHeader
      current="/colleges/"
      title="Our Partner Colleges."
      description="The institutions bringing student builders together for VAYUTHON 2026."
    />
    <section className="directory-panel" aria-label="Partner college directory">
      <div className="directory-toolbar"><div><h2>College Directory</h2><p>{status === 'ready' ? `${colleges.length} approved ${colleges.length === 1 ? 'institution' : 'institutions'} · A–Z` : 'Approved partner institutions · A–Z'}</p></div><label><span className="sr-only">Search colleges by name, city or state</span><input type="search" placeholder="Search name, city or state…" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></label></div>
      {status === 'loading' ? <p className="directory-message" role="status">Loading partner colleges…</p> : status === 'error' ? <div className="directory-message" role="alert"><p>Could not load partner colleges. Please try again.</p><button className="btn-builder-white" onClick={() => setAttempt(value => value + 1)}>Try again</button></div> : <>
        <p className="directory-results" aria-live="polite">{search ? `${visible.length} matching ${visible.length === 1 ? 'college' : 'colleges'}` : 'Listed alphabetically. Every partner campus is recognized equally.'}</p>
        {visible.length ? <ul className="directory-list">{pageColleges.map(college => <li key={college.id}>
          <div className="directory-logo">
            {college.logoUrl && <img src={college.logoUrl} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = 'none'; const fallback = event.currentTarget.nextElementSibling as HTMLElement | null; if (fallback) fallback.hidden = false; }} />}
            <span aria-hidden="true" hidden={Boolean(college.logoUrl)}>{college.name.charAt(0)}</span>
          </div>
          <div className="directory-college"><span className="directory-tag">PARTNER CAMPUS</span><h3>{college.name}</h3><p>{[college.city, college.state].filter(Boolean).join(', ') || 'Location not provided'}</p></div>
          <a className="directory-join" href={`/dashboard?action=register&college=${encodeURIComponent(college.id)}&name=${encodeURIComponent(college.name)}`} aria-label={`Register with ${college.name}`}>Join Squad <span aria-hidden="true">↗</span></a>
        </li>)}</ul> : <p className="directory-message">{search ? 'No colleges match your search. Try another name or location.' : 'Partner colleges will appear here once approved.'}</p>}
        <CollegePagination page={currentPage} total={visible.length} onChange={setPage} />
      </>}
    </section>
    <aside className="directory-invite"><div><span className="directory-kicker">// BUILD WITH US</span><h2>Your campus belongs here.</h2><p>Join the partner programme for campus resources and faculty coordination.</p></div><a href="/partner-colleges/" className="btn-builder-orange">Onboard Your College →</a></aside>
  </div>;
}
