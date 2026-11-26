import type { MiddlewareHandler } from 'hono';

interface RateLimiterOptions {
  limit: number;      // Maximum allowed requests in window
  windowSeconds: number; // Window size in seconds
}

// In-memory sliding window bucket for development/test environments
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Opportunistically clean up expired memory buckets during dev/test request execution.
 * Avoids setting timers in global scope which violates Cloudflare Worker runtime constraints.
 */
function cleanupExpiredBuckets(now: number) {
  if (memoryBuckets.size > 200) {
    for (const [key, bucket] of memoryBuckets.entries()) {
      if (now > bucket.resetAt) {
        memoryBuckets.delete(key);
      }
    }
  }
}

/**
 * Supported Rate Limiter Middleware:
 *
 * Cloudflare Edge Binding Behavior:
 * Uses Cloudflare's native `RATE_LIMITER` binding (declared under `ratelimits` in wrangler.jsonc).
 * Note: Cloudflare Rate Limiting bindings track and count requests per Cloudflare edge data center
 * location (PoP), not as a single atomic global counter across all data centers worldwide.
 * Under normal anycast routing, client requests from a given geographic area consistently route to the
 * same regional edge location, providing effective DDoS and endpoint abuse protection.
 *
 * In staging and production, the middleware fails closed (HTTP 500) if the edge binding is missing.
 * In local development and unit tests, it falls back to a deterministic in-memory sliding window counter.
 */
export function rateLimiter(options: RateLimiterOptions = { limit: 30, windowSeconds: 60 }): MiddlewareHandler {
  return async (c, next) => {
    const env = c.env ?? {};
    const environment = (env.ENVIRONMENT || 'development').toLowerCase();
    const isStagingOrProd = environment === 'staging' || environment === 'production';

    // Only trust the Cloudflare-provided client address on deployed Workers.
    const clientIp =
      c.req.header('cf-connecting-ip') ||
      (!isStagingOrProd && c.req.header('x-forwarded-for')?.split(',')[0]?.trim()) ||
      '127.0.0.1';

    const route = c.req.matchedRoutes.findLast(({ method }) => method !== 'ALL')?.path
      ?? c.req.routePath;
    const rateLimitKey = `${clientIp}:${route}`;
    const bindingName = options.limit === 60 && options.windowSeconds === 60
      ? 'RATE_LIMITER'
      : `RATE_LIMITER_${options.limit}_${options.windowSeconds}`;
    const cfRateLimiter = env[bindingName];

    // 2. In staging or production, fail closed if RATE_LIMITER binding is missing or malformed
    if (isStagingOrProd) {
      if (!cfRateLimiter || typeof cfRateLimiter.limit !== 'function') {
        console.error(`[RateLimiter] Missing or malformed RATE_LIMITER binding in ${environment} environment.`);
        return c.json(
          {
            success: false,
            error: 'Service temporarily unavailable. Security controls unconfigured.',
          },
          500
        );
      }
    }

    // 3. If Cloudflare native distributed Rate Limiting binding is available:
    if (cfRateLimiter && typeof cfRateLimiter.limit === 'function') {
      try {
        const { success } = await cfRateLimiter.limit({ key: rateLimitKey });
        if (!success) {
          c.header('Retry-After', options.windowSeconds.toString());
          return c.json(
            {
              success: false,
              error: 'Too many requests. Please slow down and try again later.',
            },
            429
          );
        }
        return next();
      } catch (err) {
        if (isStagingOrProd) {
          console.error(`[RateLimiter] Error executing RATE_LIMITER binding in ${environment}:`, err);
          return c.json(
            {
              success: false,
              error: 'Service temporarily unavailable. Rate limit check failed.',
            },
            500
          );
        }
        // In local/test/dev, fall through to in-memory fallback
      }
    }

    // In staging/production, execution must never reach in-memory fallback
    if (isStagingOrProd) {
      return c.json(
        {
          success: false,
          error: 'Service temporarily unavailable. Security controls unconfigured.',
        },
        500
      );
    }

    // 3. Local/Test deterministic sliding window counter
    const now = Date.now();
    cleanupExpiredBuckets(now);
    const memoryKey = `${bindingName}:${rateLimitKey}`;
    const existing = memoryBuckets.get(memoryKey);

    if (!existing || now > existing.resetAt) {
      memoryBuckets.set(memoryKey, {
        count: 1,
        resetAt: now + options.windowSeconds * 1000,
      });
      c.header('X-RateLimit-Limit', options.limit.toString());
      c.header('X-RateLimit-Remaining', (options.limit - 1).toString());
      return next();
    }

    if (existing.count >= options.limit) {
      const retryAfter = Math.ceil((existing.resetAt - now) / 1000);
      c.header('Retry-After', retryAfter.toString());
      c.header('X-RateLimit-Limit', options.limit.toString());
      c.header('X-RateLimit-Remaining', '0');
      return c.json(
        {
          success: false,
          error: 'Rate limit exceeded. Too many requests in this timeframe.',
          retryAfterSeconds: retryAfter,
        },
        429
      );
    }

    existing.count++;
    c.header('X-RateLimit-Limit', options.limit.toString());
    c.header('X-RateLimit-Remaining', (options.limit - existing.count).toString());
    return next();
  };
}
