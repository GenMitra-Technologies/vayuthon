ALTER TABLE public.payments DROP CONSTRAINT payments_status_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('created', 'processing', 'success', 'failed', 'refunded', 'cancelled'));

CREATE FUNCTION public.cancel_registration_plan_upgrade(p_team_id uuid, p_order_id text, p_actor_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  payment public.payments%ROWTYPE;
BEGIN
  -- Use the same lock order as on-site payment confirmation.
  PERFORM id FROM public.teams WHERE id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Squad not found.';
  END IF;

  SELECT * INTO payment FROM public.payments
  WHERE team_id = p_team_id AND order_id = p_order_id
    AND provider = 'cash_on_site' AND upgrade_for_plan = 'team_pass_meals'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Upgrade request not found.';
  END IF;
  IF payment.status = 'cancelled' THEN
    RETURN;
  END IF;
  IF payment.status NOT IN ('created', 'processing') THEN
    RAISE EXCEPTION 'Only a pending upgrade request can be cancelled.';
  END IF;

  UPDATE public.payments SET status = 'cancelled', updated_at = now() WHERE id = payment.id;
  INSERT INTO public.team_change_audit(team_id, actor_id, action, details)
  VALUES (p_team_id, p_actor_id, 'registration_plan_upgrade_cancelled',
    jsonb_build_object('paymentOrderId', p_order_id, 'balanceDue', payment.amount));
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_registration_plan_upgrade(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_registration_plan_upgrade(uuid, text, uuid) TO service_role;
