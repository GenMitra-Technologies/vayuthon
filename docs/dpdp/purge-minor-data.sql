-- OWNER-RUN ONLY. Do not run until the event retention decision is approved.
-- Keeps the participant row and aggregate count while removing minor/guardian identifiers.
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
