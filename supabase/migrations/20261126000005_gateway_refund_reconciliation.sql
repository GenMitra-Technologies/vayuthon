ALTER TABLE public.payments
  ADD COLUMN refunded_subunits bigint NOT NULL DEFAULT 0
  CHECK (refunded_subunits BETWEEN 0 AND amount_subunits);

UPDATE public.payments
SET refunded_subunits = amount_subunits
WHERE status = 'refunded';

CREATE TABLE public.gateway_refunds (
  provider text NOT NULL CHECK (provider IN ('cashfree', 'razorpay')),
  refund_id text NOT NULL CHECK (length(refund_id) BETWEEN 1 AND 128),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  amount_subunits bigint NOT NULL CHECK (amount_subunits > 0),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, refund_id)
);

ALTER TABLE public.gateway_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gateway_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.gateway_refunds TO service_role;

-- Existing capture and upgrade functions write amount_paid after updating payments.
-- Once a refund exists, derive the balance from the payment records on each such write.
CREATE FUNCTION public.reconcile_refunded_squad_balance()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.payments WHERE team_id = NEW.id AND refunded_subunits > 0) THEN
    SELECT COALESCE(sum(amount_subunits - refunded_subunits), 0) / 100.0
    INTO NEW.amount_paid
    FROM public.payments WHERE team_id = NEW.id AND status = 'success';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_refunded_squad_balance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_refunded_squad_balance() TO service_role;

CREATE TRIGGER reconcile_refunded_squad_balance
  BEFORE UPDATE OF amount_paid ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.reconcile_refunded_squad_balance();

UPDATE public.teams AS team SET amount_paid = team.amount_paid
WHERE EXISTS (SELECT 1 FROM public.payments WHERE team_id = team.id AND refunded_subunits > 0);

CREATE FUNCTION public.record_gateway_refund(
  p_provider text, p_order_id text, p_refund_id text,
  p_amount_subunits bigint, p_currency text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  payment public.payments%ROWTYPE;
  squad_id uuid;
  refund_total bigint;
BEGIN
  SELECT team_id INTO squad_id FROM public.payments
  WHERE order_id = p_order_id AND provider = p_provider;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Capture, cash confirmation and upgrades take the squad lock first.
  PERFORM id FROM public.teams WHERE id = squad_id FOR UPDATE;
  SELECT * INTO payment FROM public.payments
  WHERE order_id = p_order_id AND team_id = squad_id AND provider = p_provider FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF p_amount_subunits IS NOT NULL AND (
    p_amount_subunits <= 0 OR p_amount_subunits > payment.amount_subunits
    OR p_refund_id IS NULL OR upper(p_currency) IS DISTINCT FROM upper(payment.currency)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P2201', MESSAGE = 'Invalid refund amount, currency or reference.';
  END IF;
  IF payment.status = 'refunded' THEN
    RETURN jsonb_build_object('duplicate', true, 'paymentStatus', payment.status);
  END IF;

  IF p_amount_subunits IS NULL THEN
    -- Compatibility for the gateway's legacy full-refund notification.
    refund_total := payment.amount_subunits;
  ELSE
    INSERT INTO public.gateway_refunds(provider, refund_id, payment_id, amount_subunits)
    VALUES(p_provider, p_refund_id, payment.id, p_amount_subunits)
    ON CONFLICT (provider, refund_id) DO NOTHING;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('duplicate', true, 'paymentStatus', payment.status);
    END IF;
    refund_total := payment.refunded_subunits + p_amount_subunits;
    IF refund_total > payment.amount_subunits THEN
      RAISE EXCEPTION USING ERRCODE = 'P2201', MESSAGE = 'Refund total exceeds the payment amount.';
    END IF;
  END IF;

  UPDATE public.payments
  SET refunded_subunits = refund_total,
      status = CASE WHEN refund_total = amount_subunits THEN 'refunded' ELSE status END,
      updated_at = now()
  WHERE id = payment.id
  RETURNING status INTO payment.status;

  UPDATE public.teams SET amount_paid = amount_paid, updated_at = now() WHERE id = squad_id;
  RETURN jsonb_build_object('duplicate', false, 'paymentStatus', payment.status);
END;
$$;

REVOKE ALL ON FUNCTION public.record_gateway_refund(text, text, text, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_gateway_refund(text, text, text, bigint, text) TO service_role;
