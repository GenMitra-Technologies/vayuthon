-- VAYUTHON 2026: Referral & Ambassador System
-- Purely additive migration for squad open referrals and prize-based ambassador/influencer program.

-- 1. Squad referral attribution and unique code generation on teams
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by_code TEXT,
  ADD COLUMN IF NOT EXISTS referrer_type TEXT CHECK (referrer_type IN ('squad', 'student_ambassador', 'influencer')),
  ADD COLUMN IF NOT EXISTS referrer_id UUID,
  ADD COLUMN IF NOT EXISTS referred_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_teams_referral_code ON public.teams (referral_code);
CREATE INDEX IF NOT EXISTS idx_teams_referred_by_code ON public.teams (edition_slug, referred_by_code);

-- 2. Event config toggles, contest cutoff, and milestone thresholds
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS referrals_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS referrals_contest_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referrals_milestone_thresholds JSONB NOT NULL DEFAULT '[5, 10, 20]'::jsonb;

-- 3. Ambassadors table for Student Ambassadors & Influencers
CREATE TABLE IF NOT EXISTS public.ambassadors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL DEFAULT '2026',
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  college TEXT,
  year TEXT,
  type TEXT NOT NULL CHECK (type IN ('student_ambassador', 'influencer')),
  social_handles JSONB NOT NULL DEFAULT '{}'::jsonb,
  audience_size TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  referral_code TEXT UNIQUE,
  notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ambassadors_edition_status ON public.ambassadors (edition_slug, status);
CREATE INDEX IF NOT EXISTS idx_ambassadors_referral_code ON public.ambassadors (referral_code);
CREATE INDEX IF NOT EXISTS idx_ambassadors_email ON public.ambassadors (edition_slug, email);

-- 4. Backfill referral codes for any existing squads lacking one
UPDATE public.teams
SET referral_code = 'SQ-' || UPPER(SUBSTRING(MD5(id::text || edition_slug) FROM 1 FOR 6))
WHERE referral_code IS NULL;

-- 5. Access control: service_role security boundary
ALTER TABLE public.ambassadors ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ambassadors FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ambassadors TO service_role;

