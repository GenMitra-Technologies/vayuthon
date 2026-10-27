-- ============================================================================
-- VAYUTHON V2: College vs College Leaderboard Reversible Down Migration
-- Migration: 20261027000000_college_leaderboard_down.sql
-- ============================================================================

DROP TABLE IF EXISTS public.leaderboard_audit_log CASCADE;
DROP TABLE IF EXISTS public.leaderboard_snapshots CASCADE;
DROP TABLE IF EXISTS public.leaderboard_config CASCADE;

ALTER TABLE public.teams
    DROP COLUMN IF EXISTS theme,
    DROP COLUMN IF EXISTS referral_code;

ALTER TABLE public.participants
    DROP COLUMN IF EXISTS college_id,
    DROP COLUMN IF EXISTS verification_status,
    DROP COLUMN IF EXISTS verified_at,
    DROP COLUMN IF EXISTS theme,
    DROP COLUMN IF EXISTS referral_code,
    DROP COLUMN IF EXISTS idea_submitted,
    DROP COLUMN IF EXISTS idea_submitted_at,
    DROP COLUMN IF EXISTS attendance_confirmed;

DROP TABLE IF EXISTS public.colleges CASCADE;
