-- Migration: 20261110003000_profile_affiliations.sql
-- Add profession and academic/work affiliation details to user profiles

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS participant_status TEXT NOT NULL DEFAULT 'student' CHECK (participant_status IN ('student','alumni','professional','independent')),
  ADD COLUMN IF NOT EXISTS college TEXT,
  ADD COLUMN IF NOT EXISTS college_id UUID REFERENCES public.colleges(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS degree TEXT,
  ADD COLUMN IF NOT EXISTS graduation_year INTEGER,
  ADD COLUMN IF NOT EXISTS job_role TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_college_id
  ON public.profiles(college_id)
  WHERE college_id IS NOT NULL;

