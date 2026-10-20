-- Scoped staff access: mentors and jury only access teams explicitly assigned.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'onboarder';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'coordinator';

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS spot_registration_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spot_registration_fee NUMERIC(10, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS checkin_token UUID NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_checkin_token
  ON public.participants(checkin_token);

CREATE TABLE IF NOT EXISTS public.team_staff_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_type TEXT NOT NULL CHECK (assignment_type IN ('mentor', 'jury')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(team_id, staff_id, assignment_type)
);

CREATE INDEX IF NOT EXISTS idx_team_staff_assignments_staff_type
  ON public.team_staff_assignments(staff_id, assignment_type, team_id);

CREATE INDEX IF NOT EXISTS idx_team_staff_assignments_team_type
  ON public.team_staff_assignments(team_id, assignment_type);

ALTER TABLE public.team_staff_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_staff_assignments FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.team_staff_assignments TO service_role;

-- The browser talks to the API worker, never directly to these operational
-- tables. This removes the old broad authenticated grants as an alternate
-- path around API assignment and stage checks.
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.evaluations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.profiles, public.evaluations, public.submissions TO service_role;
