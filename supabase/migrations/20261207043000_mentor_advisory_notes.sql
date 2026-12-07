-- A private, per-mentor note that lives only as long as that assignment.
-- Keep it separate from team_staff_assignments so generic assignment responses
-- (including older deployed workers) cannot include its contents.
CREATE TABLE public.mentor_advisory_notes (
  team_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  assignment_type text NOT NULL DEFAULT 'mentor' CHECK (assignment_type = 'mentor'),
  note text NOT NULL CHECK (char_length(note) <= 2000),
  PRIMARY KEY (staff_id, team_id),
  FOREIGN KEY (team_id, staff_id, assignment_type)
    REFERENCES public.team_staff_assignments (team_id, staff_id, assignment_type)
    ON DELETE CASCADE
);
ALTER TABLE public.mentor_advisory_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mentor_advisory_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.mentor_advisory_notes TO service_role;
