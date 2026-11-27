import { createClient } from '@supabase/supabase-js';
import { escapeEmailHtml } from './event-email-template.ts';
import { ReminderService } from './reminder-service.ts';

export function broadcastDatabase(env: Record<string, string>) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Broadcasts require a connected database.');
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function processBroadcastEmails(env: Record<string, string>) {
  const db = broadcastDatabase(env);
  const edition = env.EDITION_SLUG || '2026';
  const { data, error } = await db.rpc('claim_targeted_broadcast_emails', { p_edition: edition });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const mail = new ReminderService(env);

  for (const job of data ?? []) {
    const result = await mail.sendEmail({
      to: job.email,
      subject: job.title,
      text: job.link ? `${job.message}\n\n${job.link}` : job.message,
      html: `<p>${escapeEmailHtml(job.message).replace(/\r?\n/g, '<br>')}</p>${
        job.link ? `<p><a href="${escapeEmailHtml(job.link)}">Open link</a></p>` : ''
      }`,
      templateType: 'targeted_broadcast',
      metadata: { broadcastId: job.broadcast_id },
    }).catch(() => null);
    const status = !result ? 'unknown' : result.id === 'simulated-id' ? 'simulated' : result.success ? 'accepted' : 'failed';
    const { error: updateError } = await db.from('targeted_broadcast_email')
      .update({ status })
      .eq('broadcast_id', job.broadcast_id).eq('email', job.email)
      .eq('status', 'sending').eq('claimed_at', job.claimed_at);
    if (updateError) console.error('[Broadcasts] Could not record email result', updateError.code);
  }
}
