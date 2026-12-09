-- Public checkout has two explicit actions: save a squad, then start payment.
-- The saved price/coupon is authoritative for the eventual gateway order.
ALTER TABLE public.teams
  ADD COLUMN public_checkout_deferred boolean NOT NULL DEFAULT false,
  ADD COLUMN deferred_coupon_reservation_id text;

CREATE FUNCTION public.create_deferred_public_team(
  p_edition_slug text, p_team_name text, p_problem_statement text, p_solution_medium text,
  p_captain_name text, p_captain_email text, p_captain_phone text, p_captain_consent boolean,
  p_participants jsonb, p_fee numeric, p_order_id text, p_provider text, p_registration_plan_id text,
  p_original_fee numeric, p_discount_amount numeric, p_coupon_reservation_id text, p_hardware_details text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_result jsonb;
  v_team_id uuid;
BEGIN
  IF p_fee IS NULL OR p_fee < 0 OR (p_fee > 0 AND (p_order_id IS NOT NULL OR p_provider IS NULL OR p_provider NOT IN ('cashfree', 'razorpay')))
    OR (p_fee = 0 AND (p_provider IS DISTINCT FROM 'free_exemption'
      OR p_coupon_reservation_id IS NULL OR p_order_id IS DISTINCT FROM p_coupon_reservation_id)) THEN
    RAISE EXCEPTION 'Save the squad before opening a payment order.';
  END IF;

  -- The existing RPC checks configured prices, dates, consent, duplicate
  -- accounts and coupon eligibility under the edition lock.
  v_result := public.create_team_with_hardware(
    p_edition_slug, p_team_name, p_problem_statement, p_solution_medium, p_captain_name, p_captain_email,
    p_captain_phone, p_captain_consent, p_participants, p_fee, p_order_id, p_provider, p_registration_plan_id,
    p_original_fee, p_discount_amount, p_coupon_reservation_id, p_hardware_details
  );
  v_team_id := (v_result->>'team_id')::uuid;
  UPDATE public.teams
  SET original_price = p_original_fee, coupon_discount = p_discount_amount, public_checkout_deferred = (p_fee > 0),
      deferred_coupon_reservation_id = CASE WHEN p_fee > 0 THEN p_coupon_reservation_id END
  WHERE id = v_team_id;
  IF p_fee = 0 THEN
    -- A fully subsidized squad keeps its zero-value accounting row and
    -- consumes its coupon, but never calls a gateway.
    UPDATE public.payments SET original_amount = p_original_fee, discount_amount = p_discount_amount
    WHERE team_id = v_team_id AND order_id = p_order_id;
    PERFORM public.redeem_discount_coupon_for_payment(p_order_id);
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_deferred_public_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_deferred_public_team(text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text) TO service_role;

CREATE FUNCTION public.attach_deferred_coupon_to_checkout() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_available boolean;
BEGIN
  IF NEW.provider NOT IN ('cashfree', 'razorpay') OR NEW.status <> 'created' OR NEW.upgrade_for_plan IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = NEW.team_id;
  IF v_team.public_checkout_deferred AND NOT EXISTS (
    SELECT 1 FROM public.payments WHERE team_id = NEW.team_id AND plan_change_retired_at IS NULL
  ) THEN
    SELECT true INTO v_available FROM public.event_config ec
      CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(ec.registration_plans) AS plan
      WHERE ec.edition_slug = v_team.edition_slug AND ec.public_checkout_enabled IS TRUE
        AND ec.enabled_payment_gateways ? NEW.provider
        AND plan->>'id' = v_team.registration_plan AND coalesce(plan->>'active', 'true') <> 'false'
      LIMIT 1 FOR SHARE OF ec;
    IF v_available IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'This saved plan or payment gateway is no longer available. Refresh your payment options.';
    END IF;
  END IF;
  IF v_team.deferred_coupon_reservation_id IS NULL THEN
    RETURN NEW;
  END IF;
  -- Claim the saved reservation in the same transaction that stores the
  -- payment order. If it already expired or was released, never expose a
  -- new discounted gateway order and never silently charge the full price.
  UPDATE public.teams SET deferred_coupon_reservation_id = NULL
  WHERE id = NEW.team_id AND status = 'pending_payment'
    AND deferred_coupon_reservation_id = v_team.deferred_coupon_reservation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The squad checkout changed. Refresh before trying again.';
  END IF;

  UPDATE public.discount_coupon_redemptions
  SET payment_order_id = NEW.order_id, reserved_at = now()
  WHERE team_id = NEW.team_id AND payment_order_id = v_team.deferred_coupon_reservation_id
    AND status = 'reserved' AND original_amount = v_team.original_price AND discount_amount = v_team.coupon_discount
    AND final_amount = NEW.amount;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Your saved coupon is no longer available. Contact Helpdesk before paying.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.attach_deferred_coupon_to_checkout() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER attach_deferred_coupon_to_checkout
BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.attach_deferred_coupon_to_checkout();

NOTIFY pgrst, 'reload schema';
