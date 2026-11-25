import { useSyncExternalStore } from 'react';

function subscribeToAdminHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getDashboardHash() {
  return window.location.hash;
}

export function useDashboardHash() {
  return useSyncExternalStore(subscribeToAdminHash, getDashboardHash, () => '');
}
