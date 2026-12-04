-- A builder account may belong to one squad per event. Keep duplicate emails
-- from surfacing as an opaque participants unique-constraint error.
CREATE OR REPLACE FUNCTION public.create_team_with_participants(
  p_edition_slug text, p_team_name text, p_problem_statement text,
  p_solution_medium text, p_captain_name text, p_captain_email text,
  p_captain_phone text, p_captain_consent boolean, p_participants jsonb,
  p_fee numeric, p_order_id text, p_provider text, p_registration_plan_id text,
  p_original_fee numeric, p_discount_amount numeric,
  p_coupon_reservation_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_member jsonb;
BEGIN
  -- Serialize registrations for this event, then give a useful error for both
  -- an account that already captains/joins a squad and an email already used.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_edition_slug, 0));

  FOR v_member IN SELECT * FROM pg_catalog.jsonb_array_elements(p_participants) LOOP
    v_email := lower(trim(v_member->>'email'));
    IF EXISTS (
      SELECT 1 FROM public.participants p
      JOIN public.teams t ON t.id = p.team_id
      WHERE p.edition_slug = p_edition_slug AND lower(trim(p.email)) = v_email
        AND t.status <> 'cancelled'
    ) OR EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.edition_slug = p_edition_slug AND lower(trim(t.captain_email)) = v_email
        AND t.status <> 'cancelled'
    ) THEN
      RAISE EXCEPTION 'Email % already belongs to a squad in this event. Each account can belong to one squad.', v_email;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.teams t
    WHERE t.edition_slug = p_edition_slug
      AND t.status <> 'cancelled'
      AND (lower(trim(t.captain_email)) = lower(trim(p_captain_email))
        OR t.captain_user_id = (SELECT id FROM public.profiles WHERE lower(email) = lower(trim(p_captain_email)) LIMIT 1))
  ) THEN
    RAISE EXCEPTION 'This account already has a squad for this event. One account can register one squad.';
  END IF;

  RETURN public.create_team_with_participants(
    p_edition_slug, p_team_name, p_problem_statement, p_solution_medium,
    p_captain_name, p_captain_email, p_captain_phone, p_captain_consent,
    p_participants, p_fee, p_order_id, p_provider, p_registration_plan_id,
    p_original_fee, p_discount_amount, p_coupon_reservation_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_team_with_participants(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_with_participants(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text
) TO service_role;

NOTIFY pgrst, 'reload schema';
