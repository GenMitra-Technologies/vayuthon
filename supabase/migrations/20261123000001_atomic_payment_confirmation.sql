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
    SET registration_plan = payment.upgrade_for_plan, original_price = 1199,
        coupon_discount = 0, amount_paid = 1199, updated_at = now()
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

CREATE OR REPLACE FUNCTION public.confirm_gateway_payment(
  p_order_id text,
  p_payment_id text,
  p_signature text,
  p_amount_subunits bigint,
  p_currency text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  payment public.payments%ROWTYPE;
  squad_id uuid;
BEGIN
  SELECT team_id INTO squad_id FROM public.payments WHERE order_id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment order is unavailable.';
  END IF;

  PERFORM id FROM public.teams WHERE id = squad_id FOR UPDATE;
  SELECT * INTO payment FROM public.payments
  WHERE order_id = p_order_id AND team_id = squad_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment order is unavailable.';
  END IF;
  IF payment.status = 'success' THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'teamId', squad_id);
  END IF;
  IF payment.status NOT IN ('created', 'processing') THEN
    RAISE EXCEPTION USING ERRCODE = 'P2201', MESSAGE = 'Cannot transition payment from a terminal status.';
  END IF;
  IF p_amount_subunits IS NOT NULL AND p_amount_subunits <> payment.amount_subunits THEN
    RAISE EXCEPTION USING ERRCODE = 'P2201', MESSAGE = 'Amount mismatch for this payment.';
  END IF;
  IF p_currency IS NOT NULL AND upper(p_currency) <> upper(payment.currency) THEN
    RAISE EXCEPTION USING ERRCODE = 'P2201', MESSAGE = 'Currency mismatch for this payment.';
  END IF;

  UPDATE public.payments
  SET status = 'success', payment_id = p_payment_id, signature = p_signature,
      verified_at = now(), updated_at = now()
  WHERE id = payment.id;

  IF payment.registration_plan IS NOT NULL THEN
    UPDATE public.teams
    SET registration_plan = payment.registration_plan,
        original_price = COALESCE(payment.original_amount, payment.amount),
        coupon_discount = COALESCE(payment.discount_amount, 0)
    WHERE id = squad_id AND registration_plan IS NULL;
  END IF;

  UPDATE public.teams
  SET status = CASE WHEN status = 'checked_in' THEN status ELSE 'confirmed' END,
      amount_paid = payment.amount, updated_at = now()
  WHERE id = squad_id;

  PERFORM public.redeem_discount_coupon_for_payment(p_order_id);
  RETURN jsonb_build_object('success', true, 'duplicate', false, 'teamId', squad_id);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_gateway_payment(text, text, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_gateway_payment(text, text, text, bigint, text) TO service_role;
