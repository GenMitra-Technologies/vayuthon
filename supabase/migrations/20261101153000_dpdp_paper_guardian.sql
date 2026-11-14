-- Paper-form model: staff alone set age_category at the entrance.
ALTER TABLE public.participants DROP CONSTRAINT IF EXISTS participants_minor_shape_check;
DROP TRIGGER IF EXISTS participants_enforce_minor_age ON public.participants;
DROP FUNCTION IF EXISTS public.enforce_minor_age_on_event_date();
ALTER TABLE public.participants ADD COLUMN IF NOT EXISTS under13_flagged_at timestamptz;
ALTER TABLE public.participants ALTER COLUMN guardian_confirmation_status SET DEFAULT 'not_required';
-- Historical guardian columns intentionally remain for retention/purge; new code does not read or write them.;
