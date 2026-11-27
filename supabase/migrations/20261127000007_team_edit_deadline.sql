BEGIN;

ALTER TABLE public.event_config
  ADD COLUMN team_edits_close_at timestamptz;

CREATE OR REPLACE FUNCTION public.guard_captain_team_change(p_team uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  squad public.teams;
  edits_allowed boolean;
BEGIN
  SELECT * INTO squad FROM public.teams WHERE id = p_team;
  SELECT team_edits_enabled AND (team_edits_close_at IS NULL OR clock_timestamp() < team_edits_close_at)
    INTO edits_allowed
    FROM public.event_config WHERE edition_slug = squad.edition_slug;

  IF edits_allowed IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Team edits are closed.';
  END IF;

  IF squad.status IN ('checked_in', 'cancelled', 'waitlisted')
    OR EXISTS (SELECT 1 FROM public.participants WHERE team_id = p_team AND checked_in_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM public.evaluations WHERE team_id = p_team)
    OR EXISTS (SELECT 1 FROM public.submissions WHERE team_id = p_team)
    OR EXISTS (SELECT 1 FROM public.conduct_marks WHERE team_id = p_team)
    OR EXISTS (SELECT 1 FROM public.jury_finalists WHERE team_id = p_team) THEN
    RAISE EXCEPTION 'This team has event or competition records. Contact event staff for changes';
  END IF;
END;
$$;

COMMIT;
