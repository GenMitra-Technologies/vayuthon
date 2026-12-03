CREATE TABLE IF NOT EXISTS public.application_email_templates (
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  template_id text NOT NULL CHECK (template_id IN (
    'team_edit_deadline', 'accommodation_pending', 'accommodation_approved',
    'accommodation_on_hold', 'targeted_broadcast'
  )),
  subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 180),
  heading text NOT NULL CHECK (length(heading) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_slug, template_id)
);

INSERT INTO public.application_email_templates (edition_slug, template_id, subject, heading, body)
SELECT config.edition_slug, template.template_id, template.subject, template.heading, template.body
FROM public.event_config AS config
CROSS JOIN (VALUES
  ('team_edit_deadline', 'Team edits close soon · {{event_name}}', 'Team edits close soon', '{{detail}}'),
  ('accommodation_pending', 'Accommodation request received · {{event_name}}', 'Accommodation request received', '{{detail}}'),
  ('accommodation_approved', 'Accommodation request approved · {{event_name}}', 'Accommodation request approved', '{{detail}}'),
  ('accommodation_on_hold', 'Accommodation request on hold · {{event_name}}', 'Accommodation request on hold', '{{detail}}'),
  ('targeted_broadcast', '{{title}}', '{{title}}', '{{message}}')
) AS template(template_id, subject, heading, body)
ON CONFLICT (edition_slug, template_id) DO NOTHING;

ALTER TABLE public.application_email_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.application_email_templates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.application_email_templates TO service_role;
