BEGIN;

ALTER TABLE public.event_config
  ADD COLUMN team_join_emails_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN team_transfer_emails_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN team_handover_emails_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN team_deadline_emails_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN accommodation_received_emails_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN accommodation_approved_emails_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN accommodation_on_hold_emails_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE public.workflow_email_queue ADD COLUMN suppressed_at timestamptz;

CREATE FUNCTION public.workflow_email_enabled(config public.event_config, event_type text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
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

CREATE FUNCTION public.suppress_new_workflow_email()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.event_config AS config
    WHERE config.edition_slug = NEW.edition_slug AND public.workflow_email_enabled(config, NEW.event_type)
  ) THEN
    NEW.suppressed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER suppress_new_workflow_email
  BEFORE INSERT ON public.workflow_email_queue
  FOR EACH ROW EXECUTE FUNCTION public.suppress_new_workflow_email();

CREATE FUNCTION public.suppress_queued_workflow_emails()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.workflow_email_queue AS job
  SET suppressed_at = now()
  WHERE job.edition_slug = NEW.edition_slug AND job.sent_at IS NULL AND job.suppressed_at IS NULL
    AND NOT public.workflow_email_enabled(NEW, job.event_type);
  RETURN NEW;
END;
$$;

CREATE TRIGGER suppress_queued_workflow_emails
  AFTER UPDATE OF team_join_emails_enabled, team_transfer_emails_enabled, team_handover_emails_enabled,
    team_deadline_emails_enabled, accommodation_received_emails_enabled, accommodation_approved_emails_enabled,
    accommodation_on_hold_emails_enabled ON public.event_config
  FOR EACH ROW EXECUTE FUNCTION public.suppress_queued_workflow_emails();

REVOKE ALL ON FUNCTION public.workflow_email_enabled(public.event_config, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.suppress_new_workflow_email() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.suppress_queued_workflow_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.workflow_email_enabled(public.event_config, text) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_workflow_emails(p_edition text)
RETURNS SETOF public.workflow_email_queue
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH due AS (
    SELECT job.id FROM public.workflow_email_queue AS job
    JOIN public.event_config AS config ON config.edition_slug = job.edition_slug
    JOIN public.teams AS team ON team.id = job.team_id
    WHERE job.edition_slug = p_edition AND job.sent_at IS NULL
      AND job.suppressed_at IS NULL AND public.workflow_email_enabled(config, job.event_type)
      AND job.attempts < 5 AND job.available_at <= now()
      AND (
        job.deadline IS NULL OR (
          job.deadline > now() AND team.status NOT IN ('cancelled', 'waitlisted')
          AND lower(trim(team.captain_email)) = job.recipient
          AND job.event_type = 'team_edit_deadline'
          AND config.team_edits_enabled AND config.team_edits_close_at = job.deadline
        )
      )
    ORDER BY job.available_at, job.id
    LIMIT 25
    FOR UPDATE OF job SKIP LOCKED
  )
  UPDATE public.workflow_email_queue AS job
  SET attempts = job.attempts + 1, available_at = now() + interval '15 minutes'
  FROM due WHERE job.id = due.id
  RETURNING job.*;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_deadline_emails(p_edition text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.workflow_email_queue (team_id, edition_slug, team_name, recipient, event_type, deadline)
  SELECT team.id, team.edition_slug, team.team_name, lower(trim(team.captain_email)),
    'team_edit_deadline', config.team_edits_close_at
  FROM public.teams AS team
  JOIN public.event_config AS config ON config.edition_slug = team.edition_slug
  WHERE team.edition_slug = p_edition AND team.status NOT IN ('cancelled', 'waitlisted')
    AND trim(team.captain_email) <> '' AND config.team_edits_enabled AND config.team_deadline_emails_enabled
    AND config.team_edits_close_at > now()
    AND config.team_edits_close_at <= now() + interval '24 hours'
  ON CONFLICT (team_id, event_type, deadline) DO NOTHING;
$$;

COMMIT;
