-- OWNER ONLY. Run manually AFTER the Part 1 migration and safe Worker/frontend deployment.
-- Do not publish results. All old portal links become invalid. No rollback to leaked tokens.
BEGIN;
UPDATE public.colleges SET coordinator_access_token = gen_random_uuid()::text, updated_at = now();
COMMIT;
-- Retrieve replacement links only through the authenticated admin College Partnerships UI.
