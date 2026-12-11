import { useEffect, useState } from 'react';
import { SHOWCASE_ID_PATTERN, type PresentationSession, type ShowcaseDashboardSnapshot } from '../../../../shared/showcase-registration';
import { showcaseRequest } from './sidebar/admin/showcase-ui-utils';

export type DashboardPresentationTab = 'overview' | 'squads' | 'accounts' | 'payments';

export function dashboardPresentationTab(view: string, workstreams: boolean): DashboardPresentationTab | null {
  if (view === 'dashboard') return 'overview';
  if (view === 'squads' || view === 'payments') return view;
  return view === 'users' && !workstreams ? 'accounts' : null;
}

type Access = { state: 'checking' | 'presentation' | 'live'; dashboard: ShowcaseDashboardSnapshot | null };
const live: Access = { state: 'live', dashboard: null };
const checking: Access = { state: 'checking', dashboard: null };

export function useShowcaseDashboard(apiBase: string, token: string | null, scope: string | null, useOriginal: boolean): Access {
  const [session, setSession] = useState<{ token: string; scope: string; useOriginal: boolean; access: Access }>();
  useEffect(() => {
    if (!token || !scope) {
      setSession(undefined);
      return;
    }
    const identity = { token, scope, useOriginal };
    let alive = true;
    let controller: AbortController | null = null;
    let lastResult: Access | undefined;
    let lastAttempt = -Infinity;
    const check = async () => {
      const now = performance.now();
      if (document.visibilityState !== 'visible' || controller ||
        (lastResult?.state === 'live' && now - lastAttempt < 15_000)) return;
      lastAttempt = now;
      const request = new AbortController();
      controller = request;
      const timeout = window.setTimeout(() => request.abort(), 3_000);
      let access = live;
      let isCurrent = false;
      try {
        const path = '/api/showcase/presentation/' + (useOriginal ? 'dashboard-squads' : 'status');
        const data = await showcaseRequest<ShowcaseDashboardSnapshot | PresentationSession>({ apiBase, token }, path, { signal: request.signal });
        if ((data.mode === 'combined' || data.mode === 'showcase') && Number.isSafeInteger(data.revision)) {
          if (!useOriginal) access = { state: 'presentation', dashboard: null };
          else if ('records' in data && Array.isArray(data.records)
            && data.records.every(row => SHOWCASE_ID_PATTERN.test(row.id) && row.id === row.squadId && Array.isArray(row.members))) {
            access = { state: 'presentation', dashboard: data };
          }
        }
      } catch {
        // A missing, expired, or unauthorized session cannot show synthetic data.
      } finally {
        window.clearTimeout(timeout);
        if (controller === request) { controller = null; isCurrent = true; }
      }
      if (alive && isCurrent && document.visibilityState === 'visible') {
        lastResult = access;
        setSession(previous => previous?.token === token && previous.scope === scope &&
          previous.useOriginal === useOriginal && previous.access.state === access.state &&
          previous.access.dashboard?.revision === access.dashboard?.revision &&
          previous.access.dashboard?.mode === access.dashboard?.mode ? previous : { ...identity, access });
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check();
      else {
        // Hide synthetic data while backgrounded, but don't unmount the live dashboard.
        if (lastResult?.state !== 'live') {
          lastResult = undefined;
          setSession(undefined);
        }
        const running = controller;
        controller = null;
        running?.abort();
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 4_000);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      alive = false;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [apiBase, token, scope, useOriginal]);
  if (!scope || !token) return live;
  if (!session || session.scope !== scope || session.token !== token || session.useOriginal !== useOriginal) return checking;
  return session.access;
}
