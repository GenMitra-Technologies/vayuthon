-- ============================================================================
-- VAYUTHON V2: Auth, Multi-Role Profiles, Submissions & Evaluation Schema
-- Migration: 20261019000001_auth_and_roles.sql
-- ============================================================================

-- 1. Custom Role Enum
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
        CREATE TYPE public.app_role AS ENUM (
            'admin',
            'judge',
            'mentor',
            'captain',
            'participant',
            'volunteer'
        );
    END IF;
END $$;

-- 2. User Profiles Table (Linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    phone TEXT,
    role public.app_role NOT NULL DEFAULT 'participant',
    avatar_url TEXT,
    bio TEXT,
    organization TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for high-speed role queries
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- 3. Link Teams and Participants to Auth Profiles
ALTER TABLE public.teams 
    ADD COLUMN IF NOT EXISTS captain_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.participants 
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_teams_captain_user ON public.teams(captain_user_id);
CREATE INDEX IF NOT EXISTS idx_participants_user ON public.participants(user_id);

-- 4. Project Submissions Table
CREATE TABLE IF NOT EXISTS public.submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    github_url TEXT NOT NULL,
    demo_video_url TEXT,
    live_demo_url TEXT,
    pitch_deck_url TEXT,
    
    tech_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
    hardware_bom JSONB NOT NULL DEFAULT '[]'::jsonb,
    
    status TEXT NOT NULL DEFAULT 'submitted' 
        CHECK (status IN ('draft', 'submitted', 'evaluated')),
    
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    UNIQUE(team_id)
);

CREATE INDEX IF NOT EXISTS idx_submissions_edition ON public.submissions(edition_slug);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON public.submissions(status);

-- 5. Judge Evaluations & Scoring Table
CREATE TABLE IF NOT EXISTS public.evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug),
    team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    judge_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    
    -- Scoring Rubric (25 marks each -> 100 max)
    score_innovation NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (score_innovation >= 0 AND score_innovation <= 25),
    score_feasibility NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (score_feasibility >= 0 AND score_feasibility <= 25),
    score_impact NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (score_impact >= 0 AND score_impact <= 25),
    score_presentation NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (score_presentation >= 0 AND score_presentation <= 25),
    
    total_score NUMERIC(5, 2) GENERATED ALWAYS AS (
        score_innovation + score_feasibility + score_impact + score_presentation
    ) STORED,
    
    private_feedback TEXT,
    public_feedback TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    UNIQUE(team_id, judge_id)
);

CREATE INDEX IF NOT EXISTS idx_evaluations_team ON public.evaluations(team_id);
CREATE INDEX IF NOT EXISTS idx_evaluations_judge ON public.evaluations(judge_id);

-- 6. Trigger to automatically provision public.profiles upon auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_role public.app_role := 'participant';
    v_role_str TEXT;
BEGIN
    v_role_str := NEW.raw_user_meta_data->>'role';
    IF v_role_str IS NOT NULL AND v_role_str IN ('admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer') THEN
        v_role := v_role_str::public.app_role;
    END IF;

    INSERT INTO public.profiles (
        id,
        email,
        full_name,
        phone,
        role
    ) VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        NEW.raw_user_meta_data->>'phone',
        v_role
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        updated_at = NOW();

    -- Automatically link captain profile to team if email matches existing captain_email
    UPDATE public.teams
    SET captain_user_id = NEW.id
    WHERE captain_email = LOWER(TRIM(NEW.email)) AND captain_user_id IS NULL;

    -- Automatically link participant profile if email matches
    UPDATE public.participants
    SET user_id = NEW.id
    WHERE email = LOWER(TRIM(NEW.email)) AND user_id IS NULL;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 7. Row Level Security (RLS) Configuration
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.submissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.evaluations FROM PUBLIC, anon, authenticated;

-- Service Role full access
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        EXECUTE 'GRANT ALL ON public.profiles TO service_role';
        EXECUTE 'GRANT ALL ON public.submissions TO service_role';
        EXECUTE 'GRANT ALL ON public.evaluations TO service_role';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'GRANT SELECT, UPDATE ON public.profiles TO authenticated';
        EXECUTE 'GRANT SELECT, INSERT, UPDATE ON public.submissions TO authenticated';
        EXECUTE 'GRANT SELECT, INSERT, UPDATE ON public.evaluations TO authenticated';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'GRANT SELECT ON public.profiles TO anon';
    END IF;
END $$;

-- Policies for Profiles:
DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
    ON public.profiles FOR SELECT
    TO authenticated
    USING (id = auth.uid());

CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- Policies for Submissions:
DROP POLICY IF EXISTS "Captains and members can view own submission" ON public.submissions;
DROP POLICY IF EXISTS "Captains can create or update submission" ON public.submissions;
CREATE POLICY "Captains and members can view own submission"
    ON public.submissions FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.teams t
            WHERE t.id = submissions.team_id
            AND (t.captain_user_id = auth.uid() OR t.captain_email = (SELECT email FROM public.profiles WHERE id = auth.uid()))
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND p.role IN ('admin', 'judge', 'mentor')
        )
    );

CREATE POLICY "Captains can create or update submission"
    ON public.submissions FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.teams t
            WHERE t.id = submissions.team_id
            AND (t.captain_user_id = auth.uid() OR t.captain_email = (SELECT email FROM public.profiles WHERE id = auth.uid()))
        )
    );

-- Policies for Evaluations:
DROP POLICY IF EXISTS "Judges can view and manage their evaluations" ON public.evaluations;
CREATE POLICY "Judges can view and manage their evaluations"
    ON public.evaluations FOR ALL
    TO authenticated
    USING (
        judge_id = auth.uid() 
        OR EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );
