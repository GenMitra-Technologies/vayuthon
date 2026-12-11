import ListPagination, { useListPagination } from '../../../ListPagination';
import DashboardLoader from '../../DashboardLoader';
import { useCallback, useEffect, useState } from 'react';

interface AssignmentMatrix {
  round?: { kind: string; min_reviews: number };
  matrix: {
    teamId: string;
    teamName: string;
    tableNumber: string | null;
    domainTags: string[];
    completedCount: number;
    isReady: boolean;
    assignedJudges: {
      judgeId: string;
      judgeName: string;
      isExpertMatch: boolean;
      matchedDomains: string[];
      evaluationStatus: string;
    }[];
  }[];
}

export default function AdminJudgeAssignments({ apiBase, token, squadId }: { apiBase: string; token: string; squadId: string | null }) {
  const [data, setData] = useState<AssignmentMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string }>();

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${apiBase}/api/admin/judging/matrix`, {
        signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.matrix)) throw new Error(result.error || 'Unable to load judge assignments.');
      if (!signal?.aborted) setData(result);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : 'Unable to load judge assignments.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const autoAssign = async () => {
    if (assigning || loading || loadError) return;
    setAssigning(true);
    setNotice(undefined);
    try {
      const response = await fetch(`${apiBase}/api/admin/judging/auto-assign`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ minJudgesPerSquad: 2, allowGeneralistFallback: true }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to auto-assign judges.');
      setNotice({ error: false, text: `Judge slots assigned: ${result.newAssignmentsCount}.` });
      await load();
    } catch (error) {
      setNotice({ error: true, text: error instanceof Error ? error.message : 'Unable to auto-assign judges.' });
    } finally {
      setAssigning(false);
    }
  };

  const rows = (data?.matrix ?? []).filter((row) => !squadId || row.teamId === squadId);
  const pages = useListPagination(rows, squadId ?? '');

  return (
    <section className="dashboard-panel" aria-labelledby="judge-assignments-title">
      <div className="admin-workspace-toolbar">
        <h3 className="dashboard-panel-title" id="judge-assignments-title">Judge assignments</h3>
        <div className="dashboard-card-actions">
          {squadId && <a className="btn-builder-white" href="#admin/deliberation?tab=assignments">All squads</a>}
          <button className="btn-builder-white" type="button" disabled={loading || assigning} onClick={() => void load()}>
            {loadError ? 'Try again' : 'Refresh assignments'}
          </button>
          {!squadId && data?.round?.kind !== 'final' && (
            <button className="btn-builder-orange" type="button" disabled={loading || assigning || !!loadError} onClick={() => void autoAssign()}>
              {assigning ? 'Assigning…' : 'Auto-assign floor judges'}
            </button>
          )}
        </div>
      </div>
      {data?.round?.kind === 'final' && <p className="dashboard-panel-copy">Final-round assignments come from the shared finalist panel. Manage that panel in the jury workflow.</p>}
      {loading && <DashboardLoader>Loading judge assignments…</DashboardLoader>}
      {loadError && <p role="alert">{loadError}</p>}
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {!loading && !loadError && (
        <div className="dashboard-list">
          <ListPagination label="Judge assignments" pagination={pages} disabled={assigning} />
          {pages.items.map((row) => (
            <article key={row.teamId} className="dashboard-list-card">
              <div className="dashboard-list-card-copy">
                <strong>{row.teamName}</strong>
                <span>Table {row.tableNumber || 'unassigned'}{row.domainTags.length > 0 ? ` · ${row.domainTags.join(', ')}` : ''}</span>
                <span>{row.completedCount} of {data?.round?.min_reviews ?? 2} reviews · {row.isReady ? 'Complete' : 'Pending'}</span>
              </div>
              {row.assignedJudges.length > 0 ? (
                <ul>
                  {row.assignedJudges.map((judge) => (
                    <li key={judge.judgeId}>
                      {judge.judgeName} · {judge.isExpertMatch ? `Expert: ${judge.matchedDomains.join(', ')}` : 'Generalist'} · {judge.evaluationStatus}
                    </li>
                  ))}
                </ul>
              ) : <p>No judges assigned yet.</p>}
            </article>
          ))}
          {rows.length === 0 && <p className="dashboard-empty">{squadId ? 'This squad is outside the current assignment matrix.' : 'No squads in the current assignment matrix.'}</p>}
        </div>
      )}
    </section>
  );
}
