-- Rollback for 20261109081900_ambassador_role_conflict.sql
ALTER TABLE public.ambassadors
  DROP COLUMN IF EXISTS auth_access_banned_by_ambassador;
