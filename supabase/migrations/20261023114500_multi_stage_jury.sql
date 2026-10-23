-- Migration: Multi-Venue, Multi-Stage Presentation & Jury Management
-- Purpose:
-- 1. Create public.presentation_stages to support parallel venues, tracks, and physical stages
-- 2. Create public.stage_judges to assign judges to specific physical rooms/stages
-- 3. Tag evaluations and squad_presentation_rankings with stage_id for raw score isolation
-- 4. Enable multi-stage operational flexibility so awards can be decided later across stages, themes, or overall

CREATE TABLE IF NOT EXISTS public.presentation_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    name TEXT NOT NULL,                                -- e.g. "Stage Alpha", "Main Auditorium"
    venue_name TEXT NOT NULL,                          -- e.g. "Auditorium 1", "Hall B", "Lab 204"
    track_theme TEXT,                                  -- e.g. "Aero & Defense", "AI & Robotics", "General"
    current_team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'IDLE' CHECK (status IN ('IDLE', 'LIVE', 'PAUSED', 'CONCLUDED')),
    presentation_started_at TIMESTAMPTZ,
    display_order INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_presentation_stages_edition ON public.presentation_stages(edition_slug);
CREATE INDEX IF NOT EXISTS idx_presentation_stages_current_team ON public.presentation_stages(current_team_id);

-- Junction table to assign judges to stages
CREATE TABLE IF NOT EXISTS public.stage_judges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stage_id UUID NOT NULL REFERENCES public.presentation_stages(id) ON DELETE CASCADE,
    judge_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_stage_judge UNIQUE (stage_id, judge_id)
);

CREATE INDEX IF NOT EXISTS idx_stage_judges_stage ON public.stage_judges(stage_id);
CREATE INDEX IF NOT EXISTS idx_stage_judges_judge ON public.stage_judges(judge_id);

-- Link raw judge evaluations to stage if evaluated during live presentation
ALTER TABLE public.evaluations
    ADD COLUMN IF NOT EXISTS stage_id UUID REFERENCES public.presentation_stages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_evaluations_stage ON public.evaluations(stage_id);

-- Link participant peer rankings to stage
ALTER TABLE public.squad_presentation_rankings
    ADD COLUMN IF NOT EXISTS stage_id UUID REFERENCES public.presentation_stages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_presentation_rankings_stage ON public.squad_presentation_rankings(stage_id);

-- Enable RLS and setup permissions
ALTER TABLE public.presentation_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_judges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.presentation_stages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.stage_judges FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.presentation_stages TO service_role;
GRANT ALL ON public.stage_judges TO service_role;
