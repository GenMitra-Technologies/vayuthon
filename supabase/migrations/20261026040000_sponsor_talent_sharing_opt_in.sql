-- Migration: 20261026040000_sponsor_talent_sharing_opt_in.sql
-- Add DPDP-compliant builder opt-in consent columns for sponsor talent sharing and recruitment

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS share_with_sponsors BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS linkedin_url TEXT,
  ADD COLUMN IF NOT EXISTS github_url TEXT;

ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS share_with_sponsors BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_profiles_sponsor_optin 
  ON public.profiles(share_with_sponsors) 
  WHERE share_with_sponsors IS TRUE;

CREATE INDEX IF NOT EXISTS idx_participants_sponsor_optin 
  ON public.participants(share_with_sponsors) 
  WHERE share_with_sponsors IS TRUE;
