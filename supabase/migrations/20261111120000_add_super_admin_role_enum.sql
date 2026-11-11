-- Add 'super_admin' role to public.app_role enum.
-- Isolated in its own migration so PostgreSQL commits the new enum value
-- before subsequent migrations reference 'super_admin' in functions or policies.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';

