-- Migration: 20261030230000_student_future_plans_and_consent.sql
-- Add student future plans, study abroad preferences, and resume URL for sponsor & education partner sharing

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS future_plan TEXT,
  ADD COLUMN IF NOT EXISTS abroad_target_countries TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS abroad_target_intake TEXT,
  ADD COLUMN IF NOT EXISTS abroad_target_degree TEXT,
  ADD COLUMN IF NOT EXISTS resume_url TEXT;

ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS future_plan TEXT,
  ADD COLUMN IF NOT EXISTS abroad_target_countries TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS abroad_target_intake TEXT,
  ADD COLUMN IF NOT EXISTS abroad_target_degree TEXT,
  ADD COLUMN IF NOT EXISTS resume_url TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_future_plan
  ON public.profiles(future_plan);
