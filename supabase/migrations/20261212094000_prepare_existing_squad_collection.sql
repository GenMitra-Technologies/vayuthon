-- Preparing a desk collection locks out online checkout without marking the squad paid.
CREATE FUNCTION public.prepare_existing_squad_collection(
  p_team_id uuid, p_edition text, p_actor_id uuid, p_plan text,
  p_amount_subunits integer, p_currency text, p_closed_orders text[]
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_config public.event_config%ROWTYPE;
  v_orders text[];
  v_blocked boolean;
  v_order text := 'cash_desk_' || p_team_id::text;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND edition_slug = p_edition FOR UPDATE;
  IF NOT FOUND OR v_team.status IS DISTINCT FROM 'pending_payment'
    OR coalesce(v_team.amount_paid, 0) <> 0 OR coalesce(v_team.coupon_discount, 0) <> 0
    OR v_team.deferred_coupon_reservation_id IS NOT NULL
    OR (v_team.spot_registration_surcharge IS NOT NULL OR v_team.spot_team_pass_price IS NOT NULL OR v_team.spot_team_pass_meals_price IS NOT NULL)
    OR coalesce(v_team.registration_plan, v_team.registration_plan_id) IS DISTINCT FROM p_plan
    OR p_plan IS NULL OR p_plan NOT IN ('team_pass', 'team_pass_meals')
    OR p_amount_subunits IS NULL OR p_amount_subunits <= 0
    OR v_team.original_price * 100 IS DISTINCT FROM p_amount_subunits::numeric THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This squad or the balance changed. Look it up again.';
  END IF;

  SELECT * INTO v_config FROM public.event_config WHERE edition_slug = p_edition FOR SHARE;
  IF NOT FOUND OR (v_config.registration_close_at IS NOT NULL AND v_config.registration_close_at <= clock_timestamp()) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Regular registration has closed.';
  END IF;
  IF upper(coalesce(v_config.currency, 'INR')) IS DISTINCT FROM p_currency THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Payment currency changed. Look up the squad again.';
  END IF;
  IF v_config.squad_registration_limit IS NOT NULL AND (
    SELECT count(*) FROM public.teams WHERE edition_slug = p_edition AND status IN ('confirmed', 'checked_in')
  ) >= v_config.squad_registration_limit THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Squad capacity has been reached.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_config.registration_plans) plan
    WHERE plan->>'id' = p_plan AND coalesce(plan->>'active', 'true') <> 'false'
  ) OR EXISTS (
    SELECT 1 FROM public.discount_coupon_redemptions WHERE team_id = p_team_id AND status = 'reserved'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This plan or coupon needs review before accepting an offline payment.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments WHERE team_id = p_team_id AND order_id = v_order AND provider = 'cash_on_site'
      AND status = 'created' AND amount_subunits = p_amount_subunits
  ) THEN
    RETURN jsonb_build_object('success', true, 'orderId', v_order, 'alreadyPrepared', true);
  END IF;
  SELECT coalesce(array_agg(order_id ORDER BY order_id), ARRAY[]::text[]),
    coalesce(bool_or(provider IS DISTINCT FROM 'cashfree' OR status NOT IN ('created','processing','failed')
      OR upgrade_for_plan IS NOT NULL OR upper(currency) IS DISTINCT FROM upper(coalesce(v_config.currency,'INR'))
      OR amount_subunits IS DISTINCT FROM p_amount_subunits), false)
    INTO v_orders, v_blocked FROM public.payments WHERE team_id = p_team_id
      AND (plan_change_retired_at IS NULL OR status IN ('success','refunded'));
  IF v_blocked OR cardinality(v_orders) > 5 OR p_closed_orders IS NULL
    OR v_orders IS DISTINCT FROM ARRAY(SELECT value FROM unnest(p_closed_orders) value ORDER BY value)
    OR (cardinality(v_orders) = 0 AND v_team.checkout_started_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'The online checkout changed or could not be closed. Do not collect again.';
  END IF;

  UPDATE public.payments SET status = 'failed', plan_change_retired_at = now(), updated_at = now()
    WHERE team_id = p_team_id AND order_id = ANY(v_orders);
  UPDATE public.helpdesk_payment_links SET revoked_at = now()
    WHERE team_id = p_team_id AND order_id = ANY(v_orders) AND revoked_at IS NULL;
  INSERT INTO public.payments(team_id, edition_slug, provider, order_id, amount, amount_subunits, currency, status, receipt)
    VALUES (p_team_id, p_edition, 'cash_on_site', v_order, p_amount_subunits / 100.0, p_amount_subunits,
      upper(coalesce(v_config.currency,'INR')), 'created', 'DESK-' || left(p_team_id::text,8));
  UPDATE public.teams SET checkout_started_at = now() WHERE id = p_team_id;
  INSERT INTO public.team_change_audit(team_id, actor_id, action, details)
    VALUES (p_team_id, p_actor_id, 'offline_collection_prepared',
      jsonb_build_object('orderId', v_order, 'closedOnlineOrders', v_orders, 'amountSubunits', p_amount_subunits));
  RETURN jsonb_build_object('success', true, 'orderId', v_order);
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_existing_squad_collection(uuid,text,uuid,text,integer,text,text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_existing_squad_collection(uuid,text,uuid,text,integer,text,text[]) TO service_role;

-- Serialize with desk preparation even when a retry has already asked the gateway
-- for a session. The retry only exposes the session after its insert succeeds.
CREATE FUNCTION public.guard_online_checkout_during_desk_collection() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  PERFORM id FROM public.teams WHERE id = NEW.team_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.payments WHERE team_id = NEW.team_id
      AND order_id = 'cash_desk_' || NEW.team_id::text AND provider = 'cash_on_site'
      AND status IN ('created', 'processing', 'success')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This squad has switched to desk collection.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_online_checkout_during_desk_collection() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_online_checkout_during_desk_collection BEFORE INSERT ON public.payments
FOR EACH ROW WHEN (NEW.provider IN ('cashfree', 'razorpay') AND NEW.status = 'created' AND NEW.upgrade_for_plan IS NULL)
EXECUTE FUNCTION public.guard_online_checkout_during_desk_collection();
NOTIFY pgrst, 'reload schema';

CREATE FUNCTION public.confirm_prepared_squad_collection(
  p_order_id text, p_actor_id uuid, p_method text, p_reference text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_team public.teams%ROWTYPE;
  v_config public.event_config%ROWTYPE;
  v_result jsonb;
  v_reference text := CASE WHEN p_method = 'upi' THEN upper(nullif(btrim(p_reference), '')) END;
BEGIN
  SELECT * INTO v_payment FROM public.payments WHERE order_id = p_order_id AND provider = 'cash_on_site'
    AND order_id = 'cash_desk_' || team_id::text;
  IF NOT FOUND OR p_actor_id IS NULL OR p_method IS NULL OR p_method NOT IN ('cash','upi')
    OR (p_method = 'upi' AND (v_reference IS NULL OR v_reference !~ '^[A-Z0-9]{6,64}$')) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Check the collection method and UPI UTR.';
  END IF;
  -- Serialize final desk receipts across the edition for the capacity check.
  PERFORM pg_advisory_xact_lock(hashtextextended('desk_collection_capacity/' || v_payment.edition_slug, 0));
  SELECT * INTO v_team FROM public.teams WHERE id = v_payment.team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Squad no longer available.'; END IF;
  SELECT * INTO v_payment FROM public.payments WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Desk collection is no longer available.'; END IF;
  IF v_payment.status = 'success' THEN
    IF v_payment.collection_method IS DISTINCT FROM p_method
      OR v_payment.collection_reference IS DISTINCT FROM v_reference THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'This payment was already recorded. Check payment history.';
    END IF;
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'teamId', v_team.id);
  END IF;
  IF v_team.status IS DISTINCT FROM 'pending_payment' OR v_payment.status IS DISTINCT FROM 'created'
    OR coalesce(v_team.amount_paid,0) <> 0 OR coalesce(v_team.coupon_discount,0) <> 0
    OR v_team.original_price IS DISTINCT FROM v_payment.amount
    OR coalesce(v_team.registration_plan, v_team.registration_plan_id) IS DISTINCT FROM v_payment.registration_plan
    OR EXISTS (SELECT 1 FROM public.payments WHERE team_id = v_team.id AND order_id <> p_order_id
      AND (plan_change_retired_at IS NULL OR status IN ('success','refunded'))) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Squad payment changed. Check payment history before collecting.';
  END IF;
  SELECT * INTO v_config FROM public.event_config WHERE edition_slug = v_team.edition_slug FOR SHARE;
  IF NOT FOUND OR (v_config.registration_close_at IS NOT NULL AND v_config.registration_close_at <= clock_timestamp()) THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Regular registration has closed. Escalate any money already received.';
  END IF;
  IF v_config.squad_registration_limit IS NOT NULL AND (
    SELECT count(*) FROM public.teams WHERE edition_slug = v_team.edition_slug AND status IN ('confirmed','checked_in')
  ) >= v_config.squad_registration_limit THEN
    RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Squad capacity has been reached. Escalate any money already received.';
  END IF;
  IF p_method = 'upi' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('desk_collection_utr/' || v_reference, 0));
    IF EXISTS (SELECT 1 FROM public.payments WHERE collection_method = 'upi'
      AND upper(btrim(collection_reference)) = v_reference AND order_id <> p_order_id
      AND status IN ('success','refunded')) THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'That UPI UTR was already recorded. Check the bank receipt.';
    END IF;
  END IF;
  SELECT public.confirm_on_site_payment(p_order_id, p_actor_id::text, p_method, v_reference) INTO v_result;
  INSERT INTO public.team_change_audit(team_id, actor_id, action, details)
    VALUES (v_team.id, p_actor_id, 'offline_collection_confirmed',
      jsonb_build_object('orderId', p_order_id, 'method', p_method, 'amountSubunits', v_payment.amount_subunits));
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_prepared_squad_collection(text,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_prepared_squad_collection(text,uuid,text,text) TO service_role;
NOTIFY pgrst, 'reload schema';
