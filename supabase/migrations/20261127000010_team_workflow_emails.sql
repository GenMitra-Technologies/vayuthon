BEGIN;

CREATE FUNCTION public.enqueue_team_join_emails()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'cancelled' OR (TG_OP = 'UPDATE' AND OLD.status = NEW.status) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.workflow_email_queue (team_id, edition_slug, team_name, recipient, event_type)
  SELECT team.id, NEW.edition_slug, team.team_name, addresses.email, 'team_join_' || NEW.status
  FROM public.teams AS team
  CROSS JOIN LATERAL (
    SELECT nullif(lower(trim(team.captain_email)), '') AS email
    UNION
    SELECT nullif(lower(trim(profile.email)), '')
    FROM public.profiles AS profile WHERE profile.id = NEW.user_id AND NEW.status <> 'pending'
  ) AS addresses
  WHERE team.id = NEW.team_id AND addresses.email IS NOT NULL;

  RETURN NEW;
END;
$$;

CREATE TRIGGER enqueue_team_join_emails
  AFTER INSERT OR UPDATE OF status ON public.team_join_requests
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_team_join_emails();

CREATE FUNCTION public.enqueue_team_change_emails()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'cancelled' OR (TG_OP = 'UPDATE' AND OLD.status = NEW.status) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.workflow_email_queue (team_id, edition_slug, team_name, recipient, event_type)
  SELECT source.id, NEW.edition_slug, source.team_name, addresses.email,
    'team_' || NEW.kind || '_' || NEW.status
  FROM public.teams AS source
  LEFT JOIN public.teams AS destination ON destination.id = NEW.destination_team_id
  CROSS JOIN LATERAL (
    SELECT nullif(lower(trim(profile.email)), '') AS email
    FROM public.profiles AS profile
    WHERE (profile.id = NEW.subject_user_id AND NEW.status <> 'awaiting_captain')
      OR (profile.id = NEW.initiated_by AND NEW.status IN ('approved', 'rejected'))
    UNION
    SELECT nullif(lower(trim(destination.captain_email)), '')
    WHERE NEW.status IN ('awaiting_captain', 'approved', 'rejected')
  ) AS addresses
  WHERE source.id = NEW.source_team_id AND addresses.email IS NOT NULL;

  RETURN NEW;
END;
$$;

CREATE TRIGGER enqueue_team_change_emails
  AFTER INSERT OR UPDATE OF status ON public.team_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_team_change_emails();

CREATE FUNCTION public.enqueue_deadline_emails(p_edition text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.workflow_email_queue (team_id, edition_slug, team_name, recipient, event_type, deadline)
  SELECT team.id, team.edition_slug, team.team_name, lower(trim(team.captain_email)),
    'team_edit_deadline', config.team_edits_close_at
  FROM public.teams AS team
  JOIN public.event_config AS config ON config.edition_slug = team.edition_slug
  WHERE team.edition_slug = p_edition AND team.status NOT IN ('cancelled', 'waitlisted')
    AND trim(team.captain_email) <> '' AND config.team_edits_enabled
    AND config.team_edits_close_at > now()
    AND config.team_edits_close_at <= now() + interval '24 hours'
  ON CONFLICT (team_id, event_type, deadline) DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.enqueue_team_join_emails() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_team_change_emails() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_deadline_emails(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_deadline_emails(text) TO service_role;

COMMIT;
