-- The dashboard derives actionable notifications from authoritative request
-- rows. No browser-owned notification state or duplicate event table is used.
CREATE FUNCTION public.team_pending_notifications(p_actor uuid, p_edition text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE actor public.profiles; result jsonb;
BEGIN
  SELECT * INTO actor FROM public.profiles WHERE id=p_actor;
  IF actor.id IS NULL OR actor.role::text NOT IN ('captain','participant') THEN
    RAISE EXCEPTION 'Builder account required';
  END IF;

  WITH pending AS (
    SELECT
      r.created_at,
      'join_request'::text AS kind,
      r.id AS request_id,
      'Join request'::text AS title,
      coalesce(r.details->>'name', 'A builder') || ' wants to join ' || t.team_name AS message
    FROM public.team_join_requests r
    JOIN public.teams t ON t.id=r.team_id
    WHERE r.edition_slug=p_edition
      AND r.status='pending'
      AND (t.captain_user_id=p_actor OR lower(t.captain_email)=lower(actor.email))

    UNION ALL

    SELECT
      r.created_at,
      CASE WHEN r.kind='captain' THEN 'captaincy_handover' ELSE 'transfer_request' END,
      r.id,
      CASE WHEN r.kind='captain' THEN 'Captaincy handover' ELSE 'Transfer request' END,
      CASE WHEN r.kind='captain'
        THEN 'You have been asked to become captain of ' || s.team_name
        ELSE 'Your captain wants to move you from ' || s.team_name || ' to ' || d.team_name
      END
    FROM public.team_change_requests r
    JOIN public.teams s ON s.id=r.source_team_id
    LEFT JOIN public.teams d ON d.id=r.destination_team_id
    WHERE r.edition_slug=p_edition
      AND r.status='awaiting_member'
      AND r.subject_user_id=p_actor

    UNION ALL

    SELECT
      r.created_at,
      'transfer_approval'::text,
      r.id,
      'Transfer approval'::text,
      p.name || ' has agreed to move from ' || s.team_name || ' to ' || d.team_name
    FROM public.team_change_requests r
    JOIN public.teams s ON s.id=r.source_team_id
    JOIN public.teams d ON d.id=r.destination_team_id
    JOIN public.participants p ON p.id=r.participant_id
    WHERE r.edition_slug=p_edition
      AND r.kind='transfer'
      AND r.status='awaiting_captain'
      AND (d.captain_user_id=p_actor OR lower(d.captain_email)=lower(actor.email))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', kind || ':' || request_id,
    'kind', kind,
    'title', title,
    'message', message,
    'createdAt', created_at,
    'actionLabel', 'Review in Team Details'
  ) ORDER BY created_at DESC), '[]'::jsonb) INTO result
  FROM pending;

  RETURN jsonb_build_object('notifications', result);
END $$;

REVOKE ALL ON FUNCTION public.team_pending_notifications(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_pending_notifications(uuid,text) TO service_role;
