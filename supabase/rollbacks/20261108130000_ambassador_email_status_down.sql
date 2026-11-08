-- Rollback for 20261108130000_ambassador_email_status.sql
DROP INDEX IF EXISTS idx_ambassadors_email_status;

ALTER TABLE public.ambassadors
  DROP COLUMN IF EXISTS email_sent_at,
  DROP COLUMN IF EXISTS email_error,
  DROP COLUMN IF EXISTS email_status;

