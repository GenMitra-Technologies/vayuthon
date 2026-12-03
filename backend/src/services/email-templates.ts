import { escapeEmailHtml, renderEventEmail } from './event-email-template.ts';
import { createClient } from '@supabase/supabase-js';

export type EmailTemplateId = 'team_edit_deadline' | 'accommodation_pending' | 'accommodation_approved' | 'accommodation_on_hold' | 'targeted_broadcast';

export interface EmailTemplateDefinition {
  id: EmailTemplateId;
  name: string;
  description: string;
  subject: string;
  heading: string;
  body: string;
  label: string;
  variables: string[];
}

export const emailTemplateDefaults: EmailTemplateDefinition[] = [
  { id: 'team_edit_deadline', name: 'Team edit deadline reminder', description: 'Sent when team edits are about to close.', subject: 'Team edits close soon · {{event_name}}', heading: 'Team edits close soon', body: '{{detail}}', label: 'Squad management', variables: ['event_name', 'team_name', 'deadline', 'recipient_name', 'action_url', 'detail'] },
  { id: 'accommodation_pending', name: 'Accommodation request received', description: 'Confirms that an accommodation request was received.', subject: 'Accommodation request received · {{event_name}}', heading: 'Accommodation request received', body: '{{detail}}', label: 'Accommodation', variables: ['event_name', 'team_name', 'deadline', 'recipient_name', 'action_url', 'detail'] },
  { id: 'accommodation_approved', name: 'Accommodation request approved', description: 'Notifies a participant that accommodation was approved.', subject: 'Accommodation request approved · {{event_name}}', heading: 'Accommodation request approved', body: '{{detail}}', label: 'Accommodation', variables: ['event_name', 'team_name', 'deadline', 'recipient_name', 'action_url', 'detail'] },
  { id: 'accommodation_on_hold', name: 'Accommodation request on hold', description: 'Notifies a participant that an accommodation request is on hold.', subject: 'Accommodation request on hold · {{event_name}}', heading: 'Accommodation request on hold', body: '{{detail}}', label: 'Accommodation', variables: ['event_name', 'team_name', 'deadline', 'recipient_name', 'action_url', 'detail'] },
  { id: 'targeted_broadcast', name: 'Targeted announcement email', description: 'Email version of an admin targeted announcement.', subject: '{{title}}', heading: '{{title}}', body: '{{message}}', label: 'Announcement', variables: ['event_name', 'title', 'message', 'action_url'] },
];

export function validateEmailTemplateText(text: string, max: number, allowedVariables: string[]) {
  if (text.length > max || /<\/?[a-z][^>]*>/i.test(text) || /[\u0000-\u001f\u007f]/.test(text)) return false;
  const variables = [...text.matchAll(/{{\s*([a-z_]+)\s*}}/g)].map(match => match[1]);
  if (text.replace(/{{\s*[a-z_]+\s*}}/g, '').includes('{{') || text.includes('}}')) return false;
  return variables.every(variable => allowedVariables.includes(variable));
}

export function renderTemplateText(template: string, values: Record<string, string>) {
  return template.replace(/{{\s*([a-z_]+)\s*}}/g, (_, key: string) => values[key] ?? '');
}

export function buildConfiguredEmail(template: EmailTemplateDefinition, values: Record<string, string>, action?: { url: string; label: string }) {
  const subject = renderTemplateText(template.subject, values);
  const heading = renderTemplateText(template.heading, values);
  const message = renderTemplateText(template.body, values);
  const paragraphs = message.split(/\n{2,}/).map(part => `<p>${escapeEmailHtml(part).replace(/\n/g, '<br>')}</p>`).join('');
  return {
    subject,
    text: [heading, message, action?.url].filter(Boolean).join('\n\n'),
    html: renderEventEmail({ subject, label: template.label, heading, body: paragraphs, action }),
  };
}

export async function loadEmailTemplateOverrides(env: Record<string, string | undefined>, edition: string) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return new Map<string, Partial<EmailTemplateDefinition>>();
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await db.from('application_email_templates').select('template_id,subject,heading,body').eq('edition_slug', edition);
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code || '')) return new Map<string, Partial<EmailTemplateDefinition>>();
    console.warn('[Email templates] Could not load overrides', error.code);
    return new Map<string, Partial<EmailTemplateDefinition>>();
  }
  return new Map((data || []).map(row => [row.template_id, row as Partial<EmailTemplateDefinition>]));
}
