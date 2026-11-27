BEGIN;

ALTER TABLE public.workflow_email_queue
  ALTER COLUMN team_id DROP NOT NULL,
  ADD COLUMN waitlist_id uuid UNIQUE REFERENCES public.registration_waitlist(id) ON DELETE CASCADE,
  ADD CONSTRAINT workflow_email_source_check CHECK (
    (event_type = 'waitlist_signup' AND waitlist_id IS NOT NULL AND team_id IS NULL)
    OR (event_type <> 'waitlist_signup' AND waitlist_id IS NULL AND team_id IS NOT NULL)
  );

CREATE OR REPLACE FUNCTION public.workflow_email_enabled(config public.event_config, event_type text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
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

CREATE FUNCTION public.enqueue_waitlist_signup_email()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.workflow_email_queue (waitlist_id, edition_slug, team_name, recipient, event_type)
  VALUES (NEW.id, NEW.edition_slug, '', NEW.email, 'waitlist_signup');
  RETURN NEW;
END;
$$;

CREATE TRIGGER enqueue_waitlist_signup_email
  AFTER INSERT ON public.registration_waitlist
  FOR EACH ROW WHEN (NEW.status = 'waiting')
  EXECUTE FUNCTION public.enqueue_waitlist_signup_email();

REVOKE ALL ON FUNCTION public.enqueue_waitlist_signup_email() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_workflow_emails(p_edition text)
RETURNS SETOF public.workflow_email_queue
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH due AS (
    SELECT job.id FROM public.workflow_email_queue AS job
    JOIN public.event_config AS config ON config.edition_slug = job.edition_slug
    LEFT JOIN public.teams AS team ON team.id = job.team_id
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

COMMIT;
