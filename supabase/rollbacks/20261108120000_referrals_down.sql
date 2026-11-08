-- Rollback migration for 20261108120000_referrals.sql

DROP TABLE IF EXISTS public.ambassadors CASCADE;

ALTER TABLE public.teams DROP COLUMN IF EXISTS referred_at;
ALTER TABLE public.teams DROP COLUMN IF EXISTS referrer_id;
ALTER TABLE public.teams DROP COLUMN IF EXISTS referrer_type;
ALTER TABLE public.teams DROP COLUMN IF EXISTS referred_by_code;
ALTER TABLE public.teams DROP COLUMN IF EXISTS referral_code;

ALTER TABLE public.event_config DROP COLUMN IF EXISTS referrals_milestone_thresholds;
ALTER TABLE public.event_config DROP COLUMN IF EXISTS referrals_contest_end_at;
ALTER TABLE public.event_config DROP COLUMN IF EXISTS referrals_enabled;

