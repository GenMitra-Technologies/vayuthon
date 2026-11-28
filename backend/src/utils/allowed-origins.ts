export function isAllowedOrigin(origin: string | undefined, env: { PUBLIC_SITE_URL?: string; API_BASE_URL?: string; ALLOWED_ORIGINS?: string; ENVIRONMENT?: string }): boolean {
  if (!origin) return false;
  const cleanOrigin = origin.trim().replace(/\/+$/, '');

  const allowed = new Set<string>();

  if (env.PUBLIC_SITE_URL) allowed.add(env.PUBLIC_SITE_URL.trim().replace(/\/+$/, ''));
  if (env.API_BASE_URL) allowed.add(env.API_BASE_URL.trim().replace(/\/+$/, ''));
  if (env.ALLOWED_ORIGINS) {
    env.ALLOWED_ORIGINS.split(',').forEach((o: string) => allowed.add(o.trim().replace(/\/+$/, '')));
  }

  // Canonical production and staging domains
  allowed.add('https://vayuthon.genmitra.com');
  allowed.add('https://vayuthonapi.genmitra.com');
  allowed.add('https://vayuthon-v2-staging.pages.dev');

  // Allow staging Pages preview deployments in staging
  const environment = (env.ENVIRONMENT || 'development').toLowerCase();
  if (environment === 'staging' && cleanOrigin.endsWith('.vayuthon-v2-staging.pages.dev')) {
    return true;
  }

  // Allow localhost in non-production environments
  if (environment !== 'production') {
    allowed.add('http://localhost:4321');
    allowed.add('http://127.0.0.1:4321');
    allowed.add('http://localhost:3000');
    allowed.add('http://localhost:8787');
  }

  return allowed.has(cleanOrigin);
}
