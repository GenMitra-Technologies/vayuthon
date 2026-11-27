BEGIN;

ALTER TABLE public.event_config
  ADD COLUMN spot_registration_surcharge_mode text NOT NULL DEFAULT 'shared'
    CHECK (spot_registration_surcharge_mode IN ('shared', 'per_plan')),
  ADD COLUMN spot_registration_surcharge integer NOT NULL DEFAULT 299
    CHECK (spot_registration_surcharge BETWEEN 0 AND 998801),
  ADD COLUMN spot_team_pass_surcharge integer NOT NULL DEFAULT 299
    CHECK (spot_team_pass_surcharge BETWEEN 0 AND 998801),
  ADD COLUMN spot_team_pass_meals_surcharge integer NOT NULL DEFAULT 299
    CHECK (spot_team_pass_meals_surcharge BETWEEN 0 AND 998801);

ALTER TABLE public.teams
  ADD COLUMN spot_registration_surcharge integer,
  ADD COLUMN spot_team_pass_price integer,
  ADD COLUMN spot_team_pass_meals_price integer;

ALTER TABLE public.payments
  ADD COLUMN spot_registration_surcharge integer NOT NULL DEFAULT 0
  CHECK (spot_registration_surcharge >= 0 AND spot_registration_surcharge <= amount);

-- Keep the original surcharge on replacement orders created by checkout or helpdesk.
CREATE FUNCTION public.record_spot_payment_surcharge()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  squad public.teams;
BEGIN
  IF NEW.upgrade_for_plan IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO squad FROM public.teams WHERE id = NEW.team_id;
  IF squad.spot_registration_surcharge IS NOT NULL THEN
    NEW.registration_plan := squad.registration_plan;
    NEW.spot_registration_surcharge := squad.spot_registration_surcharge;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER record_spot_payment_surcharge
  BEFORE INSERT ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.record_spot_payment_surcharge();

REVOKE ALL ON FUNCTION public.record_spot_payment_surcharge() FROM PUBLIC, anon, authenticated;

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
  IF nullif(trim(p_order_id), '') IS NULL THEN RAISE EXCEPTION 'A payment order is required.'; END IF;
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
    registration_plan, registration_plan_id, original_price, coupon_discount, amount_paid, spot_registration_surcharge, spot_team_pass_price, spot_team_pass_meals_price
  ) VALUES (
    p_edition_slug, trim(p_team_name), trim(p_problem_statement), p_solution_medium,
    trim(p_captain_name), lower(trim(p_captain_email)), trim(p_captain_phone),
    p_captain_consent, (SELECT id FROM public.profiles WHERE email = lower(trim(p_captain_email))), 'pending_payment', p_registration_plan, p_registration_plan,
    v_plan_price, 0, 0, v_selected_surcharge, v_team_pass_price, v_regular_meals_price + v_selected_surcharge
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

  INSERT INTO public.payments (
    team_id, edition_slug, provider, order_id, amount, amount_subunits, currency,
    status, receipt, registration_plan, original_amount, discount_amount
  ) VALUES (
    v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, round(p_fee * 100)::integer,
    coalesce(v_config.currency, 'INR'), 'created',
    'RCPT-' || substring(v_team_id::text, 1, 8), p_registration_plan, v_plan_price, 0
  );
  RETURN jsonb_build_object('team_id', v_team_id, 'status', 'pending_payment', 'participant_count', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.create_priced_spot_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_priced_spot_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.upgrade_team_registration_plan(p_team_id uuid, p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_team public.teams; v_paid numeric; v_balance numeric; v_meals_price numeric; v_payment public.payments;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id=p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Squad not found.'; END IF;
  IF v_team.registration_plan <> 'team_pass' THEN RAISE EXCEPTION 'Only Team Pass registrations can be upgraded.'; END IF;
  SELECT coalesce(sum(amount),0) INTO v_paid FROM public.payments WHERE team_id=p_team_id AND status='success' AND upgrade_for_plan IS NULL;
  IF v_team.spot_team_pass_price IS NOT NULL
    AND (v_team.status NOT IN ('confirmed', 'checked_in') OR v_team.amount_paid < v_team.spot_team_pass_price) THEN
    RAISE EXCEPTION 'Confirm the original spot payment before requesting a meals upgrade.';
  END IF;
  v_meals_price := coalesce(v_team.spot_team_pass_meals_price, 1199);
  v_balance := greatest(0, v_meals_price - v_paid);
  IF v_balance=0 THEN
    UPDATE public.teams SET registration_plan='team_pass_meals',registration_plan_id='team_pass_meals',original_price=v_meals_price,coupon_discount=0,amount_paid=v_paid,updated_at=now() WHERE id=p_team_id;
    INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(p_team_id,p_actor_id,'registration_plan_upgraded',jsonb_build_object('from','team_pass','to','team_pass_meals','balancePaid',0,'originalPrice',v_meals_price,'amountPaid',v_paid));
    RETURN jsonb_build_object('teamId',p_team_id,'plan','team_pass_meals','originalPrice',v_meals_price,'amountPaid',v_paid,'balanceDue',0,'paymentOrderId',null);
  END IF;
  SELECT * INTO v_payment FROM public.payments WHERE team_id=p_team_id AND upgrade_for_plan='team_pass_meals' AND status IN ('created','processing') ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,status,receipt,registration_plan,original_amount,discount_amount,upgrade_for_plan)
    VALUES(p_team_id,v_team.edition_slug,'cash_on_site','cash_upgrade_'||gen_random_uuid()::text,v_balance,round(v_balance*100)::integer,'INR','created','UPG-'||substring(p_team_id::text,1,8),'team_pass_meals',v_balance,0,'team_pass_meals') RETURNING * INTO v_payment;
  END IF;
  INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(p_team_id,p_actor_id,'registration_plan_upgrade_requested',jsonb_build_object('from','team_pass','to','team_pass_meals','balanceDue',v_balance,'originalPrice',v_meals_price,'amountAlreadyPaid',v_paid,'paymentOrderId',v_payment.order_id));
  RETURN jsonb_build_object('teamId',p_team_id,'plan','team_pass_meals','originalPrice',v_meals_price,'amountPaid',v_paid,'balanceDue',v_payment.amount,'paymentOrderId',v_payment.order_id);
END;
$$;
REVOKE ALL ON FUNCTION public.upgrade_team_registration_plan(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.upgrade_team_registration_plan(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.confirm_on_site_payment(
  p_order_id text,
  p_confirmed_by text,
  p_method text,
  p_reference text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  payment public.payments%ROWTYPE;
  squad_id uuid;
  reference text := NULLIF(btrim(p_reference), '');
BEGIN
  IF p_method IS NULL OR p_method NOT IN ('cash', 'upi')
     OR (p_method = 'upi' AND (reference IS NULL OR length(reference) NOT BETWEEN 6 AND 64)) THEN
    RAISE EXCEPTION 'Enter a valid collection method and UPI reference.';
  END IF;

  SELECT team_id INTO squad_id FROM public.payments WHERE order_id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cash payment record was not found.';
  END IF;

  -- Plan upgrades also lock the squad before writing payment records.
  PERFORM id FROM public.teams WHERE id = squad_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment squad was not found.';
  END IF;

  SELECT * INTO payment FROM public.payments
  WHERE order_id = p_order_id AND team_id = squad_id FOR UPDATE;
  IF NOT FOUND OR payment.provider <> 'cash_on_site' THEN
    RAISE EXCEPTION 'Only on-site cash payments can be confirmed here.';
  END IF;
  IF payment.status = 'success' THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'teamId', squad_id);
  END IF;
  IF payment.status NOT IN ('created', 'processing') THEN
    RAISE EXCEPTION 'This payment can no longer be confirmed.';
  END IF;

  UPDATE public.payments
  SET status = 'success',
      payment_id = COALESCE(reference, 'cash_received_' || p_confirmed_by),
      collection_method = p_method,
      collection_reference = reference,
      verified_at = now(),
      updated_at = now()
  WHERE id = payment.id;

  IF payment.upgrade_for_plan = 'team_pass_meals' THEN
    UPDATE public.teams
    SET registration_plan = payment.upgrade_for_plan, registration_plan_id = payment.upgrade_for_plan,
        original_price = coalesce(spot_team_pass_meals_price, 1199),
        coupon_discount = 0, amount_paid = coalesce(spot_team_pass_meals_price, 1199), updated_at = now()
    WHERE id = squad_id;
  ELSE
    UPDATE public.teams
    SET status = CASE WHEN status = 'checked_in' THEN status ELSE 'confirmed' END,
        amount_paid = payment.amount, updated_at = now()
    WHERE id = squad_id;
  END IF;

  RETURN jsonb_strip_nulls(jsonb_build_object(
    'success', true, 'duplicate', false, 'teamId', squad_id, 'plan', payment.upgrade_for_plan
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_on_site_payment(text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_on_site_payment(text, text, text, text) TO service_role;

COMMIT;
