-- Keep the admin registration RPC aligned with the current named arguments
-- sent by RegistrationService.createTeamAtomic.
DROP FUNCTION IF EXISTS public.create_admin_team_with_participants(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric
);

CREATE FUNCTION public.create_admin_team_with_participants(
  p_edition_slug text,
  p_team_name text,
  p_problem_statement text,
  p_solution_medium text,
  p_captain_name text,
  p_captain_email text,
  p_captain_phone text,
  p_captain_consent boolean,
  p_participants jsonb,
  p_fee numeric,
  p_order_id text,
  p_provider text,
  p_registration_plan_id text,
  p_original_fee numeric,
  p_discount_amount numeric,
  p_coupon_reservation_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team_id uuid;
  v_member jsonb;
  v_count integer;
  v_min_size integer;
  v_max_size integer;
  v_capacity integer;
  v_plan_price numeric;
  v_captain_count integer := 0;
  v_status text;
BEGIN
  SELECT min_team_size, max_team_size, squad_registration_limit
    INTO v_min_size, v_max_size, v_capacity
    FROM public.event_config WHERE edition_slug = p_edition_slug FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edition % does not exist', p_edition_slug; END IF;

  SELECT (plan->>'price')::numeric INTO v_plan_price
    FROM public.event_config ec, LATERAL jsonb_array_elements(ec.registration_plans) plan
    WHERE ec.edition_slug = p_edition_slug
      AND plan->>'id' = p_registration_plan_id
      AND coalesce(plan->>'active', 'true') = 'true';
  IF v_plan_price IS NULL OR p_original_fee IS DISTINCT FROM v_plan_price
     OR p_fee IS DISTINCT FROM v_plan_price OR coalesce(p_discount_amount, 0) <> 0
     OR p_coupon_reservation_id IS NOT NULL THEN
    RAISE EXCEPTION 'Registration plan price is invalid.';
  END IF;
  IF p_captain_consent IS NOT TRUE THEN RAISE EXCEPTION 'Captain consent is required.'; END IF;
  v_count := jsonb_array_length(p_participants);
  IF v_count < v_min_size OR v_count > v_max_size THEN
    RAISE EXCEPTION 'Squad must have between % and % members. Received: %', v_min_size, v_max_size, v_count;
  END IF;
  IF v_capacity IS NOT NULL AND (
    SELECT count(*) FROM public.teams WHERE edition_slug = p_edition_slug AND status IN ('confirmed', 'checked_in')
  ) >= v_capacity THEN
    RAISE EXCEPTION 'Squad registration is full. The confirmed-squad limit has been reached.';
  END IF;

  v_status := CASE WHEN p_fee <= 0 THEN 'confirmed' ELSE 'pending_payment' END;
  INSERT INTO public.teams (
    edition_slug, team_name, problem_statement_title, solution_medium,
    captain_name, captain_email, captain_phone, captain_consent, status,
    registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid
  ) VALUES (
    p_edition_slug, trim(p_team_name), trim(p_problem_statement), p_solution_medium,
    trim(p_captain_name), lower(trim(p_captain_email)), trim(p_captain_phone),
    p_captain_consent, v_status, p_registration_plan_id, p_registration_plan_id,
    p_original_fee, 0, 0
  ) RETURNING id INTO v_team_id;

  FOR v_member IN SELECT * FROM jsonb_array_elements(p_participants) LOOP
    IF coalesce((v_member->>'is_captain')::boolean, false) THEN v_captain_count := v_captain_count + 1; END IF;
    INSERT INTO public.participants (
      team_id, edition_slug, name, email, phone, college, degree, graduation_year,
      is_captain, college_id, participant_status, organization, job_role
    ) VALUES (
      v_team_id, p_edition_slug, trim(v_member->>'name'), lower(trim(v_member->>'email')),
      trim(v_member->>'phone'), coalesce(v_member->>'college', ''), coalesce(v_member->>'degree', ''),
      nullif(v_member->>'graduation_year', '')::integer, coalesce((v_member->>'is_captain')::boolean, false),
      nullif(v_member->>'college_id', '')::uuid, coalesce(v_member->>'participant_status', 'student'),
      coalesce(v_member->>'organization', ''), coalesce(v_member->>'job_role', '')
    );
  END LOOP;
  IF v_captain_count <> 1 THEN RAISE EXCEPTION 'Exactly one participant must be designated as squad captain.'; END IF;

  IF p_order_id IS NOT NULL THEN
    INSERT INTO public.payments (
      team_id, edition_slug, provider, order_id, amount, amount_subunits,
      status, receipt, registration_plan, original_amount, discount_amount
    ) VALUES (
      v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, round(p_fee * 100)::integer,
      CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END,
      'RCPT-' || substring(v_team_id::text, 1, 8), p_registration_plan_id, p_original_fee, 0
    );
  END IF;
  RETURN jsonb_build_object('team_id', v_team_id, 'status', v_status, 'participant_count', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.create_admin_team_with_participants(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_admin_team_with_participants(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text
) TO service_role;

NOTIFY pgrst, 'reload schema';
