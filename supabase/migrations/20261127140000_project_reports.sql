BEGIN;

CREATE OR REPLACE FUNCTION public.workflow_email_enabled(config public.event_config, event_type text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN event_type = 'project_report_ready' THEN config.status IN ('RESULTS_PUBLISHED', 'ARCHIVED') AND config.feedback_released
    WHEN event_type = 'waitlist_signup' THEN true
    WHEN event_type = 'accommodation_pending' THEN config.accommodation_received_emails_enabled
    WHEN event_type = 'accommodation_approved' THEN config.accommodation_approved_emails_enabled
    WHEN event_type = 'accommodation_on_hold' THEN config.accommodation_on_hold_emails_enabled
    WHEN event_type = 'team_edit_deadline' THEN config.team_deadline_emails_enabled
    WHEN starts_with(event_type, 'team_join_') THEN config.team_join_emails_enabled
    WHEN starts_with(event_type, 'team_transfer_') THEN config.team_transfer_emails_enabled
    WHEN starts_with(event_type, 'team_captain_') THEN config.team_handover_emails_enabled
    ELSE false
  END;
$$;


CREATE TABLE public.project_reports (
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'published')),
  notes jsonb NOT NULL DEFAULT '{}',
  snapshot jsonb,
  revision integer NOT NULL DEFAULT 0,
  published_at timestamptz,
  notification_job_id bigint REFERENCES public.workflow_email_queue(id) ON DELETE SET NULL,
  updated_by text NOT NULL,
  PRIMARY KEY (edition_slug, team_id)
);
ALTER TABLE public.project_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_reports FROM PUBLIC, anon, authenticated;

CREATE TABLE public.project_report_history (
  edition_slug text NOT NULL,
  team_id uuid NOT NULL,
  revision integer NOT NULL,
  action text NOT NULL,
  actor text NOT NULL,
  reason text,
  report jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_slug, team_id, revision),
  FOREIGN KEY (edition_slug, team_id) REFERENCES public.project_reports ON DELETE CASCADE
);
ALTER TABLE public.project_report_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_report_history FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.project_report_source(p_edition text, p_team uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
BEGIN
  RETURN (SELECT jsonb_build_object(
    'teamName', t.team_name,
    'title', s.title,
    'summary', s.summary,
    'artifacts', jsonb_strip_nulls(jsonb_build_object(
      'Repository', s.github_url, 'Source archive', s.source_archive_url,
      'Walkthrough video', s.demo_video_url, 'Live demo', s.live_demo_url,
      'Project evidence', s.evidence_url, 'Pitch deck', s.pitch_deck_url,
      'Documentation', (SELECT d.documentation_url FROM project_documentation_submissions d
        WHERE d.team_id = t.id AND d.edition_slug = p_edition AND d.status IN ('submitted', 'reviewed'))
    )),
    'resultsSummary', s.results_summary,
    'rounds', COALESCE((
      SELECT jsonb_agg(to_jsonb(scores) ORDER BY CASE scores.kind WHEN 'floor' THEN 0 WHEN 'final' THEN 1 ELSE 2 END)
      FROM (
        SELECT COALESCE(r.kind, 'legacy') AS kind, count(*) AS count,
          round(avg(e.score_innovation), 1) AS innovation,
          round(avg(e.score_feasibility), 1) AS execution,
          round(avg(e.score_presentation), 1) AS demonstration,
          round(avg(e.score_impact), 1) AS impact,
          round(avg(e.score_innovation + e.score_feasibility + e.score_presentation + e.score_impact), 1) AS total
        FROM evaluations e
        LEFT JOIN jury_rounds r ON r.id = e.round_id AND r.edition_slug = e.edition_slug
        WHERE e.team_id = p_team AND e.edition_slug = p_edition AND e.status = 'submitted'
        GROUP BY COALESCE(r.kind, 'legacy')
      ) scores
    ), '[]'::jsonb)
  )
  FROM teams t JOIN submissions s ON s.team_id = t.id AND s.edition_slug = t.edition_slug
  WHERE t.id = p_team AND t.edition_slug = p_edition AND s.status IN ('submitted', 'evaluated'));
END;
$$;

CREATE FUNCTION public.project_report_operation(
  p_edition text, p_action text, p_actor text, p_team uuid DEFAULT NULL,
  p_revision integer DEFAULT NULL, p_notes jsonb DEFAULT NULL, p_reason text DEFAULT NULL, p_email text DEFAULT NULL,
  p_batch jsonb DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  config event_config%ROWTYPE;
  report project_reports%ROWTYPE;
  source jsonb;
  can_publish boolean;
  entry jsonb;
  published_count integer := 0;
  failures jsonb := '[]'::jsonb;
BEGIN
  IF p_action = 'publish_batch' THEN
    FOR entry IN SELECT value FROM jsonb_array_elements(p_batch) LOOP
      BEGIN
        PERFORM project_report_operation(p_edition, 'publish', p_actor, (entry->>'teamId')::uuid, (entry->>'revision')::integer);
        published_count := published_count + 1;
      EXCEPTION WHEN raise_exception THEN
        failures := failures || jsonb_build_array(jsonb_build_object('teamId', entry->>'teamId', 'error', SQLERRM));
      END;
    END LOOP;
    RETURN jsonb_build_object('publishedCount', published_count, 'failures', failures);
  END IF;

  IF p_action IN ('generate', 'approve', 'publish', 'correct', 'save', 'notify') THEN
    SELECT * INTO config FROM event_config WHERE edition_slug = p_edition FOR UPDATE;
  ELSE
    SELECT * INTO config FROM event_config WHERE edition_slug = p_edition;
  END IF;
  can_publish := COALESCE(config.status IN ('RESULTS_PUBLISHED', 'ARCHIVED') AND config.feedback_released, false);
  IF p_action = 'read' THEN
    RETURN (SELECT jsonb_build_object('project', r.snapshot, 'notes', r.notes, 'publishedAt', r.published_at)
      FROM project_reports r JOIN teams t ON t.id = r.team_id AND t.edition_slug = r.edition_slug
      WHERE r.edition_slug = p_edition AND r.team_id = p_team AND r.status = 'published' AND can_publish
        AND (t.captain_user_id::text = p_actor OR lower(btrim(t.captain_email)) = p_email OR EXISTS (
          SELECT 1 FROM participants member WHERE member.team_id = t.id AND member.edition_slug = p_edition
            AND (member.user_id::text = p_actor OR lower(btrim(member.email)) = p_email)
        )));
  END IF;

  IF p_action = 'generate' THEN
    IF EXISTS (SELECT 1 FROM jury_rounds WHERE edition_slug = p_edition AND status = 'open') THEN
      RAISE EXCEPTION 'Close active judging before generating report drafts.';
    END IF;
    INSERT INTO project_reports (edition_slug, team_id, updated_by)
      SELECT p_edition, t.id, p_actor FROM teams t JOIN submissions s
        ON s.team_id = t.id AND s.edition_slug = t.edition_slug
      WHERE t.edition_slug = p_edition AND s.status IN ('submitted', 'evaluated')
      ON CONFLICT DO NOTHING;
  END IF;

  IF p_action IN ('list', 'generate') THEN
    RETURN jsonb_build_object('canPublish', can_publish, 'squads', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.team_name, 'title', s.title, 'revision', r.revision,
        'status', COALESCE(r.status, 'missing'), 'notifiedAt', job.sent_at,
        'notificationStatus', CASE WHEN job.sent_at IS NOT NULL THEN 'sent'
          WHEN job.suppressed_at IS NOT NULL OR (job.attempts >= 5 AND job.available_at <= now()) THEN 'failed'
          WHEN job.id IS NOT NULL THEN 'queued' ELSE 'missing' END
      ) ORDER BY t.team_name, t.id)
      FROM teams t JOIN submissions s ON s.team_id = t.id AND s.edition_slug = t.edition_slug
      LEFT JOIN project_reports r ON r.team_id = t.id AND r.edition_slug = t.edition_slug
      LEFT JOIN workflow_email_queue job ON job.id = r.notification_job_id
      WHERE t.edition_slug = p_edition AND s.status IN ('submitted', 'evaluated')
    ), '[]'::jsonb));
  END IF;

  SELECT * INTO report FROM project_reports WHERE edition_slug = p_edition AND team_id = p_team FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Generate the draft first.'; END IF;

  IF p_action = 'detail' THEN
    RETURN jsonb_build_object('report', to_jsonb(report), 'project', COALESCE(report.snapshot, project_report_source(p_edition, p_team)),
      'comments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'round', COALESCE(r.kind, 'legacy'), 'strengths', e.feedback_strengths,
        'improvements', e.feedback_improvements, 'nextSteps', e.feedback_next_steps
      ) ORDER BY e.created_at, e.id)
      FROM evaluations e LEFT JOIN jury_rounds r ON r.id = e.round_id AND r.edition_slug = e.edition_slug
      WHERE e.edition_slug = p_edition AND e.team_id = p_team AND e.status = 'submitted'), '[]'::jsonb));
  END IF;

  IF report.revision IS DISTINCT FROM p_revision THEN
    RAISE EXCEPTION 'This report changed. Reload it before saving.';
  END IF;

  CASE p_action
    WHEN 'save' THEN
      IF report.status <> 'draft' THEN RAISE EXCEPTION 'Only drafts can be edited.'; END IF;
      report.notes := p_notes;
    WHEN 'approve' THEN
      IF report.status <> 'draft' THEN RAISE EXCEPTION 'Only drafts can be approved.'; END IF;
      IF EXISTS (SELECT 1 FROM jury_rounds WHERE edition_slug = p_edition AND status = 'open') THEN
        RAISE EXCEPTION 'Close active judging before approving reports.';
      END IF;
      IF length(btrim(COALESCE(p_notes->>'strengths', ''))) = 0
        OR length(btrim(COALESCE(p_notes->>'improvements', ''))) = 0
        OR length(btrim(COALESCE(p_notes->>'nextSteps', ''))) = 0 THEN
        RAISE EXCEPTION 'Complete strengths, improvements and next steps before approval.';
      END IF;
      report.snapshot := project_report_source(p_edition, p_team);
      IF report.snapshot IS NULL THEN RAISE EXCEPTION 'The project submission is unavailable.'; END IF;
      report.notes := p_notes;
      report.status := 'approved';
    WHEN 'publish' THEN
      IF NOT can_publish THEN RAISE EXCEPTION 'Publish official results and release judge feedback first.'; END IF;
      IF report.status <> 'approved' THEN RAISE EXCEPTION 'Approve the report before publishing.'; END IF;
      source := project_report_source(p_edition, p_team);
      IF report.snapshot IS DISTINCT FROM source THEN
        RAISE EXCEPTION 'Project or scores changed after approval. Reopen the draft and review it again.';
      END IF;
      report.status := 'published';
      report.published_at := now();
    WHEN 'reopen' THEN
      IF report.status <> 'approved' THEN RAISE EXCEPTION 'Only approved reports can be reopened.'; END IF;
      report.status := 'draft';
      report.snapshot := NULL;
    WHEN 'correct' THEN
      IF NOT can_publish OR report.status <> 'published' THEN RAISE EXCEPTION 'Only released reports can be corrected.'; END IF;
      IF length(btrim(COALESCE(p_reason, ''))) < 5
        OR length(btrim(COALESCE(p_notes->>'strengths', ''))) = 0
        OR length(btrim(COALESCE(p_notes->>'improvements', ''))) = 0
        OR length(btrim(COALESCE(p_notes->>'nextSteps', ''))) = 0 THEN
        RAISE EXCEPTION 'Complete the feedback and supply a correction reason.';
      END IF;
      report.notes := p_notes;
    WHEN 'notify' THEN
      IF NOT can_publish OR report.status <> 'published' THEN
        RAISE EXCEPTION 'Publish the report before retrying notification.';
      END IF;
      IF report.notification_job_id IS NOT NULL THEN
        UPDATE workflow_email_queue SET attempts = 0, available_at = now(), suppressed_at = NULL,
          recipient = (SELECT lower(btrim(captain_email)) FROM teams WHERE id = p_team)
          WHERE id = report.notification_job_id AND sent_at IS NULL
            AND (suppressed_at IS NOT NULL OR (attempts >= 5 AND available_at <= now()))
            AND EXISTS (SELECT 1 FROM teams WHERE id = p_team AND nullif(btrim(captain_email), '') IS NOT NULL);
        IF NOT FOUND THEN RAISE EXCEPTION 'The email is already queued or sent, or the squad lead has no email.'; END IF;
      END IF;
    ELSE
      RAISE EXCEPTION 'Unknown project report action.';
  END CASE;

  IF p_action IN ('publish', 'correct') OR (p_action = 'notify' AND report.notification_job_id IS NULL) THEN
    IF p_action = 'correct' AND report.notification_job_id IS NOT NULL THEN
      UPDATE workflow_email_queue SET suppressed_at = now()
        WHERE id = report.notification_job_id AND sent_at IS NULL;
    END IF;
    INSERT INTO workflow_email_queue (team_id, edition_slug, team_name, recipient, event_type)
      SELECT id, edition_slug, team_name, lower(btrim(captain_email)), 'project_report_ready'
      FROM teams WHERE id = p_team AND edition_slug = p_edition AND nullif(btrim(captain_email), '') IS NOT NULL
      RETURNING id INTO report.notification_job_id;
    IF p_action = 'notify' AND report.notification_job_id IS NULL THEN
      RAISE EXCEPTION 'The squad lead has no email.';
    END IF;
  END IF;

  UPDATE project_reports SET status = report.status, notes = report.notes,
    snapshot = report.snapshot, published_at = report.published_at, notification_job_id = report.notification_job_id,
    revision = report.revision + 1, updated_by = p_actor
    WHERE edition_slug = p_edition AND team_id = p_team RETURNING * INTO report;
  INSERT INTO project_report_history (edition_slug, team_id, revision, action, actor, reason, report)
    VALUES (p_edition, p_team, report.revision, p_action, p_actor, p_reason, to_jsonb(report));
  RETURN to_jsonb(report);
END;
$$;

GRANT SELECT, INSERT, UPDATE ON public.project_reports TO service_role;
GRANT INSERT ON public.project_report_history TO service_role;

REVOKE ALL ON FUNCTION public.project_report_source(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.project_report_operation(text, text, text, uuid, integer, jsonb, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.project_report_source(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.project_report_operation(text, text, text, uuid, integer, jsonb, text, text, jsonb) TO service_role;

COMMIT;
