ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS registration_plans jsonb NOT NULL DEFAULT
    '[{"id":"standard","name":"Without food","price":499,"description":"24-hour hackathon entry; certificates for all","includes_food":false,"active":true,"sort_order":1},{"id":"food","name":"With food","price":1199,"description":"24-hour hackathon entry; food included; certificates for all","includes_food":true,"active":true,"sort_order":2}]'::jsonb;
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS registration_plan_id text NOT NULL DEFAULT 'standard';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'teams_registration_plan_id_format'
      AND conrelid = 'public.teams'::regclass
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_registration_plan_id_format
      CHECK (registration_plan_id ~ '^[a-z0-9][a-z0-9_-]{0,39}$');
  END IF;
END;
$$;
CREATE OR REPLACE FUNCTION public.create_team_with_participants(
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
    p_provider TEXT,
    p_registration_plan_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_team_id UUID;
    v_participant JSONB;
    v_participant_count INTEGER;
    v_min_size INTEGER;
    v_max_size INTEGER;
    v_status TEXT;
    v_reg_open TIMESTAMPTZ;
    v_reg_close TIMESTAMPTZ;
    v_initial_status TEXT;
    v_has_captain BOOLEAN := false;
    v_clean_email TEXT;
    v_plan_price NUMERIC;
BEGIN
    SELECT min_team_size, max_team_size, status, registration_open_at, registration_close_at
      INTO v_min_size, v_max_size, v_status, v_reg_open, v_reg_close
      FROM public.event_config WHERE edition_slug = p_edition_slug;
    IF NOT FOUND THEN RAISE EXCEPTION 'Edition % does not exist', p_edition_slug; END IF;
    IF v_status != 'REGISTRATION_OPEN' THEN RAISE EXCEPTION 'Registration is currently closed for edition % (status: %)', p_edition_slug, v_status; END IF;
    IF v_reg_open IS NOT NULL AND NOW() < v_reg_open THEN RAISE EXCEPTION 'Registration has not yet opened for edition %', p_edition_slug; END IF;
    IF v_reg_close IS NOT NULL AND NOW() > v_reg_close THEN RAISE EXCEPTION 'Registration deadline has passed for edition %', p_edition_slug; END IF;
    IF p_captain_consent IS NOT TRUE THEN RAISE EXCEPTION 'Captain must provide explicit consent for all squad members.'; END IF;

    v_participant_count := jsonb_array_length(p_participants);
    IF v_participant_count < v_min_size OR v_participant_count > v_max_size THEN
      RAISE EXCEPTION 'Squad must have between % and % members. Received: %', v_min_size, v_max_size, v_participant_count;
    END IF;
    IF p_registration_plan_id IS NULL OR p_registration_plan_id !~ '^[a-z0-9][a-z0-9_-]{0,39}$' THEN
      RAISE EXCEPTION 'Invalid registration plan.';
    END IF;
    SELECT (plan->>'price')::NUMERIC INTO v_plan_price
      FROM public.event_config ec,
           LATERAL jsonb_array_elements(ec.registration_plans) AS plan
      WHERE ec.edition_slug = p_edition_slug
        AND plan->>'id' = p_registration_plan_id
        AND plan->>'active' = 'true';
    IF v_plan_price IS NULL THEN RAISE EXCEPTION 'Registration plan is unavailable.'; END IF;
    IF p_fee <> v_plan_price THEN RAISE EXCEPTION 'Registration fee does not match the selected plan.'; END IF;

    v_initial_status := CASE WHEN p_fee <= 0 THEN 'confirmed' ELSE 'pending_payment' END;
    INSERT INTO public.teams (
      edition_slug, team_name, problem_statement_title, solution_medium,
      captain_name, captain_email, captain_phone, captain_consent, status, registration_plan_id
    ) VALUES (
      p_edition_slug, TRIM(p_team_name), TRIM(p_problem_statement), p_solution_medium,
      TRIM(p_captain_name), LOWER(TRIM(p_captain_email)), TRIM(p_captain_phone),
      p_captain_consent, v_initial_status, p_registration_plan_id
    ) RETURNING id INTO v_team_id;

    FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants) LOOP
      v_clean_email := LOWER(TRIM(v_participant->>'email'));
      IF v_clean_email IS NULL OR v_clean_email = '' THEN RAISE EXCEPTION 'Participant email cannot be empty.'; END IF;
      IF (v_participant->>'is_captain')::BOOLEAN IS TRUE THEN v_has_captain := true; END IF;
      INSERT INTO public.participants (
        team_id, edition_slug, name, email, phone, college, degree, graduation_year,
        is_captain, college_id, participant_status, organization, job_role
      ) VALUES (
        v_team_id, p_edition_slug, TRIM(v_participant->>'name'), v_clean_email,
        TRIM(v_participant->>'phone'), TRIM(v_participant->>'college'), TRIM(v_participant->>'degree'),
        (v_participant->>'graduation_year')::INTEGER,
        COALESCE((v_participant->>'is_captain')::BOOLEAN, false),
        NULLIF(v_participant->>'college_id','')::UUID,
        COALESCE(v_participant->>'participant_status','student'),
        COALESCE(v_participant->>'organization',''), COALESCE(v_participant->>'job_role','')
      );
    END LOOP;
    IF NOT v_has_captain THEN RAISE EXCEPTION 'At least one participant must be designated as team captain.'; END IF;

    IF p_order_id IS NOT NULL THEN
      INSERT INTO public.payments (team_id, edition_slug, provider, order_id, amount, amount_subunits, status, receipt)
      VALUES (v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, ROUND(p_fee * 100)::INTEGER,
        CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END,
        'RCPT-' || SUBSTRING(v_team_id::TEXT, 1, 8));
    END IF;
    RETURN jsonb_build_object('team_id', v_team_id, 'status', v_initial_status, 'participant_count', v_participant_count);
END;
$$;
REVOKE ALL ON FUNCTION public.create_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT, TEXT) TO service_role;
CREATE OR REPLACE FUNCTION public.create_team_with_participants(
    p_edition_slug TEXT, p_team_name TEXT, p_problem_statement TEXT, p_solution_medium TEXT,
    p_captain_name TEXT, p_captain_email TEXT, p_captain_phone TEXT, p_captain_consent BOOLEAN,
    p_participants JSONB, p_fee NUMERIC, p_order_id TEXT, p_provider TEXT
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.create_team_with_participants(
    p_edition_slug, p_team_name, p_problem_statement, p_solution_medium,
    p_captain_name, p_captain_email, p_captain_phone, p_captain_consent,
    p_participants, p_fee, p_order_id, p_provider, 'standard'
  );
$$;
REVOKE ALL ON FUNCTION public.create_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_with_participants(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, JSONB, NUMERIC, TEXT, TEXT) TO service_role;
