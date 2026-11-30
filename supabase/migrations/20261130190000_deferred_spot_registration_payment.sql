-- Allow trusted admin registration to create a spot-priced squad without
-- opening or creating a payment attempt. The captain can start checkout later.
CREATE OR REPLACE FUNCTION public.create_priced_spot_team(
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
  p_registration_plan text,
  p_team_pass_price numeric,
  p_meals_price numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team_id uuid;
  v_member jsonb;
  v_count integer;
  v_min_size integer;
  v_max_size integer;
  v_capacity integer;
  v_config public.event_config;
  v_team_pass_price numeric;
  v_meals_price numeric;
  v_regular_meals_price numeric;
  v_team_pass_surcharge integer;
  v_meals_surcharge integer;
  v_selected_surcharge integer;
  v_plan_price numeric;
  v_captain_count integer := 0;
BEGIN
  SELECT * INTO v_config FROM public.event_config WHERE edition_slug = p_edition_slug FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edition % does not exist', p_edition_slug; END IF;
  IF NOT v_config.spot_registration_enabled THEN RAISE EXCEPTION 'On-site registration is not enabled.'; END IF;
  v_min_size := v_config.min_team_size;
  v_max_size := v_config.max_team_size;
  v_capacity := v_config.squad_registration_limit;

  SELECT (plan->>'price')::numeric INTO v_team_pass_price
    FROM jsonb_array_elements(v_config.registration_plans) plan
    WHERE plan->>'id' = 'team_pass' AND coalesce(plan->>'active', 'true') = 'true';
  SELECT (plan->>'price')::numeric INTO v_meals_price
    FROM jsonb_array_elements(v_config.registration_plans) plan
    WHERE plan->>'id' = 'team_pass_meals' AND coalesce(plan->>'active', 'true') = 'true';
  IF v_team_pass_price IS NULL OR v_meals_price IS NULL THEN
    RAISE EXCEPTION 'Both spot registration plans must be available.';
  END IF;
  v_regular_meals_price := v_meals_price;
  v_team_pass_surcharge := CASE WHEN v_config.spot_registration_surcharge_mode = 'per_plan'
    THEN v_config.spot_team_pass_surcharge ELSE v_config.spot_registration_surcharge END;
  v_meals_surcharge := CASE WHEN v_config.spot_registration_surcharge_mode = 'per_plan'
    THEN v_config.spot_team_pass_meals_surcharge ELSE v_config.spot_registration_surcharge END;
  v_selected_surcharge := CASE p_registration_plan WHEN 'team_pass' THEN v_team_pass_surcharge
    WHEN 'team_pass_meals' THEN v_meals_surcharge END;
  v_team_pass_price := v_team_pass_price + v_team_pass_surcharge;
  v_meals_price := v_meals_price + v_meals_surcharge;
  v_plan_price := CASE p_registration_plan WHEN 'team_pass' THEN v_team_pass_price WHEN 'team_pass_meals' THEN v_meals_price END;
  IF v_plan_price IS NULL OR p_fee IS DISTINCT FROM v_plan_price
    OR p_team_pass_price IS DISTINCT FROM v_team_pass_price OR p_meals_price IS DISTINCT FROM v_meals_price THEN
    RAISE EXCEPTION 'Spot prices changed. Refresh and review the prices before continuing.';
  END IF;
  IF p_order_id IS NOT NULL AND nullif(trim(p_order_id), '') IS NULL THEN
    RAISE EXCEPTION 'Payment order reference cannot be empty.';
  END IF;
  IF p_provider = 'cash_on_site' THEN
    IF v_config.spot_registration_payment_mode = 'portal' THEN RAISE EXCEPTION 'Desk collection is disabled.'; END IF;
  ELSIF p_provider IS NULL OR p_provider NOT IN ('razorpay', 'cashfree')
    OR v_config.spot_registration_payment_mode = 'cash'
    OR v_config.public_checkout_enabled IS NOT TRUE
    OR NOT coalesce(v_config.enabled_payment_gateways ? p_provider, false) THEN
    RAISE EXCEPTION 'The selected online payment gateway is not enabled.';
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

  INSERT INTO public.teams (
    edition_slug, team_name, problem_statement_title, solution_medium,
    captain_name, captain_email, captain_phone, captain_consent, captain_user_id, status,
    registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid,
    spot_registration_surcharge, spot_team_pass_price, spot_team_pass_meals_price
  ) VALUES (
    p_edition_slug, trim(p_team_name), trim(p_problem_statement), p_solution_medium,
    trim(p_captain_name), lower(trim(p_captain_email)), trim(p_captain_phone),
    p_captain_consent, (SELECT id FROM public.profiles WHERE email = lower(trim(p_captain_email))), 'pending_payment',
    p_registration_plan, p_registration_plan, v_plan_price, 0, 0,
    v_selected_surcharge, v_team_pass_price, v_regular_meals_price + v_selected_surcharge
  ) RETURNING id INTO v_team_id;

  FOR v_member IN SELECT * FROM jsonb_array_elements(p_participants) LOOP
    IF coalesce((v_member->>'is_captain')::boolean, false) THEN v_captain_count := v_captain_count + 1; END IF;
    INSERT INTO public.participants (
      team_id, edition_slug, name, email, phone, college, degree, graduation_year,
      is_captain, user_id, college_id, participant_status, organization, job_role
    ) VALUES (
      v_team_id, p_edition_slug, trim(v_member->>'name'), lower(trim(v_member->>'email')),
      trim(v_member->>'phone'), coalesce(v_member->>'college', ''), coalesce(v_member->>'degree', ''),
      nullif(v_member->>'graduation_year', '')::integer, coalesce((v_member->>'is_captain')::boolean, false),
      (SELECT id FROM public.profiles WHERE email = lower(trim(v_member->>'email'))),
      nullif(v_member->>'college_id', '')::uuid, coalesce(v_member->>'participant_status', 'student'),
      coalesce(v_member->>'organization', ''), coalesce(v_member->>'job_role', '')
    );
  END LOOP;
  IF v_captain_count <> 1 THEN RAISE EXCEPTION 'Exactly one participant must be designated as squad captain.'; END IF;

  IF p_order_id IS NOT NULL THEN
    INSERT INTO public.payments (
      team_id, edition_slug, provider, order_id, amount, amount_subunits, currency,
      status, receipt, registration_plan, original_amount, discount_amount
    ) VALUES (
      v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, round(p_fee * 100)::integer,
      coalesce(v_config.currency, 'INR'), 'created',
      'RCPT-' || substring(v_team_id::text, 1, 8), p_registration_plan, v_plan_price, 0
    );
  END IF;
  RETURN jsonb_build_object('team_id', v_team_id, 'status', 'pending_payment', 'participant_count', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.create_priced_spot_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_priced_spot_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric) TO service_role;

NOTIFY pgrst, 'reload schema';
