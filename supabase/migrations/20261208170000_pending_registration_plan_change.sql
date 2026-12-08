-- Only unstarted, unpaid checkouts may be repriced. Payment attachment and
-- plan changes take the same team lock; a stale gateway order is never exposed.
CREATE FUNCTION public.change_pending_registration_plan(
  p_team_id uuid, p_actor_id uuid, p_actor_email text, p_current_plan text,
  p_new_plan text, p_expected_price numeric
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_plan jsonb;
  v_base numeric;
  v_price numeric;
  v_spot boolean;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND OR p_actor_id IS NULL OR
    (CASE WHEN v_team.captain_user_id IS NOT NULL THEN v_team.captain_user_id <> p_actor_id
     ELSE nullif(lower(v_team.captain_email), '') IS DISTINCT FROM lower(p_actor_email)
       OR nullif(p_actor_email, '') IS NULL END) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Only the squad captain can change the registration plan.';
  END IF;

  IF v_team.status IS DISTINCT FROM 'pending_payment' OR coalesce(v_team.amount_paid, 0) <> 0
    OR coalesce(v_team.coupon_discount, 0) <> 0 OR coalesce(v_team.original_price, 0) <= 0
    OR v_team.checkout_started_at IS NOT NULL
    OR EXISTS (SELECT 1 FROM public.payments WHERE team_id = p_team_id)
    OR EXISTS (SELECT 1 FROM public.discount_coupon_redemptions
      WHERE team_id = p_team_id AND status IN ('reserved', 'redeemed')) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The plan can only be changed before checkout starts and while payment is pending.';
  END IF;

  IF p_current_plan IS NULL OR p_current_plan NOT IN ('team_pass', 'team_pass_meals')
    OR coalesce(v_team.registration_plan, v_team.registration_plan_id) IS DISTINCT FROM p_current_plan
    OR p_new_plan IS NULL OR p_new_plan NOT IN ('team_pass', 'team_pass_meals') OR p_new_plan = p_current_plan THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The selected plan changed. Refresh and review your options.';
  END IF;

  v_base := CASE p_new_plan WHEN 'team_pass' THEN 499 ELSE 1199 END;
  SELECT plan INTO v_plan FROM public.event_config ec
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(ec.registration_plans) AS plan
    WHERE ec.edition_slug = v_team.edition_slug AND plan->>'id' = p_new_plan LIMIT 1 FOR SHARE OF ec;
  IF v_plan IS NULL OR v_plan->>'active' = 'false' OR (v_plan->>'price')::numeric IS DISTINCT FROM v_base
    OR v_plan->>'name' IS DISTINCT FROM (CASE p_new_plan WHEN 'team_pass' THEN 'Team Pass' ELSE 'Team Pass + Meals' END)
    OR coalesce(v_plan->>'mealsIncluded', v_plan->>'includes_food', v_plan->>'includesFood', 'false')::boolean
       IS DISTINCT FROM (p_new_plan = 'team_pass_meals') THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This registration plan is no longer available.';
  END IF;
  v_spot := v_team.spot_registration_surcharge IS NOT NULL OR v_team.spot_team_pass_price IS NOT NULL
    OR v_team.spot_team_pass_meals_price IS NOT NULL;
  v_price := CASE WHEN NOT v_spot THEN v_base WHEN p_new_plan = 'team_pass'
    THEN v_team.spot_team_pass_price ELSE v_team.spot_team_pass_meals_price END;
  IF v_price IS NULL OR v_price < v_base OR v_price IS DISTINCT FROM p_expected_price THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The plan price changed. Refresh and review the current price.';
  END IF;
  UPDATE public.teams SET registration_plan = p_new_plan, registration_plan_id = p_new_plan,
    original_price = v_price, updated_at = now(), spot_registration_surcharge = CASE WHEN v_spot THEN v_price - v_base ELSE NULL END
    WHERE id = p_team_id;
  INSERT INTO public.team_change_audit(team_id, actor_id, action, details)
    VALUES (p_team_id, p_actor_id, 'registration_plan_changed',
      jsonb_build_object('from', p_current_plan, 'to', p_new_plan, 'previousPrice', v_team.original_price, 'price', v_price));
END;
$$;
REVOKE ALL ON FUNCTION public.change_pending_registration_plan(uuid,uuid,text,text,text,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_pending_registration_plan(uuid,uuid,text,text,text,numeric) TO service_role;

CREATE FUNCTION public.attach_first_registration_payment(
  p_team_id uuid, p_expected_plan text, p_provider text, p_order_id text, p_amount numeric,
  p_amount_subunits integer, p_currency text, p_receipt text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_team public.teams%ROWTYPE;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.status IS DISTINCT FROM 'pending_payment' OR coalesce(v_team.amount_paid, 0) <> 0
    OR coalesce(v_team.registration_plan, v_team.registration_plan_id) IS DISTINCT FROM p_expected_plan
    OR p_provider IS NULL OR p_provider NOT IN ('cashfree', 'razorpay')
    OR p_amount IS NULL OR p_amount <= 0 OR p_amount IS DISTINCT FROM v_team.original_price - coalesce(v_team.coupon_discount, 0)
    OR p_amount_subunits IS DISTINCT FROM round(p_amount * 100)
    OR EXISTS (SELECT 1 FROM public.payments WHERE team_id = p_team_id) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The squad or checkout changed. Refresh payment details before continuing.';
  END IF;
  INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, status, receipt)
    VALUES (p_team_id, v_team.edition_slug, p_provider, p_order_id, p_amount, p_amount_subunits, p_currency, 'created', p_receipt);
  UPDATE public.teams SET checkout_started_at = now() WHERE id = p_team_id;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_first_registration_payment(uuid,text,text,text,numeric,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_first_registration_payment(uuid,text,text,text,numeric,integer,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';
