-- Restore the registration RPC implementation. The one-squad-per-account
-- migration replaced this function with a wrapper that called itself using
-- the same signature, causing PostgreSQL stack depth errors on Step 3 submit.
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
    p_registration_plan_id TEXT,
    p_original_fee NUMERIC,
    p_discount_amount NUMERIC,
    p_coupon_reservation_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
    v_coupon_redemption public.discount_coupon_redemptions%ROWTYPE;
BEGIN
    -- Serialize registrations for an edition so concurrent requests cannot
    -- both pass the duplicate-account checks below.
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_edition_slug, 0));

    FOR v_participant IN SELECT * FROM pg_catalog.jsonb_array_elements(p_participants) LOOP
      v_clean_email := lower(trim(v_participant->>'email'));
      IF v_clean_email IS NULL OR v_clean_email = '' THEN
        RAISE EXCEPTION 'Participant email cannot be empty.';
      END IF;
      IF EXISTS (
        SELECT 1
        FROM public.participants p
        JOIN public.teams t ON t.id = p.team_id
        WHERE p.edition_slug = p_edition_slug
          AND lower(trim(p.email)) = v_clean_email
          AND t.status <> 'cancelled'
      ) OR EXISTS (
        SELECT 1
        FROM public.teams t
        WHERE t.edition_slug = p_edition_slug
          AND lower(trim(t.captain_email)) = v_clean_email
          AND t.status <> 'cancelled'
      ) THEN
        RAISE EXCEPTION 'Email % already belongs to a squad in this event. Each account can belong to one squad.', v_clean_email;
      END IF;
    END LOOP;

    IF EXISTS (
      SELECT 1 FROM public.teams t
      WHERE t.edition_slug = p_edition_slug
        AND t.status <> 'cancelled'
        AND (lower(trim(t.captain_email)) = lower(trim(p_captain_email))
          OR t.captain_user_id = (
            SELECT id FROM public.profiles
            WHERE lower(email) = lower(trim(p_captain_email))
            LIMIT 1
          ))
    ) THEN
      RAISE EXCEPTION 'This account already has a squad for this event. One account can register one squad.';
    END IF;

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
           LATERAL pg_catalog.jsonb_array_elements(ec.registration_plans) AS plan
      WHERE ec.edition_slug = p_edition_slug
        AND plan->>'id' = p_registration_plan_id
        AND plan->>'active' = 'true';
    IF v_plan_price IS NULL THEN RAISE EXCEPTION 'Registration plan is unavailable.'; END IF;
    IF p_original_fee IS DISTINCT FROM v_plan_price THEN RAISE EXCEPTION 'Original registration fee does not match the selected plan.'; END IF;
    IF p_discount_amount IS NULL OR p_discount_amount < 0 OR p_discount_amount > p_original_fee THEN
      RAISE EXCEPTION 'Invalid registration discount amount.';
    END IF;
    IF p_fee IS DISTINCT FROM (p_original_fee - p_discount_amount) THEN
      RAISE EXCEPTION 'Final registration fee does not match the plan price and discount.';
    END IF;

    IF p_coupon_reservation_id IS NULL THEN
      IF p_discount_amount <> 0 THEN RAISE EXCEPTION 'A discount requires a valid coupon reservation.'; END IF;
    ELSE
      SELECT r.* INTO v_coupon_redemption
        FROM public.discount_coupon_redemptions r
        JOIN public.discount_coupons c ON c.id = r.coupon_id
        WHERE r.payment_order_id = p_coupon_reservation_id
          AND r.status = 'reserved'
          AND r.captain_email = lower(trim(p_captain_email))
          AND r.original_amount = p_original_fee
          AND r.discount_amount = p_discount_amount
          AND r.final_amount = p_fee
          AND c.edition_slug = p_edition_slug
          AND c.is_active = true
          AND (c.starts_at IS NULL OR c.starts_at <= now())
          AND (c.expires_at IS NULL OR c.expires_at > now())
          AND (c.eligibility <> 'email' OR lower(trim(c.eligible_email)) = lower(trim(p_captain_email)))
          AND (c.eligibility <> 'team' OR c.eligible_team_id IS NULL)
          AND r.discount_amount = least(
            greatest(
              CASE WHEN c.discount_type = 'fixed' THEN c.discount_value
                   ELSE round(p_original_fee * c.discount_value / 100, 2)
              END,
              0
            ),
            p_original_fee
          )
        FOR UPDATE OF r;
      IF NOT FOUND THEN RAISE EXCEPTION 'Coupon reservation does not match this squad, plan, or final amount.'; END IF;
    END IF;

    v_initial_status := CASE WHEN p_fee <= 0 THEN 'confirmed' ELSE 'pending_payment' END;
    INSERT INTO public.teams (
      edition_slug, team_name, problem_statement_title, solution_medium,
      captain_name, captain_email, captain_phone, captain_consent, status, registration_plan_id
    ) VALUES (
      p_edition_slug, TRIM(p_team_name), TRIM(p_problem_statement), p_solution_medium,
      TRIM(p_captain_name), LOWER(TRIM(p_captain_email)), TRIM(p_captain_phone),
      p_captain_consent, v_initial_status, p_registration_plan_id
    ) RETURNING id INTO v_team_id;

    FOR v_participant IN SELECT * FROM pg_catalog.jsonb_array_elements(p_participants) LOOP
      v_clean_email := LOWER(TRIM(v_participant->>'email'));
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

    IF p_coupon_reservation_id IS NOT NULL THEN
      UPDATE public.discount_coupon_redemptions SET team_id = v_team_id
        WHERE payment_order_id = p_coupon_reservation_id AND status = 'reserved';
      IF NOT FOUND THEN RAISE EXCEPTION 'Coupon reservation could not be attached to the new squad.'; END IF;
    END IF;

    IF p_order_id IS NOT NULL THEN
      INSERT INTO public.payments (team_id, edition_slug, provider, order_id, amount, amount_subunits, status, receipt)
      VALUES (v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, ROUND(p_fee * 100)::INTEGER,
        CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END,
        'RCPT-' || SUBSTRING(v_team_id::TEXT, 1, 8));
    END IF;
    RETURN jsonb_build_object('team_id', v_team_id, 'status', v_initial_status, 'participant_count', v_participant_count);
END;
$$;

REVOKE ALL ON FUNCTION public.create_team_with_participants(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,JSONB,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,NUMERIC,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_with_participants(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,JSONB,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,NUMERIC,TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
