BEGIN;

ALTER TABLE public.payments ADD COLUMN invoice_number text;

-- Preserve references that may already appear on issued documents.
UPDATE public.payments
SET invoice_number = 'INV-' || order_id
WHERE status IN ('success', 'refunded') AND amount > 0;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_invoice_number_unique UNIQUE (invoice_number);

CREATE TABLE public.payment_invoice_counters (
  edition_slug text PRIMARY KEY,
  last_issued integer NOT NULL CHECK (last_issued BETWEEN 0 AND 99999999)
);

ALTER TABLE public.payment_invoice_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_invoice_counters FROM PUBLIC, anon, authenticated;
INSERT INTO public.payment_invoice_counters (edition_slug, last_issued) VALUES ('2026', 0);

CREATE FUNCTION public.assign_payment_invoice_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invoice_sequence integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.invoice_number IS DISTINCT FROM OLD.invoice_number THEN
      RAISE EXCEPTION 'Payment invoice numbers cannot be changed.';
    END IF;
    IF OLD.invoice_number IS NOT NULL THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.invoice_number IS NOT NULL THEN
    RAISE EXCEPTION 'Payment invoice numbers are assigned automatically.';
  END IF;

  IF NEW.status = 'success' AND NEW.amount > 0 AND NEW.edition_slug = '2026' THEN
    -- The row lock serializes issuance across all plans. A rolled-back
    -- confirmation also rolls back the counter increment.
    UPDATE public.payment_invoice_counters
    SET last_issued = last_issued + 1
    WHERE edition_slug = NEW.edition_slug
    RETURNING last_issued INTO STRICT invoice_sequence;

    NEW.invoice_number := 'GMI-VAYU-26-' || lpad(invoice_sequence::text, 8, '0');
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_payment_invoice_number() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_assign_payment_invoice_number
BEFORE INSERT OR UPDATE OF status, amount, edition_slug, invoice_number ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.assign_payment_invoice_number();

COMMIT;
