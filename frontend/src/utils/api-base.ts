const productionApi = 'https://vayuthonapi.genmitra.com';
const stagingApi = 'https://vayuthon-v2-api-staging.genmitratechnologies.workers.dev';

export function resolveApiBase(override?: string): string {
  const browser = typeof window === 'undefined' ? undefined : window as Window & { PUBLIC_API_URL?: string };
  const hostname = browser?.location.hostname ?? '';
  let fallback = productionApi;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    fallback = `http://${hostname}:8787`;
  } else if (hostname.includes('staging') || hostname.endsWith('.pages.dev')) {
    fallback = stagingApi;
  }

  return (override || browser?.PUBLIC_API_URL || import.meta.env.PUBLIC_API_URL || fallback).replace(/\/+$/, '');
}
