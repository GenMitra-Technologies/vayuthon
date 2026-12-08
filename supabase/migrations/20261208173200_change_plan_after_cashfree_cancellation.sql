ALTER TABLE public.payments ADD COLUMN plan_change_retired_at timestamptz;

-- Only unstarted, unpaid checkouts may be repriced. Payment attachment and
-- plan changes take the same team lock; a stale gateway order is never exposed.
CREATE OR REPLACE FUNCTION public.change_pending_registration_plan(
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
    OR (v_team.checkout_started_at IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM public.payments WHERE team_id = p_team_id AND plan_change_retired_at IS NOT NULL))
    OR EXISTS (SELECT 1 FROM public.payments WHERE team_id = p_team_id
      AND (plan_change_retired_at IS NULL OR status IN ('success', 'refunded')))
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

CREATE OR REPLACE FUNCTION public.attach_first_registration_payment(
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
    OR EXISTS (SELECT 1 FROM public.payments WHERE team_id = p_team_id
      AND (plan_change_retired_at IS NULL OR status IN ('success', 'refunded'))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The squad or checkout changed. Refresh payment details before continuing.';
  END IF;
  INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, status, receipt)
    VALUES (p_team_id, v_team.edition_slug, p_provider, p_order_id, p_amount, p_amount_subunits, p_currency, 'created', p_receipt);
  UPDATE public.teams SET checkout_started_at = now() WHERE id = p_team_id;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_first_registration_payment(uuid,text,text,text,numeric,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_first_registration_payment(uuid,text,text,text,numeric,integer,text,text) TO service_role;

-- The Worker calls this only after confirming each exact order is terminal.
-- Compare the complete live order set again under the same team lock used by
-- new payment inserts. If a payment won the race, do not change the plan.
CREATE FUNCTION public.change_registration_plan_after_cashfree(
  p_team_id uuid, p_actor_id uuid, p_actor_email text, p_current_plan text,
  p_new_plan text, p_expected_price numeric, p_cancelled_cashfree_orders text[]
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_orders text[];
  v_invalid boolean;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND OR v_team.status IS DISTINCT FROM 'pending_payment'
    OR coalesce(v_team.amount_paid, 0) <> 0 OR coalesce(v_team.coupon_discount, 0) <> 0 THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Payment is no longer eligible for a plan change.';
  END IF;
  SELECT array_agg(order_id ORDER BY order_id),
    bool_or(provider <> 'cashfree' OR status NOT IN ('created', 'processing', 'failed') OR upgrade_for_plan IS NOT NULL)
    INTO v_orders, v_invalid FROM public.payments WHERE team_id = p_team_id
      AND (plan_change_retired_at IS NULL OR status IN ('success', 'refunded'));
  IF coalesce(cardinality(v_orders), 0) NOT BETWEEN 1 AND 5 OR v_invalid IS DISTINCT FROM false
     OR v_orders IS DISTINCT FROM ARRAY(SELECT value FROM unnest(p_cancelled_cashfree_orders) value ORDER BY value) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The existing checkout changed. Refresh payment details before continuing.';
  END IF;

  UPDATE public.payments SET status = 'failed', plan_change_retired_at = now(), updated_at = now()
    WHERE team_id = p_team_id AND order_id = ANY(v_orders);
  UPDATE public.helpdesk_payment_links SET revoked_at = now()
    WHERE team_id = p_team_id AND order_id = ANY(v_orders) AND revoked_at IS NULL;
  UPDATE public.teams SET checkout_started_at = NULL WHERE id = p_team_id;

  -- Includes rechecking the captain, current/target prices, availability and
  -- coupon reservations. Any failure rolls back the retirement and repricing.
  PERFORM public.change_pending_registration_plan(
    p_team_id, p_actor_id, p_actor_email, p_current_plan, p_new_plan, p_expected_price);
END;
$$;
REVOKE ALL ON FUNCTION public.change_registration_plan_after_cashfree(uuid,uuid,text,text,text,numeric,text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.change_registration_plan_after_cashfree(uuid,uuid,text,text,text,numeric,text[]) TO service_role;

-- Also serialize existing retry/helpdesk paths that can create another order.
-- The gateway session is only returned once the fresh insert succeeds.
CREATE FUNCTION public.guard_repriced_registration_checkout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_team public.teams%ROWTYPE;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = NEW.team_id FOR UPDATE;
  IF FOUND AND EXISTS (SELECT 1 FROM public.payments WHERE team_id = NEW.team_id AND plan_change_retired_at IS NOT NULL)
    AND (v_team.status IS DISTINCT FROM 'pending_payment'
      OR NEW.amount IS DISTINCT FROM v_team.original_price - coalesce(v_team.coupon_discount, 0)
      OR (NEW.registration_plan IS NOT NULL AND NEW.registration_plan IS DISTINCT FROM v_team.registration_plan)
      OR NEW.amount_subunits IS DISTINCT FROM round(NEW.amount * 100)) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The squad or checkout changed. Refresh payment details before continuing.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_repriced_registration_checkout() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_repriced_registration_checkout BEFORE INSERT ON public.payments
FOR EACH ROW WHEN (NEW.provider IN ('cashfree', 'razorpay') AND NEW.status = 'created' AND NEW.upgrade_for_plan IS NULL)
EXECUTE FUNCTION public.guard_repriced_registration_checkout();

NOTIFY pgrst, 'reload schema';
