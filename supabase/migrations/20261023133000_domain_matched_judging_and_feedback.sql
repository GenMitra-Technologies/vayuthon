-- ============================================================================
-- VAYUTHON 2026: Domain-Matched Roving Judge Scoring, Global Podium & Post-Event Feedback
-- Migration: 20261023133000_domain_matched_judging_and_feedback.sql
-- ============================================================================

-- 1. Judge Expertise Domains on Profiles
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS expertise_domains TEXT[] NOT NULL DEFAULT '{}';

-- 2. Squad Table Number & Domain Tags on Teams
ALTER TABLE public.teams
ADD COLUMN IF NOT EXISTS table_number TEXT,
ADD COLUMN IF NOT EXISTS domain_tags TEXT[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_teams_table_number ON public.teams(table_number);
CREATE INDEX IF NOT EXISTS idx_teams_domain_tags ON public.teams USING GIN(domain_tags);

-- 3. Structured Constructive Feedback on Evaluations
ALTER TABLE public.evaluations
ADD COLUMN IF NOT EXISTS feedback_strengths TEXT,
ADD COLUMN IF NOT EXISTS feedback_improvements TEXT,
ADD COLUMN IF NOT EXISTS feedback_next_steps TEXT;

-- 4. Event Config Feedback Release Gates
ALTER TABLE public.event_config
ADD COLUMN IF NOT EXISTS feedback_released BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS feedback_released_at TIMESTAMPTZ;

-- 5. Atomic Podium Locks Table for Global Official Top 3
CREATE TABLE IF NOT EXISTS public.podium_locks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    locked_by UUID REFERENCES public.profiles(id),
    rubric_version TEXT NOT NULL DEFAULT 'v1-standard-100',
    scoring_method TEXT NOT NULL DEFAULT 'calibrated_jury_mean_with_standard_tiebreaks',
    ranking_data JSONB NOT NULL DEFAULT '[]',
    prize_mappings JSONB NOT NULL DEFAULT '[]',
    calibration_diagnostics JSONB NOT NULL DEFAULT '{}',
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    published_at TIMESTAMPTZ,
    published_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_podium_locks_edition ON public.podium_locks(edition_slug);
CREATE INDEX IF NOT EXISTS idx_podium_locks_published ON public.podium_locks(is_published);

-- RLS for podium_locks
ALTER TABLE public.podium_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.podium_locks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.podium_locks TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.podium_locks TO authenticated;

-- Strictly administrators may read and manage podium lock audit snapshots.
-- Ordinary participants and public visitors access sanitized official results exclusively via approved API endpoints.
CREATE POLICY "Admins manage podium locks"
ON public.podium_locks FOR ALL
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
    )
);

-- 6. Auditable Evaluation Corrections Table (preserves prior scores, actor, timestamp, and justification)
CREATE TABLE IF NOT EXISTS public.evaluation_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID NOT NULL REFERENCES public.evaluations(id) ON DELETE CASCADE,
    team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    judge_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    prior_values JSONB NOT NULL,
    new_values JSONB NOT NULL,
    actor_id UUID NOT NULL REFERENCES public.profiles(id),
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evaluation_corrections_eval ON public.evaluation_corrections(evaluation_id);
CREATE INDEX IF NOT EXISTS idx_evaluation_corrections_team ON public.evaluation_corrections(team_id);

ALTER TABLE public.evaluation_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.evaluation_corrections FROM PUBLIC, anon;
GRANT ALL ON public.evaluation_corrections TO service_role;
GRANT SELECT ON public.evaluation_corrections TO authenticated;

CREATE POLICY "Admins view all evaluation corrections"
ON public.evaluation_corrections FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
    )
);

