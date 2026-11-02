-- First run approved docs/dpdp/purge-conduct-data.sql to redact linked conduct records.
-- OWNER-RUN ONLY. Do not run until the event retention decision is approved.
-- Schedule: minor_data_delete_after = event end + 30 days.
-- Keeps the participant row and aggregate count while removing minor/guardian identifiers,
-- minor guardian phone calls, phone reveal audit rows, and purging under-13 flagged records.
--
-- ==============================================================================
-- RUNBOOK & DRY-RUN INSTRUCTIONS
-- ==============================================================================
-- Step 1: Run the DRY-RUN queries first to inspect the record counts that will be affected.
-- Step 2: Ensure the retention window has passed (event date + 30 days).
-- Step 3: Run the PURGE TRANSACTION within a BEGIN / COMMIT block.
-- Step 4: Verify counts are 0 in the post-purge check.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. DRY-RUN INSPECTION (Read-only count check - safe to execute any time)
-- ------------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM public.phone_reveal_audit WHERE call_id IN (
     SELECT c.id FROM public.minor_guardian_calls c
     JOIN public.participants p ON p.id = c.participant_id
     WHERE (p.age_category = 'minor' OR p.under13_flagged_at IS NOT NULL)
       AND p.minor_data_delete_after IS NOT NULL
       AND p.minor_data_delete_after < CURRENT_DATE
  )) AS dry_run_phone_reveal_audits_to_purge,

  (SELECT count(*) FROM public.minor_guardian_calls WHERE participant_id IN (
     SELECT p.id FROM public.participants p
     WHERE (p.age_category = 'minor' OR p.under13_flagged_at IS NOT NULL)
       AND p.minor_data_delete_after IS NOT NULL
       AND p.minor_data_delete_after < CURRENT_DATE
  )) AS dry_run_minor_guardian_calls_to_purge,

  (SELECT count(*) FROM public.participants
   WHERE age_category = 'minor'
     AND minor_data_delete_after IS NOT NULL
     AND minor_data_delete_after < CURRENT_DATE
  ) AS dry_run_minors_to_anonymize,

  (SELECT count(*) FROM public.participants
   WHERE under13_flagged_at IS NOT NULL
     AND minor_data_delete_after IS NOT NULL
     AND minor_data_delete_after < CURRENT_DATE
  ) AS dry_run_under13_to_purge;

-- ------------------------------------------------------------------------------
-- 2. LIVE PURGE EXECUTION (Run inside a transaction)
-- ------------------------------------------------------------------------------
BEGIN;

-- Purge phone reveal audit rows tied to expired minor guardian calls
DELETE FROM public.phone_reveal_audit
WHERE call_id IN (
  SELECT c.id FROM public.minor_guardian_calls c
  JOIN public.participants p ON p.id = c.participant_id
  WHERE (p.age_category = 'minor' OR p.under13_flagged_at IS NOT NULL)
    AND p.minor_data_delete_after IS NOT NULL
    AND p.minor_data_delete_after < CURRENT_DATE
);

-- Purge minor guardian calls (call dialogue, notes, masked and stored phones)
DELETE FROM public.minor_guardian_calls
WHERE participant_id IN (
  SELECT p.id FROM public.participants p
  WHERE (p.age_category = 'minor' OR p.under13_flagged_at IS NOT NULL)
    AND p.minor_data_delete_after IS NOT NULL
    AND p.minor_data_delete_after < CURRENT_DATE
);

-- Anonymize minor participant identifiers while preserving statistical event participation count
UPDATE public.participants
SET date_of_birth = NULL,
    guardian_name = NULL,
    guardian_relationship = NULL,
    guardian_phone = NULL,
    guardian_confirmation_token_hash = NULL,
    guardian_confirmation_expires_at = NULL,
    guardian_confirmation_ip_hash = NULL,
    guardian_id_type = NULL,
    guardian_verified_in_person_at = NULL,
    guardian_verified_in_person_by = NULL
WHERE age_category = 'minor'
  AND minor_data_delete_after IS NOT NULL
  AND minor_data_delete_after < CURRENT_DATE;

-- Purge under-13 participant records flagged at entrance
UPDATE public.participants
SET name = 'Purged Ineligible Participant',
    email = 'purged-' || id || '@purged.local',
    phone = NULL,
    date_of_birth = NULL,
    college = 'Ineligible (Under 13)',
    guardian_name = NULL,
    guardian_relationship = NULL,
    guardian_phone = NULL,
    guardian_id_type = NULL,
    guardian_verified_in_person_at = NULL,
    guardian_verified_in_person_by = NULL
WHERE under13_flagged_at IS NOT NULL
  AND minor_data_delete_after IS NOT NULL
  AND minor_data_delete_after < CURRENT_DATE;

COMMIT;

