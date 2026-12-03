import { createClient } from '@supabase/supabase-js';
import { ReminderService } from './reminder-service.ts';
import { buildConfiguredEmail, emailTemplateDefaults, loadEmailTemplateOverrides } from './email-templates.ts';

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
  const savedBroadcast = (await loadEmailTemplateOverrides(env, edition)).get('targeted_broadcast');
  const broadcastTemplate = { ...emailTemplateDefaults.find(template => template.id === 'targeted_broadcast')!, ...(savedBroadcast || {}) };

  for (const job of data ?? []) {
    const content = buildConfiguredEmail(broadcastTemplate, {
      event_name: env.EVENT_NAME || `VAYUTHON ${edition}`,
      title: job.title,
      message: job.message,
      action_url: job.link || '',
    }, job.link ? { url: job.link, label: 'Open link' } : undefined);
    const result = await mail.sendEmail({
      to: job.email,
      subject: content.subject,
      text: content.text,
      html: content.html,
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
