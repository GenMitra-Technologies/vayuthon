ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS project_feedback_enabled BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS feedback_token UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_feedback_token ON public.teams(feedback_token);

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS collection_method TEXT CHECK (collection_method IN ('cash', 'upi')),
  ADD COLUMN IF NOT EXISTS collection_reference TEXT;

CREATE TABLE IF NOT EXISTS public.visitors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  organization TEXT,
  purpose TEXT,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_visitors_edition_checked_in ON public.visitors(edition_slug, checked_in_at DESC);
ALTER TABLE public.visitors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.visitors FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.visitors TO service_role;

CREATE TABLE IF NOT EXISTS public.project_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
  visitor_name TEXT,
  visitor_email TEXT,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  feedback TEXT NOT NULL CHECK (char_length(feedback) BETWEEN 3 AND 1500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_project_feedback_team_created ON public.project_feedback(team_id, created_at DESC);
ALTER TABLE public.project_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_feedback FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.project_feedback TO service_role;
