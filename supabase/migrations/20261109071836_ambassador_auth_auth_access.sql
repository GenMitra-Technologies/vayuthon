-- Link approved ambassadors to Supabase Auth and add private reset/email controls.
ALTER TABLE public.ambassadors
  ADD COLUMN IF NOT EXISTS auth_user_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ambassadors_auth_user_id
  ON public.ambassadors (auth_user_id) WHERE auth_user_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ambassadors_auth_user_id_fkey'
      AND conrelid = 'public.ambassadors'::regclass
  ) THEN
    ALTER TABLE public.ambassadors
      ADD CONSTRAINT ambassadors_auth_user_id_fkey
      FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS ambassador_application_ack_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ambassador_milestone_emails_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ambassador_self_service_password_reset_enabled BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.ambassador_milestone_events
  DROP CONSTRAINT IF EXISTS ambassador_milestone_events_email_status_check;
ALTER TABLE public.ambassador_milestone_events
  ADD CONSTRAINT ambassador_milestone_events_email_status_check
  CHECK (email_status IN ('pending', 'sent', 'failed', 'skipped'));

CREATE TABLE IF NOT EXISTS public.ambassador_auth_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ambassador_id UUID NOT NULL REFERENCES public.ambassadors(id) ON DELETE CASCADE,
  auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('password_reset_link_generated')),
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ambassador_auth_audit_ambassador
  ON public.ambassador_auth_audit (ambassador_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ambassador_password_reset_requests (
  email_hash TEXT PRIMARY KEY,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.claim_ambassador_password_reset(p_email_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  row_count INTEGER;
BEGIN
  INSERT INTO public.ambassador_password_reset_requests (email_hash, requested_at)
  VALUES (p_email_hash, now())
  ON CONFLICT (email_hash) DO UPDATE
    SET requested_at = EXCLUDED.requested_at
    WHERE public.ambassador_password_reset_requests.requested_at <= now() - interval '1 hour';
  GET DIAGNOSTICS row_count = ROW_COUNT;
  RETURN row_count = 1;
END;
$$;

ALTER TABLE public.ambassadors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ambassador_milestone_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_leaderboard_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ambassador_auth_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ambassador_password_reset_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ambassadors, public.ambassador_milestone_events,
  public.referral_exclusions, public.referral_leaderboard_snapshots,
  public.ambassador_auth_audit, public.ambassador_password_reset_requests
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ambassadors, public.ambassador_milestone_events,
  public.referral_exclusions, public.referral_leaderboard_snapshots,
  public.ambassador_auth_audit, public.ambassador_password_reset_requests
  TO service_role;

REVOKE ALL ON FUNCTION public.claim_ambassador_password_reset(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ambassador_password_reset(TEXT) TO service_role;
