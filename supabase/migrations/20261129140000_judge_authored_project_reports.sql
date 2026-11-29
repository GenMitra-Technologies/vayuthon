BEGIN;

ALTER TABLE public.project_reports
  ADD COLUMN feedback_judge_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN judge_feedback_submitted boolean NOT NULL DEFAULT false;

ALTER FUNCTION public.project_report_operation(text, text, text, uuid, integer, jsonb, text, text, jsonb)
  RENAME TO project_report_lifecycle;

CREATE FUNCTION public.project_report_operation(
  p_edition text, p_action text, p_actor text, p_team uuid DEFAULT NULL,
  p_revision integer DEFAULT NULL, p_notes jsonb DEFAULT NULL, p_reason text DEFAULT NULL,
  p_email text DEFAULT NULL, p_batch jsonb DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  report project_reports%ROWTYPE;
  result jsonb;
  author_notes jsonb;
  has_other_reviewers boolean;
  floor_min_reviews integer;
BEGIN
  IF p_action = 'generate' THEN
    PERFORM project_report_lifecycle(p_edition, p_action, p_actor);
    UPDATE project_reports r
    SET feedback_judge_id = chosen.judge_id,
        judge_feedback_submitted = false,
        revision = r.revision + CASE WHEN r.feedback_judge_id IS NOT NULL OR r.judge_feedback_submitted THEN 1 ELSE 0 END
    FROM (
      SELECT DISTINCT ON (e.team_id) e.team_id, e.judge_id
      FROM evaluations e
      JOIN profiles judge ON judge.id = e.judge_id AND judge.role = 'judge'
      LEFT JOIN jury_rounds jr ON jr.id = e.round_id AND jr.edition_slug = e.edition_slug
      WHERE e.edition_slug = p_edition AND e.status = 'submitted'
      ORDER BY e.team_id, CASE jr.kind WHEN 'final' THEN 0 WHEN 'floor' THEN 1 ELSE 2 END,
        e.created_at, e.id
    ) chosen
    WHERE r.edition_slug = p_edition AND r.team_id = chosen.team_id AND r.status = 'draft'
      AND (r.feedback_judge_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM profiles judge WHERE judge.id = r.feedback_judge_id AND judge.role = 'judge'
      ));
    RETURN project_report_lifecycle(p_edition, 'list', p_actor);
  END IF;

  IF p_action = 'judge_list' THEN
    RETURN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.team_name,
        'title', s.title, 'status', r.status, 'submitted', r.judge_feedback_submitted)
        ORDER BY t.team_name, t.id)
      FROM project_reports r
      JOIN teams t ON t.id = r.team_id AND t.edition_slug = r.edition_slug
      JOIN submissions s ON s.team_id = r.team_id AND s.edition_slug = r.edition_slug
        AND s.status IN ('submitted', 'evaluated')
      WHERE r.edition_slug = p_edition AND r.feedback_judge_id::text = p_actor
    ), '[]'::jsonb);
  END IF;

  IF p_action IN ('judge_detail', 'judge_save', 'save', 'approve') THEN
    IF p_action <> 'judge_detail' THEN
      PERFORM 1 FROM event_config WHERE edition_slug = p_edition FOR UPDATE;
    END IF;
    SELECT * INTO report FROM project_reports WHERE edition_slug = p_edition AND team_id = p_team FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Generate the draft first.'; END IF;

    IF p_action IN ('judge_detail', 'judge_save') AND report.feedback_judge_id::text IS DISTINCT FROM p_actor THEN
      RAISE EXCEPTION 'You are not the assigned report judge.' USING ERRCODE = '42501';
    END IF;
    IF p_action IN ('save', 'approve') AND (NOT report.judge_feedback_submitted OR report.feedback_judge_id IS NULL) THEN
      RAISE EXCEPTION 'The assigned judge must submit the report feedback before it can be edited or approved.';
    END IF;
    IF p_action IN ('save', 'judge_save') AND EXISTS (
      SELECT 1 FROM unnest(ARRAY['strengths', 'improvements', 'nextSteps']) AS field
      WHERE jsonb_typeof(p_notes->field) IS DISTINCT FROM 'string'
        OR length(btrim(p_notes->>field)) NOT BETWEEN 1 AND 700
    ) THEN
      RAISE EXCEPTION 'Complete all three report feedback fields.';
    END IF;

    IF p_action IN ('save', 'approve') THEN
      IF p_action = 'approve' THEN
        RETURN project_report_lifecycle(p_edition, p_action, p_actor, p_team, p_revision, report.notes);
      END IF;
      RETURN project_report_lifecycle(p_edition, p_action, p_actor, p_team, p_revision, p_notes);
    END IF;

    IF project_report_source(p_edition, p_team) IS NULL THEN
      RAISE EXCEPTION 'The project submission is unavailable.';
    END IF;

    IF p_action = 'judge_save' THEN
      IF report.status <> 'draft' THEN RAISE EXCEPTION 'Only drafts can receive judge feedback.'; END IF;
      IF EXISTS (SELECT 1 FROM jury_rounds WHERE edition_slug = p_edition AND status = 'open') THEN
        RAISE EXCEPTION 'Close active judging before submitting report feedback.';
      END IF;
      UPDATE project_reports SET judge_feedback_submitted = true
        WHERE edition_slug = p_edition AND team_id = p_team;
      -- The lifecycle function checks the revision and records the judge's submission in history.
      result := project_report_lifecycle(p_edition, 'save', p_actor, p_team, p_revision, p_notes);
      RETURN jsonb_build_object('revision', result->'revision');
    END IF;

    result := project_report_lifecycle(p_edition, 'detail', p_actor, p_team);
    IF NOT report.judge_feedback_submitted AND report.status = 'draft' THEN
      SELECT jsonb_build_object(
        'strengths', left(coalesce(e.feedback_strengths, ''), 700),
        'improvements', left(coalesce(e.feedback_improvements, ''), 700),
        'nextSteps', left(coalesce(e.feedback_next_steps, ''), 700)
      ) INTO author_notes
      FROM evaluations e
      LEFT JOIN jury_rounds jr ON jr.id = e.round_id AND jr.edition_slug = e.edition_slug
      WHERE e.edition_slug = p_edition AND e.team_id = p_team
        AND e.judge_id = report.feedback_judge_id AND e.status = 'submitted'
      ORDER BY CASE jr.kind WHEN 'final' THEN 0 WHEN 'floor' THEN 1 ELSE 2 END, e.created_at, e.id
      LIMIT 1;
      result := jsonb_set(result, '{report,notes}', coalesce(author_notes, '{}'::jsonb));
    END IF;
    SELECT count(DISTINCT judge_id) > 1 INTO has_other_reviewers
      FROM evaluations WHERE edition_slug = p_edition AND team_id = p_team AND status = 'submitted';
    result := result || jsonb_build_object('hasOtherReviewers', has_other_reviewers);
  ELSE
    result := project_report_lifecycle(p_edition, p_action, p_actor, p_team, p_revision, p_notes, p_reason, p_email, p_batch);
  END IF;

  IF p_action IN ('detail', 'judge_detail', 'read') AND jsonb_typeof(result->'project') = 'object' THEN
    SELECT min_reviews INTO floor_min_reviews
      FROM jury_rounds WHERE edition_slug = p_edition AND kind = 'floor';
    IF FOUND THEN
      result := jsonb_set(result, '{project,floorMinReviews}', to_jsonb(floor_min_reviews));
    END IF;
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.project_report_operation(text, text, text, uuid, integer, jsonb, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.project_report_operation(text, text, text, uuid, integer, jsonb, text, text, jsonb)
  TO service_role;

COMMIT;
