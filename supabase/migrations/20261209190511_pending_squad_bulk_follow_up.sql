-- Bulk registration reminders reuse the per-recipient email-only delivery queue.
ALTER TABLE public.targeted_broadcast_email
  DROP CONSTRAINT targeted_broadcast_email_status_check,
  ADD CONSTRAINT targeted_broadcast_email_status_check
    CHECK (status IN ('pending', 'sending', 'accepted', 'failed', 'unknown', 'simulated', 'skipped'));

-- Service-side-only and intentionally limited to verified addresses. Match the
-- admin queue's current-edition squad linkage by profile ID, email and mobile.
CREATE FUNCTION public.pending_squad_follow_up_recipients(p_edition text, p_ids uuid[], p_emails text[])
RETURNS TABLE(profile_id uuid, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH links AS (
    SELECT t.captain_user_id AS user_id, lower(btrim(t.captain_email)) AS email,
      substring(regexp_replace(t.captain_phone, '[^0-9]', '', 'g') FROM '^(?:00)?(?:91|0)?([6-9][0-9]{9})$') AS phone
    FROM public.teams t
    WHERE t.edition_slug = p_edition
      AND (lower(t.status) NOT IN ('cancelled', 'canceled') OR t.unsubscribed_from_reminders IS TRUE)
    UNION ALL
    SELECT m.user_id, lower(btrim(m.email)),
      substring(regexp_replace(m.phone, '[^0-9]', '', 'g') FROM '^(?:00)?(?:91|0)?([6-9][0-9]{9})$')
    FROM public.participants m JOIN public.teams t ON t.id = m.team_id
    WHERE t.edition_slug = p_edition AND m.edition_slug = p_edition
      AND (lower(t.status) NOT IN ('cancelled', 'canceled') OR t.unsubscribed_from_reminders IS TRUE)
  ), candidates AS (
    SELECT p.id, lower(btrim(p.email)) AS email,
      substring(regexp_replace(p.phone, '[^0-9]', '', 'g') FROM '^(?:00)?(?:91|0)?([6-9][0-9]{9})$') AS phone
    FROM public.profiles p
    JOIN auth.users u ON p.id = u.id AND u.email_confirmed_at IS NOT NULL AND lower(btrim(u.email)) = lower(btrim(p.email))
    JOIN public.event_config c ON c.edition_slug = p_edition
    WHERE p.role IN ('participant', 'captain')
      AND p.created_at >= coalesce(c.registration_open_at, now() - interval '30 days')
      AND (p_ids IS NULL OR p.id = ANY(p_ids))
      AND (p_emails IS NULL OR lower(btrim(p.email)) = ANY(p_emails))
      AND p.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  )
  SELECT c.id, c.email FROM candidates c
  WHERE NOT EXISTS (
    SELECT FROM links l WHERE l.user_id = c.id OR l.email = c.email OR l.phone = c.phone
  );
$$;

-- Match the exact set of accounts and addresses seen in preview, not just the
-- count. Store a request ID so ambiguous/repeated submissions cannot resend.
CREATE FUNCTION public.queue_pending_squad_follow_up(
  p_id uuid, p_edition text, p_actor text, p_ids uuid[], p_digest text,
  p_title text, p_message text, p_link text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_emails text[];
  v_digest text;
  v_previous jsonb;
BEGIN
  IF p_digest IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
    SELECT audience INTO v_previous FROM public.targeted_broadcasts
      WHERE id = p_id AND edition_slug = p_edition AND sender_id = p_actor
        AND audience->>'kind' = 'pending_squad' AND audience->>'preview' = p_digest;
    IF FOUND THEN
      RETURN jsonb_build_object('queued', true, 'count', (v_previous->>'count')::integer);
    END IF;
  END IF;

  SELECT array_agg(DISTINCT r.email ORDER BY r.email),
         md5(coalesce(string_agg(r.profile_id::text || ':' || r.email, chr(10) ORDER BY r.profile_id), ''))
  INTO v_emails, v_digest
  FROM public.pending_squad_follow_up_recipients(p_edition, p_ids, NULL) r;

  IF p_digest IS NULL THEN
    RETURN jsonb_build_object('digest', v_digest, 'count', coalesce(cardinality(v_emails), 0));
  END IF;
  IF p_digest <> v_digest OR coalesce(cardinality(v_emails), 0) = 0 THEN
    RETURN jsonb_build_object('changed', true);
  END IF;

  INSERT INTO public.targeted_broadcasts (id, edition_slug, sender_id, title, message, link, audience, send_email)
  VALUES (p_id, p_edition, p_actor, p_title, p_message, p_link,
    jsonb_build_object('kind', 'pending_squad', 'scope', CASE WHEN p_ids IS NULL THEN 'all' ELSE 'selected' END,
      'count', cardinality(v_emails), 'preview', v_digest), true);
  INSERT INTO public.targeted_broadcast_email (broadcast_id, email)
    SELECT p_id, email FROM unnest(v_emails) AS email;
  RETURN jsonb_build_object('queued', true, 'count', cardinality(v_emails));
END;
$$;

REVOKE ALL ON FUNCTION public.pending_squad_follow_up_recipients(text, uuid[], text[]),
  public.queue_pending_squad_follow_up(uuid, text, text, uuid[], text, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pending_squad_follow_up_recipients(text, uuid[], text[]),
  public.queue_pending_squad_follow_up(uuid, text, text, uuid[], text, text, text, text)
  TO service_role;
