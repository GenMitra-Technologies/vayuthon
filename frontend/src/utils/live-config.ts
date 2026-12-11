import { parseEventConfig, type EventConfigResponse } from './runtime-config';

type Listener = (data?: EventConfigResponse) => void;

const listeners = new Set<Listener>();
let snapshot: EventConfigResponse | undefined;
let started = false;
let inFlight = false;
let lastAttempt = -Infinity;
const configRefreshMs = 20_000;

export function subscribeToLiveConfig(apiBase: string, listener: Listener) {
  listeners.add(listener);
  listener(snapshot);
  if (started) return;
  started = true;

  const refresh = async () => {
    const now = performance.now();
    if (document.hidden || inFlight || now - lastAttempt < configRefreshMs) return;
    lastAttempt = now;
    inFlight = true;
    try {
      const response = await fetch(`${apiBase.replace(/\/+$/, '')}/api/config`, {
        cache: 'no-cache',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return;
      const data = parseEventConfig(await response.json());
      if (!data) return;
      snapshot = data;
      listeners.forEach((notify) => notify(snapshot));
    } catch {
      // Subscribers keep the last valid snapshot through transient failures.
    } finally {
      inFlight = false;
    }
  };

  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.setInterval(refresh, 5_000);
  void refresh();
}
