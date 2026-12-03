import { Hono } from 'hono';
import { z } from 'zod';
import { buildConfiguredEmail, emailTemplateDefaults, type EmailTemplateId, validateEmailTemplateText } from '../services/email-templates.ts';
import { broadcastDatabase } from '../services/targeted-broadcasts.ts';

export const adminEmailTemplatesRouter = new Hono<{ Bindings: Record<string, string> }>();

adminEmailTemplatesRouter.get('/email-templates', async c => {
  const edition = c.env.EDITION_SLUG || '2026';
  const db = broadcastDatabase(c.env);
  const { data, error } = await db.from('application_email_templates').select('template_id,subject,heading,body,updated_at').eq('edition_slug', edition);
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code || '')) return c.json({ error: 'Apply the application email templates migration first.' }, 503);
    throw error;
  }
  const overrides = new Map((data || []).map(row => [row.template_id, row]));
  return c.json({ templates: emailTemplateDefaults.map(template => ({ ...template, ...(overrides.get(template.id) || {}), template_id: template.id })) });
});

const editSchema = z.object({
  subject: z.string().trim().min(1).max(180),
  heading: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(4000),
});

adminEmailTemplatesRouter.post('/email-templates/:id/preview', async c => {
  const id = c.req.param('id') as EmailTemplateId;
  const definition = emailTemplateDefaults.find(template => template.id === id);
  if (!definition) return c.json({ error: 'Unknown email template.' }, 404);
  const parsed = editSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success || ![parsed.data.subject, parsed.data.heading, parsed.data.body].every(value => validateEmailTemplateText(value, 4000, definition.variables))) {
    return c.json({ error: 'Correct the template fields before previewing.' }, 400);
  }
  const sample = Object.fromEntries(definition.variables.map(key => [key, ({ event_name: 'VAYUTHON 2027', team_name: 'Circuit Breakers', deadline: '12 Dec 2027, 6:00 pm IST', recipient_name: 'Aarav', title: 'Important event update', message: 'Here is an update for your squad.', action_url: 'https://vayuthon.genmitra.com/dashboard/', detail: 'Review your request and visit the dashboard for current details.' } as Record<string, string>)[key] || 'Example'])) as Record<string, string>;
  const rendered = buildConfiguredEmail({ ...definition, ...parsed.data }, sample,
    sample.action_url ? { url: sample.action_url, label: 'Open dashboard' } : undefined);
  return c.json({ subject: rendered.subject, html: rendered.html });
});

adminEmailTemplatesRouter.put('/email-templates/:id', async c => {
  const id = c.req.param('id') as EmailTemplateId;
  const definition = emailTemplateDefaults.find(template => template.id === id);
  if (!definition) return c.json({ error: 'Unknown email template.' }, 404);
  const parsed = editSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Provide a subject, heading and message within the allowed limits.' }, 400);
  if (![parsed.data.subject, parsed.data.heading, parsed.data.body].every(value => validateEmailTemplateText(value, 4000, definition.variables))) {
    return c.json({ error: 'Use plain text and only the supported placeholders listed for this template.' }, 400);
  }
  const edition = c.env.EDITION_SLUG || '2026';
  const { data, error } = await broadcastDatabase(c.env).from('application_email_templates').upsert({
    edition_slug: edition, template_id: id, subject: parsed.data.subject,
    heading: parsed.data.heading, body: parsed.data.body, updated_at: new Date().toISOString(),
  }, { onConflict: 'edition_slug,template_id' }).select('template_id,subject,heading,body,updated_at').single();
  if (error) throw error;
  return c.json({ template: { ...definition, ...data } });
});

adminEmailTemplatesRouter.delete('/email-templates/:id', async c => {
  const id = c.req.param('id') as EmailTemplateId;
  if (!emailTemplateDefaults.some(template => template.id === id)) return c.json({ error: 'Unknown email template.' }, 404);
  const { error } = await broadcastDatabase(c.env).from('application_email_templates').delete()
    .eq('edition_slug', c.env.EDITION_SLUG || '2026').eq('template_id', id);
  if (error) throw error;
  return c.json({ success: true });
});
