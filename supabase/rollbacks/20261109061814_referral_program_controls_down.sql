-- Rollback for 20261109061814_referral_program_controls.sql
DROP TABLE IF EXISTS public.referral_exclusions;
DROP TABLE IF EXISTS public.ambassador_milestone_events;
DROP INDEX IF EXISTS idx_ambassadors_dashboard_token_hash;
UPDATE public.ambassadors SET status = 'rejected' WHERE status IN ('suspended', 'disqualified');
ALTER TABLE public.ambassadors DROP CONSTRAINT IF EXISTS ambassadors_status_check;
ALTER TABLE public.ambassadors ADD CONSTRAINT ambassadors_status_check
  CHECK (status IN ('pending', 'approved', 'rejected'));
ALTER TABLE public.ambassadors
  DROP COLUMN IF EXISTS status_reason,
  DROP COLUMN IF EXISTS dashboard_token_hash,
  DROP COLUMN IF EXISTS terms_version,
  DROP COLUMN IF EXISTS terms_accepted_at;
ALTER TABLE public.teams DROP COLUMN IF EXISTS show_in_top_referrers;
ALTER TABLE public.event_config
  DROP COLUMN IF EXISTS public_top_referring_squads_enabled,
  DROP COLUMN IF EXISTS referrals_top_squad_threshold;
-- Preserve existing values while restoring the legacy numeric representation.
UPDATE public.event_config AS ec
SET referrals_milestone_thresholds = COALESCE((
  SELECT jsonb_agg((item.value ->> 'threshold')::integer ORDER BY item.ordinality)
  FROM jsonb_array_elements(ec.referrals_milestone_thresholds) WITH ORDINALITY AS item(value, ordinality)
), '[]'::jsonb)
WHERE jsonb_typeof(ec.referrals_milestone_thresholds) = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(ec.referrals_milestone_thresholds) AS item(value)
    WHERE jsonb_typeof(item.value) = 'object'
  );
ALTER TABLE public.event_config
  ALTER COLUMN referrals_milestone_thresholds SET DEFAULT '[5, 10, 20]'::jsonb;
