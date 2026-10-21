-- Spot registration is restricted to captain accounts provisioned at the desk.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS spot_registration_authorized BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS spot_registration_payment_mode TEXT NOT NULL DEFAULT 'both'
    CHECK (spot_registration_payment_mode IN ('portal', 'cash', 'both'));

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_provider_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_provider_check
  CHECK (provider IN ('razorpay', 'cashfree', 'free_exemption', 'cash_on_site'));

-- A separate, service-role-only function deliberately does not inspect the
-- public registration window. Access to it is enforced by the API after it
-- verifies the captain's desk-issued authorization.
CREATE OR REPLACE FUNCTION public.create_spot_team_with_participants(
  p_edition_slug TEXT,
  p_team_name TEXT,
  p_problem_statement TEXT,
  p_solution_medium TEXT,
  p_captain_name TEXT,
  p_captain_email TEXT,
  p_captain_phone TEXT,
  p_captain_consent BOOLEAN,
  p_participants JSONB,
  p_fee NUMERIC,
  p_order_id TEXT,
  p_provider TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team_id UUID;
  v_participant JSONB;
  v_count INTEGER;
  v_min_size INTEGER;
  v_max_size INTEGER;
  v_spot_enabled BOOLEAN;
  v_has_captain BOOLEAN := false;
  v_status TEXT;
BEGIN
  SELECT min_team_size, max_team_size, spot_registration_enabled
  INTO v_min_size, v_max_size, v_spot_enabled
  FROM public.event_config WHERE edition_slug = p_edition_slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edition % does not exist', p_edition_slug; END IF;
  IF v_spot_enabled IS NOT TRUE THEN RAISE EXCEPTION 'Spot registration is not enabled for this edition'; END IF;
  IF p_captain_consent IS NOT TRUE THEN RAISE EXCEPTION 'Captain must provide explicit consent for all squad members'; END IF;
  v_count := jsonb_array_length(p_participants);
  IF v_count < v_min_size OR v_count > v_max_size THEN
    RAISE EXCEPTION 'Squad must have between % and % members. Received: %', v_min_size, v_max_size, v_count;
  END IF;
  v_status := CASE WHEN p_fee <= 0 THEN 'confirmed' ELSE 'pending_payment' END;

  INSERT INTO public.teams (edition_slug, team_name, problem_statement_title, solution_medium, captain_name, captain_email, captain_phone, captain_consent, captain_user_id, status)
  VALUES (p_edition_slug, trim(p_team_name), trim(p_problem_statement), p_solution_medium, trim(p_captain_name), lower(trim(p_captain_email)), trim(p_captain_phone), p_captain_consent,
    (SELECT id FROM public.profiles WHERE email = lower(trim(p_captain_email))), v_status)
  RETURNING id INTO v_team_id;

  FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants) LOOP
    IF COALESCE((v_participant->>'is_captain')::BOOLEAN, false) THEN v_has_captain := true; END IF;
    INSERT INTO public.participants (team_id, edition_slug, name, email, phone, college, degree, graduation_year, is_captain, user_id)
    VALUES (v_team_id, p_edition_slug, trim(v_participant->>'name'), lower(trim(v_participant->>'email')), trim(v_participant->>'phone'), trim(v_participant->>'college'), trim(v_participant->>'degree'), (v_participant->>'graduation_year')::INTEGER, COALESCE((v_participant->>'is_captain')::BOOLEAN, false),
      (SELECT id FROM public.profiles WHERE email = lower(trim(v_participant->>'email'))));
  END LOOP;
  IF NOT v_has_captain THEN RAISE EXCEPTION 'At least one participant must be designated as team captain'; END IF;

  IF p_order_id IS NOT NULL THEN
    INSERT INTO public.payments (team_id, edition_slug, provider, order_id, amount, amount_subunits, status, receipt)
    VALUES (v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, round(p_fee * 100)::INTEGER, CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END, 'RCPT-' || substring(v_team_id::text, 1, 8));
  END IF;
  RETURN jsonb_build_object('team_id', v_team_id, 'status', v_status, 'participant_count', v_count);
END;
$$;

REVOKE ALL ON FUNCTION public.create_spot_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_spot_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT) TO service_role;
