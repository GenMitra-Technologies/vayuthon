-- Rollback for 20261109071836_ambassador_auth_auth_access.sql
DROP FUNCTION IF EXISTS public.claim_ambassador_password_reset(TEXT);
DROP TABLE IF EXISTS public.ambassador_password_reset_requests;
DROP TABLE IF EXISTS public.ambassador_auth_audit;

ALTER TABLE public.ambassador_milestone_events
  DROP CONSTRAINT IF EXISTS ambassador_milestone_events_email_status_check;
UPDATE public.ambassador_milestone_events SET email_status = 'pending' WHERE email_status = 'skipped';
ALTER TABLE public.ambassador_milestone_events
  ADD CONSTRAINT ambassador_milestone_events_email_status_check
  CHECK (email_status IN ('pending', 'sent', 'failed'));

ALTER TABLE public.event_config
  DROP COLUMN IF EXISTS ambassador_self_service_password_reset_enabled,
  DROP COLUMN IF EXISTS ambassador_milestone_emails_enabled,
  DROP COLUMN IF EXISTS ambassador_application_ack_enabled;

ALTER TABLE public.ambassadors
  DROP CONSTRAINT IF EXISTS ambassadors_auth_user_id_fkey;
DROP INDEX IF EXISTS public.idx_ambassadors_auth_user_id;
ALTER TABLE public.ambassadors DROP COLUMN IF EXISTS auth_user_id;
