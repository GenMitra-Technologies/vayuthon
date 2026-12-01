-- Older public registration RPCs may omit the newer registration_plan and
-- price columns. Keep both representations in sync at the database boundary
-- and give legacy callers the edition's active default plan.
CREATE OR REPLACE FUNCTION public.sync_team_registration_plan_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan_id text;
  v_plan_price numeric;
BEGIN
  v_plan_id := CASE
    WHEN NEW.registration_plan IN ('team_pass', 'team_pass_meals') THEN NEW.registration_plan
    WHEN NEW.registration_plan_id IN ('team_pass', 'team_pass_meals') THEN NEW.registration_plan_id
    WHEN NEW.registration_plan IS NULL AND NEW.registration_plan_id = 'standard' THEN 'team_pass'
    WHEN NEW.registration_plan IS NULL AND NEW.registration_plan_id = 'food' THEN 'team_pass_meals'
    WHEN NEW.registration_plan IS NULL AND NEW.registration_plan_id IS NULL THEN (
      SELECT plan->>'id'
      FROM public.event_config AS ec,
           LATERAL pg_catalog.jsonb_array_elements(ec.registration_plans) AS plan
      WHERE ec.edition_slug = NEW.edition_slug
        AND plan->>'id' IN ('team_pass', 'team_pass_meals')
        AND coalesce(plan->>'active', 'true') = 'true'
      ORDER BY CASE plan->>'id' WHEN 'team_pass' THEN 0 ELSE 1 END
      LIMIT 1
    )
    ELSE NULL
  END;

  IF v_plan_id IS NULL THEN
    RAISE EXCEPTION 'A valid registration plan is required to create a squad.';
  END IF;

  SELECT (plan->>'price')::numeric INTO v_plan_price
  FROM public.event_config AS ec,
       LATERAL pg_catalog.jsonb_array_elements(ec.registration_plans) AS plan
  WHERE ec.edition_slug = NEW.edition_slug
    AND plan->>'id' = v_plan_id
    AND coalesce(plan->>'active', 'true') = 'true';

  IF v_plan_price IS NULL THEN
    RAISE EXCEPTION 'Registration plan % is unavailable for edition %.', v_plan_id, NEW.edition_slug;
  END IF;

  NEW.registration_plan := v_plan_id;
  NEW.registration_plan_id := v_plan_id;
  NEW.original_price := coalesce(NEW.original_price, v_plan_price);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_team_registration_plan_metadata ON public.teams;
CREATE TRIGGER sync_team_registration_plan_metadata
BEFORE INSERT ON public.teams
FOR EACH ROW EXECUTE FUNCTION public.sync_team_registration_plan_metadata();

CREATE OR REPLACE FUNCTION public.sync_payment_registration_plan_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
BEGIN
  SELECT * INTO v_team FROM public.teams WHERE id = NEW.team_id;
  IF FOUND THEN
    NEW.registration_plan := coalesce(NEW.registration_plan, v_team.registration_plan);
    IF coalesce(NEW.original_amount, 0) = 0 THEN
      NEW.original_amount := coalesce(v_team.original_price, NEW.amount);
    END IF;
    IF coalesce(NEW.discount_amount, 0) = 0 THEN
      NEW.discount_amount := coalesce(v_team.coupon_discount, 0);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_payment_registration_plan_metadata ON public.payments;
CREATE TRIGGER sync_payment_registration_plan_metadata
BEFORE INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.sync_payment_registration_plan_metadata();

NOTIFY pgrst, 'reload schema';
