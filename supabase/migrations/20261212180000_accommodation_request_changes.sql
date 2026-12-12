BEGIN;

ALTER TABLE public.accommodation_requests
  DROP CONSTRAINT accommodation_requests_status_check,
  ADD CONSTRAINT accommodation_requests_status_check
    CHECK (status IN ('pending', 'approved', 'on_hold', 'rejected', 'cancelled')),
  ADD COLUMN request_revision integer NOT NULL DEFAULT 0 CHECK (request_revision >= 0),
  ADD COLUMN decision_reason text CHECK (char_length(decision_reason) BETWEEN 1 AND 500),
  ADD COLUMN silent_review_revision integer,
  ADD COLUMN pending_guest_change jsonb,
  ADD COLUMN guest_change_outcome jsonb;

GRANT UPDATE (origin, places, details, contact_phone, request_revision, decision_reason,
  silent_review_revision, pending_guest_change, guest_change_outcome) ON public.accommodation_requests TO service_role;

CREATE FUNCTION public.bump_accommodation_request_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  NEW.request_revision := OLD.request_revision + 1;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_accommodation_request_revision() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER bump_accommodation_request_revision
  BEFORE UPDATE ON public.accommodation_requests
  FOR EACH ROW EXECUTE FUNCTION public.bump_accommodation_request_revision();

CREATE FUNCTION public.apply_accommodation_guest_change(
  p_edition text, p_team uuid, p_revision integer, p_reviewer text
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $accommodation$
DECLARE
  req public.accommodation_requests%ROWTYPE;
  change jsonb;
  squad public.teams%ROWTYPE;
  selected_members jsonb;
  contact public.participants%ROWTYPE;
  guest_count integer;
BEGIN
  -- Match the lock order used by the existing signup function.
  SELECT * INTO squad FROM public.teams
    WHERE id = p_team AND edition_slug = p_edition FOR UPDATE;
  IF NOT FOUND OR squad.status NOT IN ('confirmed','checked_in') OR coalesce(squad.amount_paid,0) <= 0 THEN
    RAISE EXCEPTION 'This squad no longer qualifies for accommodation.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO req FROM public.accommodation_requests
    WHERE team_id = p_team AND edition_slug = p_edition FOR UPDATE;
  IF NOT FOUND OR req.request_revision <> p_revision OR req.status IN ('rejected', 'cancelled')
    OR req.pending_guest_change IS NULL THEN
    RETURN false;
  END IF;

  change := req.pending_guest_change;
  IF change->'consent'->>'participantId' IS DISTINCT FROM req.consent->>'participantId'
    OR (squad.captain_user_id IS NOT NULL AND squad.captain_user_id::text IS DISTINCT FROM change->'consent'->>'participantId')
    OR (squad.captain_user_id IS NULL AND lower(trim(squad.captain_email)) IS DISTINCT FROM change->>'legacyCaptainEmail') THEN
    RAISE EXCEPTION 'The captain changed. Ask the squad to contact the organizers.' USING ERRCODE = '22023';
  END IF;
  guest_count := jsonb_array_length(change->'memberIds');
  PERFORM 1 FROM public.participants p WHERE p.team_id = p_team
    AND (p.id = (change->>'contactId')::uuid OR (change->'memberIds') ? p.id::text)
    ORDER BY p.id FOR SHARE;
  SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) ORDER BY m.position)
    INTO selected_members
    FROM jsonb_array_elements_text(change->'memberIds') WITH ORDINALITY AS m(id, position)
    JOIN public.participants p ON p.id = m.id::uuid AND p.team_id = p_team;
  SELECT * INTO contact FROM public.participants WHERE team_id = p_team AND id = (change->>'contactId')::uuid;

  IF NOT FOUND OR guest_count < 1 OR jsonb_array_length(selected_members) IS DISTINCT FROM guest_count
    OR (change->'consent'->>'boys')::int + (change->'consent'->>'girls')::int <> guest_count THEN
    RAISE EXCEPTION 'The roster changed. Ask the captain to submit an updated guest list.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.accommodation_requests SET
    places = guest_count,
    origin = change->>'origin',
    details = jsonb_build_object('members', selected_members, 'contactName', contact.name,
      'arrivalWindow', change->'arrivalWindow', 'needs', change->'needs',
      'college', change->'consent'->'college', 'boys', change->'consent'->'boys', 'girls', change->'consent'->'girls'),
    contact_phone = contact.phone,
    guest_change_outcome = jsonb_build_object('status','accepted','consent',change->'consent',
      'proposedAt',change->'proposedAt','decidedAt',now()),
    pending_guest_change = NULL,
    reviewed_at = now(),
    reviewed_by = p_reviewer
  WHERE team_id = p_team AND edition_slug = p_edition
    AND request_revision = p_revision;
  RETURN FOUND;
END;
$accommodation$;
REVOKE ALL ON FUNCTION public.apply_accommodation_guest_change(text, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_accommodation_guest_change(text, uuid, integer, text) TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_accommodation_emails()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $accommodation$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('pending','approved','on_hold')
    OR NEW.silent_review_revision = NEW.request_revision THEN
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
$accommodation$;

COMMIT;
