import { createClient } from '@supabase/supabase-js';
import { escapeEmailHtml, renderEventEmail } from './event-email-template.ts';
import { ReminderService } from './reminder-service.ts';

export function broadcastDatabase(env: Record<string, string>) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Broadcasts require a connected database.');
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

type BroadcastEmailJob = { broadcast_id: string; email: string; title: string; message: string; link: string | null; claimed_at: string };

function safeEmailActionUrl(value: string | null): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href;
  } catch {
    // A missing or invalid historical link should not prevent the email.
  }
}

export async function processBroadcastEmails(env: Record<string, string>) {
  const db = broadcastDatabase(env);
  const edition = env.EDITION_SLUG || '2026';
  const { data, error } = await db.rpc('claim_targeted_broadcast_emails', { p_edition: edition });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const jobs: BroadcastEmailJob[] = data ?? [];
  if (!jobs.length) return;
  const update = async (job: typeof jobs[number], status: string) => {
    const { error } = await db.from('targeted_broadcast_email').update({ status })
      .eq('broadcast_id', job.broadcast_id).eq('email', job.email)
      .eq('status', 'sending').eq('claimed_at', job.claimed_at);
    if (error) console.error('[Broadcasts] Could not record email result', error.code);
  };

  // Determine which jobs are pending-squad emails, then recheck eligibility at
  // dispatch. If the read fails no mail has been attempted; restore the claim.
  const broadcastIds = [...new Set(jobs.map(job => job.broadcast_id))];
  const { data: broadcasts, error: broadcastsError } = await db.from('targeted_broadcasts')
    .select('id, audience').in('id', broadcastIds);
  if (broadcastsError || !broadcasts || broadcasts.length !== broadcastIds.length) {
    for (const job of jobs) await update(job, 'pending');
    throw new Error('Could not verify the claimed broadcast batch.');
  }
  const pendingSquadIds = new Set(broadcasts.filter(item => item.audience?.kind === 'pending_squad').map(item => item.id));
  const pendingSquadJobs = jobs.filter(job => pendingSquadIds.has(job.broadcast_id));
  let eligibleEmails: Set<string> | undefined;
  if (pendingSquadJobs.length) {
    const { data: eligible, error: eligibilityError } = await db.rpc('pending_squad_follow_up_recipients', {
      p_edition: edition, p_ids: null, p_emails: pendingSquadJobs.map(job => job.email),
    });
    if (eligibilityError || !Array.isArray(eligible)) {
      for (const job of pendingSquadJobs) await update(job, 'pending');
    } else {
      eligibleEmails = new Set(eligible.map((row: { email: string }) => row.email));
    }
  }

  const mail = new ReminderService(env);

  for (const job of jobs) {
    const pendingSquad = pendingSquadIds.has(job.broadcast_id);
    if (pendingSquad && !eligibleEmails) continue;
    if (pendingSquad && !eligibleEmails?.has(job.email)) {
      await update(job, 'skipped');
      continue;
    }
    // Keep the approved subject/body from the queue and use the same branded
    // HTML as the rest of the event's email. Never interpolate unescaped copy.
    const link = safeEmailActionUrl(job.link);
    const body = job.message.split(/\r?\n[ \t]*\r?\n/).map(paragraph =>
      '<p>' + escapeEmailHtml(paragraph).replace(/\r?\n/g, '<br>') + '</p>',
    ).join('');
    const result = await mail.sendEmail({
      to: job.email,
      subject: job.title,
      text: link ? `${job.message}\n\n${link}` : job.message,
      html: renderEventEmail({
        subject: job.title,
        label: pendingSquad ? 'Registration follow-up' : 'Event update',
        heading: pendingSquad ? 'Find or create your VAYUTHON squad' : job.title,
        body,
        action: link ? { url: link, label: pendingSquad ? 'Continue registration' : 'Open link' } : undefined,
      }),
      templateType: pendingSquad ? 'pending_squad_follow_up' : 'targeted_broadcast',
      metadata: { broadcastId: job.broadcast_id },
    }).catch(() => null);
    const status = !result ? 'unknown' : result.id === 'simulated-id' ? 'simulated' : result.success ? 'accepted' : 'failed';
    await update(job, status);
  }
}
