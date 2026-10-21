-- Tasks may be prepared before a coordinator is selected, then reassigned or
-- returned to the unassigned queue without deleting the operational record.
ALTER TABLE public.coordinator_assignments
  ALTER COLUMN coordinator_id DROP NOT NULL;

-- A deleted coordinator account must not delete the task; it goes back to the
-- queue for an administrator to assign again.
ALTER TABLE public.coordinator_assignments
  DROP CONSTRAINT IF EXISTS coordinator_assignments_coordinator_id_fkey;
ALTER TABLE public.coordinator_assignments
  ADD CONSTRAINT coordinator_assignments_coordinator_id_fkey
  FOREIGN KEY (coordinator_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.coordinator_assignments
  DROP CONSTRAINT IF EXISTS coordinator_assignments_status_check;
ALTER TABLE public.coordinator_assignments
  ADD CONSTRAINT coordinator_assignments_status_check
  CHECK (status IN ('unassigned', 'assigned', 'in_progress', 'done', 'blocked'));
