ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS registration_plans jsonb NOT NULL DEFAULT '[{"id":"team_pass","name":"Team Pass","price":499,"mealsIncluded":false},{"id":"team_pass_meals","name":"Team Pass + Meals","price":1199,"mealsIncluded":true}]'::jsonb;
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS registration_plan text CHECK (registration_plan IN ('team_pass','team_pass_meals')),
  ADD COLUMN IF NOT EXISTS original_price numeric(10,2) CHECK (original_price >= 0),
  ADD COLUMN IF NOT EXISTS coupon_discount numeric(10,2) NOT NULL DEFAULT 0 CHECK (coupon_discount >= 0),
  ADD COLUMN IF NOT EXISTS amount_paid numeric(10,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0);
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS registration_plan text CHECK (registration_plan IN ('team_pass','team_pass_meals')),
  ADD COLUMN IF NOT EXISTS original_amount numeric(10,2) CHECK (original_amount >= 0),
  ADD COLUMN IF NOT EXISTS discount_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS upgrade_for_plan text CHECK (upgrade_for_plan IN ('team_pass_meals'));
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS collection_method text CHECK (collection_method IN ('cash','upi'));
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS collection_reference text;
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_provider_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_provider_check CHECK (provider IN ('razorpay','cashfree','free_exemption','cash_on_site'));
ALTER TABLE public.payments ALTER COLUMN original_amount SET DEFAULT 0;
UPDATE public.event_config SET registration_plans = '[{"id":"team_pass","name":"Team Pass","price":499,"mealsIncluded":false},{"id":"team_pass_meals","name":"Team Pass + Meals","price":1199,"mealsIncluded":true}]'::jsonb;
WITH payment_totals AS (
  SELECT DISTINCT ON (team_id) team_id, amount, status FROM public.payments ORDER BY team_id, created_at DESC
)
UPDATE public.teams t
SET registration_plan = 'team_pass',
    original_price = coalesce(p.amount, 499),
    coupon_discount = coalesce(r.discount_amount, 0),
    amount_paid = CASE WHEN p.status = 'success' THEN coalesce(p.amount, 0) ELSE 0 END
FROM payment_totals p
LEFT JOIN public.discount_coupon_redemptions r ON r.team_id = p.team_id AND r.status = 'redeemed'
WHERE t.id = p.team_id AND t.registration_plan IS NULL;
UPDATE public.teams SET registration_plan='team_pass',original_price=499,amount_paid=0 WHERE registration_plan IS NULL;
UPDATE public.payments p
SET registration_plan = coalesce(t.registration_plan, 'team_pass'),
    original_amount = coalesce(r.original_amount, p.amount),
    discount_amount = coalesce(r.discount_amount, 0)
FROM public.teams t
LEFT JOIN public.discount_coupon_redemptions r ON r.team_id = t.id AND r.status IN ('reserved','redeemed')
WHERE p.team_id = t.id AND p.registration_plan IS NULL;
UPDATE public.event_config
SET redemption_items = '[{"key":"swag_kit","label":"Welcome Swag & ID Kit","category":"swag","maxCount":1,"isActive":true},{"key":"meal_day1_lunch","label":"Lunch on 19 Dec","category":"meal","maxCount":1,"isActive":true,"registrationPlan":"team_pass_meals"},{"key":"meal_day1_dinner","label":"Dinner on 19 Dec","category":"meal","maxCount":1,"isActive":true,"registrationPlan":"team_pass_meals"}]'::jsonb;
-- Extend the atomic registration RPC with the selected plan and its original price.
-- The route passes the discounted price as p_fee; plan and original price are explicit.
CREATE OR REPLACE FUNCTION public.create_team_with_participants(
  p_edition_slug text, p_team_name text, p_problem_statement text,
  p_solution_medium text, p_captain_name text, p_captain_email text,
  p_captain_phone text, p_captain_consent boolean, p_participants jsonb,
  p_fee numeric, p_order_id text, p_provider text, p_registration_plan text,
  p_original_price numeric, p_coupon_discount numeric
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_team_id uuid; v_participant jsonb; v_count integer;
  v_min_size integer; v_max_size integer; v_status text;
  v_reg_open timestamptz; v_reg_close timestamptz;
  v_initial_status text; v_has_captain boolean := false; v_email text;
BEGIN
  IF p_registration_plan NOT IN ('team_pass','team_pass_meals') THEN RAISE EXCEPTION 'A valid registration plan is required'; END IF;
  IF p_original_price < 0 OR p_coupon_discount < 0 OR p_fee < 0 THEN RAISE EXCEPTION 'Registration amounts cannot be negative'; END IF;
  SELECT min_team_size,max_team_size,status,registration_open_at,registration_close_at
    INTO v_min_size,v_max_size,v_status,v_reg_open,v_reg_close FROM public.event_config WHERE edition_slug=p_edition_slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edition % does not exist',p_edition_slug; END IF;
  IF v_status <> 'REGISTRATION_OPEN' THEN RAISE EXCEPTION 'Registration is currently closed for edition % (status: %)',p_edition_slug,v_status; END IF;
  IF v_reg_open IS NOT NULL AND now() < v_reg_open THEN RAISE EXCEPTION 'Registration has not yet opened for edition %',p_edition_slug; END IF;
  IF v_reg_close IS NOT NULL AND now() > v_reg_close THEN RAISE EXCEPTION 'Registration deadline has passed for edition %',p_edition_slug; END IF;
  IF p_captain_consent IS NOT TRUE THEN RAISE EXCEPTION 'Captain must provide explicit consent for all squad members.'; END IF;
  v_count := jsonb_array_length(p_participants);
  IF v_count < v_min_size OR v_count > v_max_size THEN RAISE EXCEPTION 'Squad must have between % and % members. Received: %',v_min_size,v_max_size,v_count; END IF;
  v_initial_status := CASE WHEN p_fee <= 0 THEN 'confirmed' ELSE 'pending_payment' END;
  INSERT INTO public.teams(edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,captain_consent,status,registration_plan,original_price,coupon_discount,amount_paid)
  VALUES(p_edition_slug,trim(p_team_name),trim(p_problem_statement),p_solution_medium,trim(p_captain_name),lower(trim(p_captain_email)),trim(p_captain_phone),p_captain_consent,v_initial_status,p_registration_plan,p_original_price,p_coupon_discount,0)
  RETURNING id INTO v_team_id;
  FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants) LOOP
    v_email := lower(trim(v_participant->>'email'));
    IF v_email IS NULL OR v_email='' THEN RAISE EXCEPTION 'Participant email cannot be empty.'; END IF;
    IF coalesce((v_participant->>'is_captain')::boolean,false) THEN v_has_captain := true; END IF;
    INSERT INTO public.participants(team_id,edition_slug,name,email,phone,college,degree,graduation_year,is_captain,checkin_token,college_id,participant_status,organization,job_role)
    VALUES(v_team_id,p_edition_slug,trim(v_participant->>'name'),v_email,trim(v_participant->>'phone'),trim(v_participant->>'college'),trim(v_participant->>'degree'),(v_participant->>'graduation_year')::integer,coalesce((v_participant->>'is_captain')::boolean,false),gen_random_uuid(),nullif(v_participant->>'college_id','')::uuid,coalesce(v_participant->>'participant_status','student'),coalesce(v_participant->>'organization',''),coalesce(v_participant->>'job_role',''));
  END LOOP;
  IF NOT v_has_captain THEN RAISE EXCEPTION 'At least one participant must be designated as team captain.'; END IF;
  IF p_order_id IS NOT NULL THEN
    INSERT INTO public.payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,status,receipt,registration_plan,original_amount,discount_amount)
    VALUES(v_team_id,p_edition_slug,p_provider,p_order_id,p_fee,round(p_fee*100)::integer,CASE WHEN p_fee<=0 THEN 'success' ELSE 'created' END,'RCPT-'||substring(v_team_id::text,1,8),p_registration_plan,p_original_price,p_coupon_discount);
  END IF;
  RETURN jsonb_build_object('team_id',v_team_id,'status',v_initial_status,'participant_count',v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.create_team_with_participants(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_with_participants(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric) TO service_role;
CREATE OR REPLACE FUNCTION public.upgrade_team_registration_plan(p_team_id uuid, p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_team public.teams; v_paid numeric; v_balance numeric; v_payment public.payments;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id=p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Squad not found.'; END IF;
  IF v_team.registration_plan <> 'team_pass' THEN RAISE EXCEPTION 'Only Team Pass registrations can be upgraded.'; END IF;
  SELECT coalesce(sum(amount),0) INTO v_paid FROM public.payments WHERE team_id=p_team_id AND status='success' AND upgrade_for_plan IS NULL;
  v_balance := greatest(0,1199-v_paid);
  IF v_balance=0 THEN
    UPDATE public.teams SET registration_plan='team_pass_meals',original_price=1199,coupon_discount=0,amount_paid=v_paid,updated_at=now() WHERE id=p_team_id;
    INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(p_team_id,p_actor_id,'registration_plan_upgraded',jsonb_build_object('from','team_pass','to','team_pass_meals','balancePaid',0,'originalPrice',1199,'amountPaid',v_paid));
    RETURN jsonb_build_object('teamId',p_team_id,'plan','team_pass_meals','originalPrice',1199,'amountPaid',v_paid,'balanceDue',0,'paymentOrderId',null);
  END IF;
  SELECT * INTO v_payment FROM public.payments WHERE team_id=p_team_id AND upgrade_for_plan='team_pass_meals' AND status IN ('created','processing') ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,currency,status,receipt,registration_plan,original_amount,discount_amount,upgrade_for_plan)
    VALUES(p_team_id,v_team.edition_slug,'cash_on_site','cash_upgrade_'||gen_random_uuid()::text,v_balance,round(v_balance*100)::integer,'INR','created','UPG-'||substring(p_team_id::text,1,8),'team_pass_meals',v_balance,0,'team_pass_meals') RETURNING * INTO v_payment;
  END IF;
  INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(p_team_id,p_actor_id,'registration_plan_upgrade_requested',jsonb_build_object('from','team_pass','to','team_pass_meals','balanceDue',v_balance,'originalPrice',1199,'amountAlreadyPaid',v_paid,'paymentOrderId',v_payment.order_id));
  RETURN jsonb_build_object('teamId',p_team_id,'plan','team_pass_meals','originalPrice',1199,'amountPaid',v_paid,'balanceDue',v_payment.amount,'paymentOrderId',v_payment.order_id);
END;
$$;
REVOKE ALL ON FUNCTION public.upgrade_team_registration_plan(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.upgrade_team_registration_plan(uuid,uuid) TO service_role;
-- Spot registrations use a separate trusted onboarder flow; keep its RPC signature
-- and populate a plan only when the route explicitly supplies one in later work.

-- A meal redemption must carry an entitled team plan even if a volunteer calls the API directly.
CREATE OR REPLACE FUNCTION public.enforce_meal_registration_plan()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_plan text;
BEGIN
  IF NEW.item_type IN ('meal_day1_lunch', 'meal_day1_dinner') THEN
    SELECT registration_plan INTO v_plan FROM public.teams WHERE id = NEW.squad_id;
    IF v_plan IS DISTINCT FROM 'team_pass_meals' THEN
      RAISE EXCEPTION 'This registration plan does not include meals.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_meal_registration_plan() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enforce_meal_registration_plan BEFORE INSERT ON public.participant_redemptions
FOR EACH ROW EXECUTE FUNCTION public.enforce_meal_registration_plan();
