CREATE TABLE IF NOT EXISTS public.coordinator_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  coordinator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_type TEXT NOT NULL CHECK (assignment_type IN ('zone', 'shift', 'session', 'volunteers', 'resources', 'announcements')),
  zone TEXT NOT NULL DEFAULT '',
  shift_start TIMESTAMPTZ,
  shift_end TIMESTAMPTZ,
  instructions TEXT NOT NULL CHECK (char_length(instructions) BETWEEN 3 AND 1500),
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'in_progress', 'done', 'blocked')),
  completion_note TEXT CHECK (completion_note IS NULL OR char_length(completion_note) <= 1000),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (shift_end IS NULL OR shift_start IS NULL OR shift_end > shift_start)
);
CREATE INDEX IF NOT EXISTS idx_coordinator_assignments_assignee_status
  ON public.coordinator_assignments(coordinator_id, status, shift_start);
CREATE INDEX IF NOT EXISTS idx_coordinator_assignments_edition_status
  ON public.coordinator_assignments(edition_slug, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.operational_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 3 AND 2000),
  zone TEXT NOT NULL DEFAULT '',
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  reported_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note TEXT CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_operational_incidents_edition_status
  ON public.operational_incidents(edition_slug, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_operational_incidents_assignee
  ON public.operational_incidents(assigned_to, status, created_at DESC);

ALTER TABLE public.coordinator_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.operational_incidents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coordinator_assignments, public.operational_incidents FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.coordinator_assignments, public.operational_incidents TO service_role;
