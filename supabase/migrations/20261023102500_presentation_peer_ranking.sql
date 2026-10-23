-- Migration: Add live presentation peer ranking support
-- Features:
-- 1. Configuration in event_config (active presenting team, enabled toggle, published toggle, rubric config)
-- 2. Confidential squad/participant ranking ballots with strict 1-ballot-per-participant constraint and self-ranking block

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS presentation_ranking_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS presentation_rankings_published BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS presenting_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS presentation_ranking_config JSONB NOT NULL DEFAULT '{
    "mode": "single",
    "scale_min": 1,
    "scale_max": 10,
    "allow_feedback": true,
    "criteria": [
      { "key": "overall", "label": "Overall Project Rating", "max": 10 }
    ]
  }'::jsonb;

CREATE TABLE IF NOT EXISTS public.squad_presentation_rankings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    presenting_team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    ranking_team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    ranking_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    scores JSONB NOT NULL DEFAULT '{}'::jsonb,
    total_score NUMERIC(5, 2) NOT NULL,
    feedback TEXT CHECK (char_length(feedback) <= 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Exactly 1 ballot per participant per presentation
    CONSTRAINT uq_presenting_ranking_participant UNIQUE(presenting_team_id, ranking_user_id),
    -- Participant cannot rank their own squad's project
    CONSTRAINT chk_no_self_ranking CHECK (presenting_team_id <> ranking_team_id)
);

CREATE INDEX IF NOT EXISTS idx_presentation_rankings_presenting 
  ON public.squad_presentation_rankings(presenting_team_id);
CREATE INDEX IF NOT EXISTS idx_presentation_rankings_user 
  ON public.squad_presentation_rankings(ranking_user_id);
CREATE INDEX IF NOT EXISTS idx_presentation_rankings_edition 
  ON public.squad_presentation_rankings(edition_slug);

ALTER TABLE public.squad_presentation_rankings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.squad_presentation_rankings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.squad_presentation_rankings TO service_role;
