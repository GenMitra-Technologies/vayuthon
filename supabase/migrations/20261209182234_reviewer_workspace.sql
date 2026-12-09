ALTER TABLE public.staff_role_grants
  DROP CONSTRAINT IF EXISTS staff_role_grants_role_check;
ALTER TABLE public.staff_role_grants
  ADD CONSTRAINT staff_role_grants_role_check
  CHECK (role IN ('admin', 'judge', 'reviewer', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'));

ALTER TABLE public.staff_role_grant_audit
  DROP CONSTRAINT staff_role_grant_audit_role_check,
  ADD CONSTRAINT staff_role_grant_audit_role_check
  CHECK (role IN ('super_admin', 'admin', 'judge', 'reviewer', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'));

CREATE OR REPLACE FUNCTION public.set_staff_role_grant(
  p_profile_id uuid, p_role public.app_role, p_granted boolean, p_actor_id text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  primary_role public.app_role;
BEGIN
  SELECT role INTO primary_role FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND
    OR primary_role IN ('admin', 'super_admin')
    OR p_role IS NULL OR p_role NOT IN ('admin', 'judge', 'reviewer', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador')
    OR p_granted IS NULL OR (p_granted AND primary_role = p_role) THEN
    RETURN false;
  END IF;

  IF p_granted THEN
    INSERT INTO public.staff_role_grants (profile_id, role)
    VALUES (p_profile_id, p_role) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.staff_role_grants WHERE profile_id = p_profile_id AND role = p_role;
  END IF;
  IF FOUND THEN
    INSERT INTO public.staff_role_grant_audit (profile_id, role, granted, actor_id)
    VALUES (p_profile_id, p_role, p_granted, p_actor_id);
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_staff_role_grant(uuid, public.app_role, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_staff_role_grant(uuid, public.app_role, boolean, text) TO service_role;

-- Research is per reviewer and team. The API never reads another author's notes.
CREATE TABLE public.reviewer_research_summaries (
  reviewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  problem_statement text NOT NULL,
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 6000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reviewer_id, team_id)
);
CREATE INDEX reviewer_research_summaries_team_idx ON public.reviewer_research_summaries (team_id);
ALTER TABLE public.reviewer_research_summaries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reviewer_research_summaries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.reviewer_research_summaries TO service_role;

-- Require the assigned role, current team eligibility and the statement shown
-- in the editor. Serialize with role changes and edits to the statement.
CREATE FUNCTION public.save_reviewer_research(
  p_actor uuid, p_team uuid, p_edition text, p_statement text, p_summary text, p_revision integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  actor_role public.app_role;
  current_statement text;
  saved public.reviewer_research_summaries;
BEGIN
  SELECT role INTO actor_role FROM public.profiles WHERE id = p_actor FOR SHARE;
  IF NOT FOUND OR (actor_role <> 'reviewer' AND NOT EXISTS (
    SELECT 1 FROM public.staff_role_grants WHERE profile_id = p_actor AND role = 'reviewer'
  )) THEN
    RAISE EXCEPTION 'Reviewer access required' USING ERRCODE = '42501';
  END IF;

  SELECT problem_statement_title INTO current_statement FROM public.teams
    WHERE id = p_team AND edition_slug = p_edition AND status IN ('confirmed', 'checked_in')
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not available' USING ERRCODE = 'P0002';
  END IF;
  IF p_statement IS DISTINCT FROM current_statement THEN
    RAISE EXCEPTION 'The problem statement changed. Reload it before saving.' USING ERRCODE = 'P0001';
  END IF;

  IF p_revision = 0 THEN
    INSERT INTO public.reviewer_research_summaries (reviewer_id, team_id, problem_statement, summary)
      VALUES (p_actor, p_team, current_statement, btrim(p_summary))
      ON CONFLICT (reviewer_id, team_id) DO NOTHING RETURNING * INTO saved;
  ELSE
    UPDATE public.reviewer_research_summaries
      SET summary = btrim(p_summary), problem_statement = current_statement, revision = revision + 1, updated_at = now()
      WHERE reviewer_id = p_actor AND team_id = p_team AND revision = p_revision RETURNING * INTO saved;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A newer summary exists. Reload it before saving.' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object('summary', saved.summary, 'problemStatement', saved.problem_statement,
    'revision', saved.revision, 'updatedAt', saved.updated_at);
END;
$$;
REVOKE ALL ON FUNCTION public.save_reviewer_research(uuid, uuid, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_reviewer_research(uuid, uuid, text, text, text, integer) TO service_role;
