import { useEffect, useRef, useState } from 'react';
import './reviewer-workspace.css';

type Project = { id: string; team_name: string; problem_statement_title: string; solution_medium: string };
type Note = { summary: string; revision: number; problemStatement: string; updatedAt: string };
type Detail = { project: Project; note: Note | null };
type Projects = { projects: Project[]; total: number; pageSize: number };
type PageState<T> = { data?: T; loading: boolean; error?: string };
const trackNames: Record<string, string> = { software: 'Software', hardware: 'Hardware', hybrid: 'Hybrid (Software + Hardware)', deeptech_other: 'Other' };
const labelTrack = (track: string) => trackNames[track] || 'Not specified';

export function ReviewerWorkspace({ apiBase, token }: { apiBase: string; token: string }) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [list, setList] = useState<PageState<Projects>>({ loading: true });
  const [item, setItem] = useState<PageState<Detail>>({ loading: true });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<{ type: 'saved' | 'error'; text: string }>();
  const [focusResults, setFocusResults] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const draft = selected ? drafts[selected] ?? item.data?.note?.summary ?? '' : '';
  const endpoint = `${apiBase}/api/reviewer/projects`;
  const reload = () => setRetry(n => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    const headers = { Authorization: `Bearer ${token}` };
    if (selected) setItem({ loading: true });
    else setList({ loading: true });
    fetch(selected ? `${endpoint}/${selected}` : `${endpoint}?${new URLSearchParams({ page: String(page), search })}`, { headers, signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load projects.');
        if (controller.signal.aborted) return;
        if (selected) setItem({ loading: false, data: result });
        else setList({ loading: false, data: result });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        const failure = { loading: false, error: error instanceof Error ? error.message : 'Could not load projects.' };
        if (selected) setItem(failure);
        else setList(failure);
      });
    return () => controller.abort();
  }, [endpoint, page, retry, search, selected, token]);

  useEffect(() => {
    if (focusResults && (selected ? item.data : list.data)) {
      heading.current?.focus();
      setFocusResults(false);
    }
  }, [focusResults, item.data, list.data, selected]);

  async function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !item.data || saving || conflict || !draft.trim() || (draft.trim() === item.data.note?.summary && item.data.note?.problemStatement === item.data.project.problem_statement_title)) return;
    setSaving(true);
    setNotice(undefined);
    try {
      const response = await fetch(`${endpoint}/${selected}/research`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: draft, problemStatement: item.data.project.problem_statement_title,
          revision: item.data.note?.revision ?? 0,
        }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.note?.summary !== 'string') {
        if (response.status === 409) setConflict(true);
        throw new Error(result.error || 'Could not confirm the save. Your draft is still here.');
      }
      setItem(current => current.data ? { ...current, data: { ...current.data, note: result.note } } : current);
      setDrafts(current => {
        const next = { ...current };
        delete next[selected];
        return next;
      });
      setNotice({ type: 'saved', text: 'Research summary saved.' });
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Could not save your summary.' });
    } finally {
      setSaving(false);
    }
  }

  const jump = (id: string | null) => {
    setItem({ loading: true });
    setList({ loading: true });
    setNotice(undefined);
    setConflict(false);
    setSelected(id);
    setFocusResults(true);
  };

  if (!selected) return <section className="dash-card reviewer-card" aria-labelledby="reviewer-projects">
    <h2 id="reviewer-projects" tabIndex={-1} ref={heading} className="dash-panel-title">Squad research</h2>
    <p className="dash-subtitle">Choose a squad and research its problem statement. These are private prep notes for judging, not project reviews or scorecards.</p>
    <form className="reviewer-search" role="search" onSubmit={event => {
      event.preventDefault();
      const next = searchInput.trim();
      if (next === search && page === 1) return;
      setList({ loading: true });
      setPage(1);
      setSearch(next);
    }}>
      <label htmlFor="reviewer-search">Find a squad</label>
      <div className="reviewer-actions">
        <input id="reviewer-search" type="search" placeholder="Search by squad name" value={searchInput} maxLength={100} onChange={event => setSearchInput(event.target.value)} />
        <button type="submit" className="btn-builder-orange">Search</button>
        {search && <button type="button" className="btn-builder-white" onClick={() => {
          setList({ loading: true }); setSearchInput(''); setSearch(''); setPage(1);
        }}>Clear</button>}
      </div>
    </form>
    {list.loading && <p role="status">Loading squads…</p>}
    {list.error && <><p role="alert">{list.error}</p><button type="button" className="btn-builder-white" onClick={reload}>Retry</button></>}
    {list.data && <>
      {list.data.total === 0 && <p>{search ? 'No matching squads.' : 'No confirmed squads yet.'}</p>}
      <ul className="reviewer-project-list">
        {list.data.projects.map(project => <li key={project.id}>
          <button type="button" onClick={() => jump(project.id)}>
            <span><strong>{project.team_name}</strong><span>{project.problem_statement_title}</span></span>
            <span className="reviewer-track">{labelTrack(project.solution_medium)}</span>
          </button>
        </li>)}
      </ul>
      {list.data.total > list.data.pageSize && <nav className="reviewer-actions" aria-label="Project pages">
        <button type="button" className="btn-builder-white" disabled={page === 1} onClick={() => { setList({ loading: true }); setPage(page - 1); setFocusResults(true); }}>Previous</button>
        <span>Page {page} of {Math.ceil(list.data.total / list.data.pageSize)}</span>
        <button type="button" className="btn-builder-white" disabled={page * list.data.pageSize >= list.data.total} onClick={() => { setList({ loading: true }); setPage(page + 1); setFocusResults(true); }}>Next</button>
      </nav>}
    </>}
  </section>;

  const project = item.data?.project;
  const saved = item.data?.note;

  return <div className="reviewer-workspace">
    <button type="button" className="btn-builder-white reviewer-back" onClick={() => jump(null)} disabled={saving}>Back to squads</button>
    {item.loading && <p role="status">Loading problem statement…</p>}
    {item.error && <section className="dash-card"><p role="alert">{item.error}</p><button type="button" className="btn-builder-white" onClick={reload}>Retry</button></section>}
    {project && <>
      <section className="dash-card reviewer-card" aria-labelledby="review-project-heading">
        <h2 id="review-project-heading" tabIndex={-1} ref={heading} className="dash-panel-title">{project.team_name}</h2>
        <p><strong>Track:</strong> {labelTrack(project.solution_medium)}</p>
        <h3>Problem statement</h3>
        <p className="reviewer-prose">{project.problem_statement_title}</p>
      </section>
      <form className="dash-card reviewer-card" onSubmit={save}>
        <h2 className="dash-panel-title"><label htmlFor="research-summary">Research summary</label></h2>
        <p className="dash-subtitle" id="research-hint">Note the context, existing approaches, useful sources, and what to ask during the live demo. Only you can see this summary.</p>
        {saved && saved.problemStatement !== project.problem_statement_title && <p role="status">The problem statement changed since your last save. Review it before updating your summary.</p>}
        {saved && drafts[selected] !== undefined && saved.summary !== draft && <details><summary>View currently saved summary</summary><p className="reviewer-prose">{saved.summary}</p></details>}
        <textarea id="research-summary" aria-describedby="research-hint" value={draft} required rows={8}
          disabled={saving} maxLength={6000} onChange={event => {
            setDrafts(current => ({ ...current, [selected]: event.target.value }));
            if (!conflict) setNotice(undefined);
          }} />
        {notice && <p role={notice.type === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
        <div className="reviewer-actions">
          <button type="submit" className="btn-builder-orange" disabled={saving || conflict || !draft.trim() || (draft.trim() === saved?.summary && saved?.problemStatement === project.problem_statement_title)}>{saving ? 'Saving…' : 'Save research summary'}</button>
          {conflict && <button type="button" className="btn-builder-white" onClick={() => {
            setConflict(false);
            setNotice(undefined);
            setItem({ loading: true });
            reload();
          }}>Reload problem statement (keep draft)</button>}
        </div>
      </form>
    </>}
  </div>;
}
