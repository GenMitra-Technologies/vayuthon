CREATE TABLE IF NOT EXISTS public.helpdesk_leads (
  team_id uuid PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  stage text NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'contacted', 'interested', 'follow_up', 'converted', 'not_interested')),
  next_follow_up_at date,
  notes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(notes) = 'array'),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_helpdesk_leads_follow_up ON public.helpdesk_leads(next_follow_up_at) WHERE next_follow_up_at IS NOT NULL;
ALTER TABLE public.helpdesk_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.helpdesk_leads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.helpdesk_leads TO service_role;

CREATE TABLE IF NOT EXISTS public.helpdesk_user_leads (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  stage text NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'contacted', 'interested', 'follow_up', 'converted', 'not_interested')),
  next_follow_up_at date,
  notes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(notes) = 'array'),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_helpdesk_user_leads_follow_up ON public.helpdesk_user_leads(next_follow_up_at) WHERE next_follow_up_at IS NOT NULL;
ALTER TABLE public.helpdesk_user_leads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.helpdesk_user_leads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.helpdesk_user_leads TO service_role;
