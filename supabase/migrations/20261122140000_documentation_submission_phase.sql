ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS documentation_submission_open_at timestamptz,
  ADD COLUMN IF NOT EXISTS documentation_submission_deadline timestamptz;

CREATE TABLE IF NOT EXISTS public.project_documentation_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  documentation_url text NOT NULL CHECK (documentation_url ~* '^https?://'),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'reviewed')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(team_id)
);

CREATE INDEX IF NOT EXISTS idx_project_documentation_submissions_edition
  ON public.project_documentation_submissions(edition_slug, submitted_at DESC);

ALTER TABLE public.project_documentation_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_documentation_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.project_documentation_submissions TO service_role;
