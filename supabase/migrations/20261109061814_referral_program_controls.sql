-- Additive referral programme controls, audit records, and ambassador terms.
ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS referrals_top_squad_threshold INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS public_top_referring_squads_enabled BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.event_config
  ALTER COLUMN referrals_milestone_thresholds SET DEFAULT '[{"threshold":5,"reward_label":""},{"threshold":10,"reward_label":""},{"threshold":20,"reward_label":""}]'::jsonb;

UPDATE public.event_config AS ec
SET referrals_milestone_thresholds = (
  SELECT COALESCE(jsonb_agg(
    CASE WHEN jsonb_typeof(item.value) = 'number'
      THEN jsonb_build_object('threshold', (item.value #>> '{}')::integer, 'reward_label', '')
      ELSE item.value END
    ORDER BY item.ordinality
  ), '[]'::jsonb)
  FROM jsonb_array_elements(ec.referrals_milestone_thresholds) WITH ORDINALITY AS item(value, ordinality)
)
WHERE jsonb_typeof(ec.referrals_milestone_thresholds) = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(ec.referrals_milestone_thresholds) AS old(value)
    WHERE jsonb_typeof(old.value) = 'number'
  );

ALTER TABLE public.ambassadors
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terms_version TEXT,
  ADD COLUMN IF NOT EXISTS dashboard_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS status_reason TEXT;

ALTER TABLE public.ambassadors DROP CONSTRAINT IF EXISTS ambassadors_status_check;
ALTER TABLE public.ambassadors ADD CONSTRAINT ambassadors_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'suspended', 'disqualified'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_ambassadors_dashboard_token_hash
  ON public.ambassadors (dashboard_token_hash) WHERE dashboard_token_hash IS NOT NULL;

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS show_in_top_referrers BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.ambassador_milestone_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambassador_id UUID NOT NULL REFERENCES public.ambassadors(id) ON DELETE CASCADE,
  threshold INTEGER NOT NULL CHECK (threshold > 0),
  reached_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed')),
  email_error TEXT,
  email_sent_at TIMESTAMPTZ,
  reward_given BOOLEAN NOT NULL DEFAULT false,
  reward_given_at TIMESTAMPTZ,
  reward_given_by TEXT,
  UNIQUE (ambassador_id, threshold)
);
CREATE INDEX IF NOT EXISTS idx_ambassador_milestone_events_ambassador
  ON public.ambassador_milestone_events (ambassador_id, threshold);

CREATE TABLE IF NOT EXISTS public.referral_exclusions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  excluded_by TEXT NOT NULL,
  excluded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  restored_by TEXT,
  restored_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_referral_exclusions_team ON public.referral_exclusions (team_id);

ALTER TABLE public.ambassador_milestone_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_exclusions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ambassador_milestone_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.referral_exclusions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ambassador_milestone_events TO service_role;
GRANT ALL ON public.referral_exclusions TO service_role;
