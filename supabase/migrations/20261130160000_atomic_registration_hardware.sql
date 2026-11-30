-- Persist registration hardware notes in the same transaction as the squad,
-- participants, payment row, and coupon redemption.
CREATE OR REPLACE FUNCTION public.create_team_with_hardware(
  p_edition_slug text,
  p_team_name text,
  p_problem_statement text,
  p_solution_medium text,
  p_captain_name text,
  p_captain_email text,
  p_captain_phone text,
  p_captain_consent boolean,
  p_participants jsonb,
  p_fee numeric,
  p_order_id text,
  p_provider text,
  p_registration_plan_id text,
  p_original_fee numeric,
  p_discount_amount numeric,
  p_coupon_reservation_id text,
  p_hardware_details text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
  new_team_id uuid;
BEGIN
  result := public.create_team_with_participants(
    p_edition_slug,
    p_team_name,
    p_problem_statement,
    p_solution_medium,
    p_captain_name,
    p_captain_email,
    p_captain_phone,
    p_captain_consent,
    p_participants,
    p_fee,
    p_order_id,
    p_provider,
    p_registration_plan_id,
    p_original_fee,
    p_discount_amount,
    p_coupon_reservation_id
  );

  new_team_id := (result->>'team_id')::uuid;
  UPDATE public.teams
  SET hardware_details = nullif(trim(p_hardware_details), '')
  WHERE id = new_team_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hardware details could not be attached to the new squad.';
  END IF;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_team_with_hardware(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_with_hardware(
  text,text,text,text,text,text,text,boolean,jsonb,numeric,text,text,text,numeric,numeric,text,text
) TO service_role;
