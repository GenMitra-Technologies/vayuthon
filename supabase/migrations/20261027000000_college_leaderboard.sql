-- ============================================================================
-- VAYUTHON V2: College vs College Leaderboard & Verification Schema
-- Migration: 20261027000000_college_leaderboard.sql
-- ============================================================================

-- 1. Colleges Table
CREATE TABLE IF NOT EXISTS public.colleges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
    city TEXT,
    state TEXT,
    logo_url TEXT,
    student_strength INTEGER CHECK (student_strength IS NULL OR student_strength >= 0),
    size_category TEXT NOT NULL DEFAULT 'small' CHECK (size_category IN ('large', 'small')),
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_colleges_normalized_name ON public.colleges(normalized_name);
CREATE INDEX IF NOT EXISTS idx_colleges_status ON public.colleges(status);
CREATE INDEX IF NOT EXISTS idx_colleges_size ON public.colleges(size_category);
CREATE INDEX IF NOT EXISTS idx_colleges_state ON public.colleges(state);

-- 2. Modify Participants (Registrations) Table
ALTER TABLE public.participants
    ADD COLUMN IF NOT EXISTS college_id UUID REFERENCES public.colleges(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'verified', 'revoked')),
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS theme TEXT DEFAULT 'Open Innovation',
    ADD COLUMN IF NOT EXISTS referral_code TEXT,
    ADD COLUMN IF NOT EXISTS idea_submitted BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS idea_submitted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS attendance_confirmed BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_participants_college_id ON public.participants(college_id);
CREATE INDEX IF NOT EXISTS idx_participants_verification ON public.participants(verification_status);
CREATE INDEX IF NOT EXISTS idx_participants_theme ON public.participants(theme);
CREATE INDEX IF NOT EXISTS idx_participants_referral ON public.participants(referral_code);

-- 3. Modify Teams Table (Store team-level theme and referral code)
ALTER TABLE public.teams
    ADD COLUMN IF NOT EXISTS theme TEXT DEFAULT 'Open Innovation',
    ADD COLUMN IF NOT EXISTS referral_code TEXT;

-- 4. Leaderboard Configuration Table
CREATE TABLE IF NOT EXISTS public.leaderboard_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL UNIQUE REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    size_threshold INTEGER NOT NULL DEFAULT 2000 CHECK (size_threshold > 0),
    points_per_verified_participant NUMERIC(6, 2) NOT NULL DEFAULT 1.00 CHECK (points_per_verified_participant >= 0),
    points_per_idea_submission NUMERIC(6, 2) NOT NULL DEFAULT 5.00 CHECK (points_per_idea_submission >= 0),
    points_per_attendance_confirmation NUMERIC(6, 2) NOT NULL DEFAULT 3.00 CHECK (points_per_attendance_confirmation >= 0),
    min_verified_to_appear INTEGER NOT NULL DEFAULT 1 CHECK (min_verified_to_appear >= 1),
    target_registrations INTEGER NOT NULL DEFAULT 500 CHECK (target_registrations > 0),
    frozen BOOLEAN NOT NULL DEFAULT false,
    frozen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed initial leaderboard configuration for 2026 edition
INSERT INTO public.leaderboard_config (
    edition_slug,
    size_threshold,
    points_per_verified_participant,
    points_per_idea_submission,
    points_per_attendance_confirmation,
    min_verified_to_appear,
    target_registrations,
    frozen
)
SELECT '2026', 2000, 1.00, 5.00, 3.00, 1, 500, false
WHERE NOT EXISTS (SELECT 1 FROM public.leaderboard_config WHERE edition_slug = '2026');

-- 5. Leaderboard Snapshots Table
CREATE TABLE IF NOT EXISTS public.leaderboard_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    edition_slug TEXT NOT NULL DEFAULT '2026',
    snapshot_date DATE NOT NULL,
    snapshot_type TEXT NOT NULL DEFAULT 'daily' CHECK (snapshot_type IN ('daily', 'weekly', 'manual')),
    scope TEXT NOT NULL,
    ranked_rows JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(edition_slug, snapshot_date, scope)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_snapshots_lookup 
    ON public.leaderboard_snapshots(edition_slug, snapshot_date, scope);

-- 6. Audit Log Table
CREATE TABLE IF NOT EXISTS public.leaderboard_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('college', 'registration', 'participant', 'config')),
    target_id TEXT NOT NULL,
    reason TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_target ON public.leaderboard_audit_log(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON public.leaderboard_audit_log(created_at DESC);
