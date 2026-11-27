BEGIN;

CREATE TABLE public.workflow_email_queue (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  edition_slug text NOT NULL,
  team_name text NOT NULL,
  recipient text NOT NULL,
  event_type text NOT NULL,
  deadline timestamptz,
  UNIQUE (team_id, event_type, deadline),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

ALTER TABLE public.workflow_email_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workflow_email_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.workflow_email_queue TO service_role;
GRANT USAGE ON SEQUENCE public.workflow_email_queue_id_seq TO service_role;

CREATE INDEX workflow_email_queue_due_idx ON public.workflow_email_queue (available_at, id)
  WHERE sent_at IS NULL AND attempts < 5;

CREATE FUNCTION public.enqueue_accommodation_emails()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.workflow_email_queue (team_id, edition_slug, team_name, recipient, event_type)
  SELECT NEW.team_id, NEW.edition_slug, team.team_name, addresses.email, 'accommodation_' || NEW.status
  FROM public.teams AS team
  CROSS JOIN LATERAL (
    SELECT nullif(lower(trim(team.captain_email)), '') AS email
    UNION
    SELECT nullif(lower(trim(profile.email)), '')
    FROM public.profiles AS profile
    WHERE profile.id::text = NEW.consent->>'participantId'
  ) AS addresses
  WHERE team.id = NEW.team_id AND addresses.email IS NOT NULL;

  RETURN NEW;
END;
$$;

CREATE TRIGGER enqueue_accommodation_emails
  AFTER INSERT OR UPDATE OF status ON public.accommodation_requests
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_accommodation_emails();

CREATE FUNCTION public.claim_workflow_emails(p_edition text)
RETURNS SETOF public.workflow_email_queue
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH due AS (
    SELECT job.id FROM public.workflow_email_queue AS job
    JOIN public.event_config AS config ON config.edition_slug = job.edition_slug
    JOIN public.teams AS team ON team.id = job.team_id
    WHERE job.edition_slug = p_edition AND job.sent_at IS NULL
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

REVOKE ALL ON FUNCTION public.enqueue_accommodation_emails() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_workflow_emails(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_workflow_emails(text) TO service_role;

COMMIT;
