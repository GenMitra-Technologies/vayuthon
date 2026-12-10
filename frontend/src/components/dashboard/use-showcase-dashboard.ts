import { useEffect, useState } from 'react';
import type { PresentationSession } from '../../../../shared/showcase-registration';
import { showcaseRequest } from './sidebar/admin/showcase-ui-utils';

export type DashboardPresentationTab = 'overview' | 'squads' | 'accounts' | 'payments';

export function dashboardPresentationTab(view: string, workstreams: boolean): DashboardPresentationTab | null {
  if (view === 'dashboard') return 'overview';
  if (view === 'squads' || view === 'payments') return view;
  return view === 'users' && !workstreams ? 'accounts' : null;
}

export function useShowcaseDashboard(apiBase: string, token: string | null, scope: string | null) {
  const [session, setSession] = useState<{ token: string; scope: string; presenting: boolean }>();
  useEffect(() => {
    if (!token || !scope) {
      setSession(undefined);
      return;
    }
    const identity = { token, scope };
    let alive = true;
    let controller: AbortController | null = null;
    const check = async () => {
      if (document.visibilityState !== 'visible' || controller) return;
      const request = new AbortController();
      controller = request;
      const timeout = window.setTimeout(() => request.abort(), 3_000);
      let presenting = false;
      try {
        const data = await showcaseRequest<PresentationSession>({ apiBase, token }, '/api/showcase/presentation/status', { signal: request.signal });
        presenting = (data.mode === 'combined' || data.mode === 'showcase') && Number.isSafeInteger(data.revision);
      } catch {
        // A missing, expired, or unauthorized session cannot show synthetic data.
      } finally {
        window.clearTimeout(timeout);
        if (controller === request) controller = null;
      }
      if (alive) setSession(previous => previous?.token === token && previous.scope === scope &&
        previous.presenting === presenting ? previous : { ...identity, presenting });
    };
    void check();
    const timer = window.setInterval(() => void check(), 4_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [apiBase, token, scope]);
  if (!scope || !token) return 'live';
  if (!session || session.scope !== scope || session.token !== token) return 'checking';
  return session.presenting ? 'presentation' : 'live';
}
