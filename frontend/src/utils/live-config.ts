import { parseEventConfig, type EventConfigResponse } from './runtime-config';

type Listener = (data?: EventConfigResponse) => void;

const listeners = new Set<Listener>();
let snapshot: EventConfigResponse | undefined;
let started = false;
let inFlight = false;

export function subscribeToLiveConfig(apiBase: string, listener: Listener) {
  listeners.add(listener);
  listener(snapshot);
  if (started) return;
  started = true;

  const refresh = async () => {
    if (document.hidden || inFlight) return;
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
  window.setInterval(refresh, 20000);
  void refresh();
}
