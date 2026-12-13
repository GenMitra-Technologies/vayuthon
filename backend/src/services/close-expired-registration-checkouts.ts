import { createClient } from '@supabase/supabase-js';
import { CashfreeProvider } from './providers/cashfree.ts';
import { DatabaseService } from './supabase.ts';
import { readAllPages } from './paged-query.ts';

/** Backstop for Cashfree orders issued before the site started setting order expiry.
 * Provider remains authoritative; paid or in-flight transactions are never cancelled. */
export async function closeExpiredRegistrationCheckouts(env: Record<string, string>, now = Date.now()) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.CASHFREE_APP_ID || !env.CASHFREE_SECRET_KEY) return;
  const edition = env.EDITION_SLUG || '2026';
  const config = await new DatabaseService(env).getEventConfig(edition);
  const cutoff = Date.parse(config.registration_close_at ?? '');
  // Bound the cleanup to the day after close. Do not touch later operational collections.
  if (!Number.isFinite(cutoff) || now < cutoff || now - cutoff >= 24 * 60 * 60_000) return;
  const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const rows = await readAllPages<{ order_id: string }>(
    (from, to) => client.from('payments')
      .select('order_id, teams!inner(status,spot_registration_surcharge)', from === 0 ? { count: 'exact' } : undefined)
      .eq('edition_slug', edition).eq('provider', 'cashfree').eq('teams.status', 'pending_payment')
      .is('teams.spot_registration_surcharge', null).is('upgrade_for_plan', null).is('plan_change_retired_at', null)
      .in('status', ['created', 'processing', 'failed']).lt('created_at', new Date(cutoff).toISOString())
      .order('order_id').range(from, to), 'Cashfree signup checkouts',
  );
  const gateway = new CashfreeProvider(env);
  const result = { checked: rows.length, terminated: 0, pending: 0, errors: 0 };
  // A small worker pool limits simultaneous calls to Cashfree.
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(rows.length, 4) }, async () => {
    while (index < rows.length) {
      const { order_id: orderId } = rows[index++];
      if (!/^CF_[A-Za-z0-9_-]{5,61}$/.test(orderId)) continue;
      try {
        const order = await gateway.getOrder(orderId);
        if (!order) { result.errors++; continue; }
        if (order.orderId !== orderId) { result.errors++; continue; }
        if (order.status === 'TERMINATION_REQUESTED') { result.pending++; continue; }
        if (order.status !== 'ACTIVE') continue;
        if (!await gateway.hasOnlyClosedAttempts(orderId)) { result.pending++; continue; }
        const status = await gateway.terminateOrder(orderId);
        if (status === 'TERMINATED') result.terminated++;
        else if (status === 'TERMINATION_REQUESTED') result.pending++;
        else if (status !== 'PAID' && status !== 'EXPIRED') result.errors++;
      } catch {
        result.errors++;
      }
    }
  }));
  console.log('[Registration cutoff] Cashfree cleanup:', result);
  return result;
}
