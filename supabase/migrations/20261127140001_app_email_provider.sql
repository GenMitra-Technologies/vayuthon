ALTER TABLE public.event_config
  ADD COLUMN app_email_provider text
  CHECK (app_email_provider IN ('zoho', 'zoho-cpaas', 'brevo', 'resend', 'sendgrid'));
