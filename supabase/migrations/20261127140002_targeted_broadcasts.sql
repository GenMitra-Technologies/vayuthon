CREATE TABLE public.targeted_broadcasts (
  id uuid PRIMARY KEY,
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
  sender_id text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 3000),
  link text,
  audience jsonb NOT NULL,
  send_email boolean NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.targeted_broadcast_dashboard (
  broadcast_id uuid NOT NULL REFERENCES public.targeted_broadcasts(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (broadcast_id, profile_id)
);

CREATE TABLE public.targeted_broadcast_email (
  broadcast_id uuid NOT NULL REFERENCES public.targeted_broadcasts(id) ON DELETE CASCADE,
  email text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'accepted', 'failed', 'unknown', 'simulated')),
  claimed_at timestamptz,
  PRIMARY KEY (broadcast_id, email)
);

CREATE INDEX ON public.targeted_broadcasts (edition_slug, published_at DESC);
CREATE INDEX ON public.targeted_broadcast_dashboard (profile_id, broadcast_id);
CREATE INDEX ON public.targeted_broadcast_email (status, broadcast_id);

ALTER TABLE public.targeted_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.targeted_broadcast_dashboard ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.targeted_broadcast_email ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.targeted_broadcasts, public.targeted_broadcast_dashboard, public.targeted_broadcast_email FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.targeted_broadcasts, public.targeted_broadcast_dashboard, public.targeted_broadcast_email TO service_role;

CREATE FUNCTION public.broadcast_recipients(p_edition text, p_audience jsonb)
RETURNS TABLE(profile_id uuid, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH squads AS (
    SELECT t.* FROM public.teams t WHERE t.edition_slug = p_edition AND (
      (p_audience->>'kind' = 'confirmed' AND t.status IN ('confirmed', 'checked_in'))
      OR (p_audience->>'kind' = 'selected' AND t.status <> 'cancelled' AND (p_audience->'squadIds') ? t.id::text)
    )
  ), verified_accounts AS (
    SELECT p.id, lower(trim(u.email)) AS email FROM public.profiles p
    JOIN auth.users u ON u.id = p.id WHERE u.email_confirmed_at IS NOT NULL
  ), recipients AS (
    SELECT coalesce(t.captain_user_id, a.id) AS profile_id, t.captain_email AS email FROM squads t
    LEFT JOIN verified_accounts a ON t.captain_user_id IS NULL AND a.email = lower(trim(t.captain_email))
    UNION ALL
    SELECT coalesce(p.user_id, a.id), p.email FROM public.participants p
    JOIN squads t ON t.id = p.team_id
    LEFT JOIN verified_accounts a ON p.user_id IS NULL AND a.email = lower(trim(p.email))
    WHERE p_audience->>'members' = 'all'
    UNION ALL
    SELECT p.id, p.email FROM public.profiles p
    WHERE p_audience->>'kind' = 'roles' AND (
      (p_audience->'roles') ? p.role::text OR EXISTS (
        SELECT FROM public.staff_role_grants g
        WHERE g.profile_id = p.id AND (p_audience->'roles') ? g.role::text
      )
    )
  )
  SELECT DISTINCT r.profile_id, nullif(lower(trim(r.email)), '') FROM recipients r;
$$;

CREATE FUNCTION public.publish_targeted_broadcast(
  p_id uuid, p_edition text, p_actor text, p_audience jsonb, p_send_email boolean,
  p_expected_dashboard integer, p_expected_email integer,
  p_title text DEFAULT NULL, p_message text DEFAULT NULL, p_link text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  dashboard_ids uuid[];
  email_addresses text[];
  counts jsonb;
BEGIN
  IF p_title IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
    IF EXISTS (SELECT FROM public.targeted_broadcasts WHERE id = p_id AND edition_slug = p_edition AND sender_id = p_actor) THEN
      RETURN jsonb_build_object('published', true);
    END IF;
  END IF;

  SELECT array_agg(DISTINCT profile_id) FILTER (WHERE profile_id IS NOT NULL),
         array_agg(DISTINCT email) FILTER (WHERE email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
    INTO dashboard_ids, email_addresses
    FROM public.broadcast_recipients(p_edition, p_audience);

  counts := jsonb_build_object(
    'dashboard', coalesce(cardinality(dashboard_ids), 0),
    'email', CASE WHEN p_send_email THEN coalesce(cardinality(email_addresses), 0) ELSE 0 END
  );
  IF p_title IS NULL THEN RETURN counts; END IF;
  IF coalesce(cardinality(dashboard_ids), 0) = 0 AND (counts->>'email')::integer = 0 THEN
    RETURN counts || jsonb_build_object('changed', true);
  END IF;
  IF (counts->>'dashboard')::integer <> p_expected_dashboard OR (counts->>'email')::integer <> p_expected_email THEN
    RETURN counts || jsonb_build_object('changed', true);
  END IF;

  INSERT INTO public.targeted_broadcasts (id, edition_slug, sender_id, title, message, link, audience, send_email)
  VALUES (p_id, p_edition, p_actor, p_title, p_message, p_link, p_audience, p_send_email);
  INSERT INTO public.targeted_broadcast_dashboard SELECT p_id, id FROM unnest(dashboard_ids) AS id;
  IF p_send_email THEN
    INSERT INTO public.targeted_broadcast_email (broadcast_id, email) SELECT p_id, address FROM unnest(email_addresses) AS address;
  END IF;
  RETURN counts || jsonb_build_object('published', true);
END;
$$;

CREATE FUNCTION public.targeted_broadcast_history(p_edition text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object(
    'dashboard_count', (SELECT count(*) FROM public.targeted_broadcast_dashboard d WHERE d.broadcast_id = b.id),
    'email_counts', (SELECT coalesce(jsonb_object_agg(status, total), '{}'::jsonb) FROM (
      SELECT e.status, count(*) AS total FROM public.targeted_broadcast_email e WHERE e.broadcast_id = b.id GROUP BY e.status
    ) counts)
  ) ORDER BY b.published_at DESC), '[]'::jsonb)
  FROM (SELECT * FROM public.targeted_broadcasts WHERE edition_slug = p_edition ORDER BY published_at DESC LIMIT 50) b;
$$;

CREATE FUNCTION public.claim_targeted_broadcast_emails(p_edition text)
RETURNS TABLE(broadcast_id uuid, email text, title text, message text, link text, claimed_at timestamptz)
LANGUAGE sql SET search_path = ''
AS $$
  WITH stale AS (
    UPDATE public.targeted_broadcast_email e SET status = 'unknown'
    FROM public.targeted_broadcasts b
    WHERE b.id = e.broadcast_id AND b.edition_slug = p_edition
      AND e.status = 'sending' AND e.claimed_at < now() - interval '30 minutes'
  ), pending AS (
    SELECT e.broadcast_id, e.email, b.title, b.message, b.link
    FROM public.targeted_broadcast_email e JOIN public.targeted_broadcasts b ON b.id = e.broadcast_id
    WHERE b.edition_slug = p_edition AND e.status = 'pending'
    ORDER BY b.published_at, e.broadcast_id, e.email LIMIT 20 FOR UPDATE OF e SKIP LOCKED
  )
  UPDATE public.targeted_broadcast_email e SET status = 'sending', claimed_at = now()
  FROM pending p WHERE (e.broadcast_id, e.email) = (p.broadcast_id, p.email)
  RETURNING e.broadcast_id, e.email, p.title, p.message, p.link, e.claimed_at;
$$;

REVOKE EXECUTE ON FUNCTION public.broadcast_recipients(text, jsonb),
  public.publish_targeted_broadcast(uuid, text, text, jsonb, boolean, integer, integer, text, text, text),
  public.targeted_broadcast_history(text), public.claim_targeted_broadcast_emails(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.broadcast_recipients(text, jsonb),
  public.publish_targeted_broadcast(uuid, text, text, jsonb, boolean, integer, integer, text, text, text),
  public.targeted_broadcast_history(text), public.claim_targeted_broadcast_emails(text) TO service_role;
