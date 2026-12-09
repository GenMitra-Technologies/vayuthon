-- CRM-only prospects. Deliberately not referenced from accounts, registration or payments.
CREATE TABLE public.crm_manual_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug text NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  mobile text NOT NULL CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  email text CHECK (char_length(email) <= 254),
  organization text CHECK (char_length(organization) <= 160),
  college_id uuid REFERENCES public.colleges(id) ON DELETE SET NULL,
  stage text NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','interested','no_reply','follow_up','needs_help','converted','not_interested')),
  next_follow_up_at date,
  follow_up_time time without time zone CHECK (follow_up_time IS NULL OR next_follow_up_at IS NOT NULL),
  owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(notes) = 'array'),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_slug, mobile)
);
CREATE INDEX crm_manual_leads_edition_created_idx ON public.crm_manual_leads (edition_slug, created_at DESC, id);
ALTER TABLE public.crm_manual_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.crm_manual_leads FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.crm_manual_leads TO service_role;
