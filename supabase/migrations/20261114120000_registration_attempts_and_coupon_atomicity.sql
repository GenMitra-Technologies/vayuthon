CREATE TABLE public.registration_attempts (
  idempotency_key uuid PRIMARY KEY,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('razorpay','cashfree','free_exemption')),
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started','gateway_order_unknown','gateway_order_created','completed','failed')),
  provider_order_id text UNIQUE,
  response jsonb,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  coupon_reservation_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.registration_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registration_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.registration_attempts TO service_role;
CREATE OR REPLACE FUNCTION public.claim_registration_attempt(
  p_idempotency_key uuid, p_request_hash text, p_edition_slug text, p_provider text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v public.registration_attempts%ROWTYPE; v_created boolean := false;
BEGIN
  INSERT INTO public.registration_attempts(idempotency_key,request_hash,edition_slug,provider)
  VALUES(p_idempotency_key,p_request_hash,p_edition_slug,p_provider)
  ON CONFLICT (idempotency_key) DO NOTHING RETURNING true INTO v_created;
  SELECT * INTO v FROM public.registration_attempts WHERE idempotency_key=p_idempotency_key FOR UPDATE;
  IF v.request_hash <> p_request_hash OR v.edition_slug <> p_edition_slug OR v.provider <> p_provider THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT';
  END IF;
  -- Validation/provider failures before an order exists can be retried with
  -- the same key. Attempts that reached a gateway are never reset here.
  IF v.status='failed' AND v.provider_order_id IS NULL THEN
    UPDATE public.registration_attempts SET status='started',response=NULL,coupon_reservation_id=NULL,updated_at=now()
      WHERE idempotency_key=p_idempotency_key;
    v.status:='started'; v.response:=NULL; v.coupon_reservation_id:=NULL; v_created:=true;
  END IF;
  RETURN jsonb_build_object('created', COALESCE(v_created,false), 'status',v.status,
    'response',v.response,'provider_order_id',v.provider_order_id,'coupon_reservation_id',v.coupon_reservation_id);
END $$;
REVOKE ALL ON FUNCTION public.claim_registration_attempt(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_registration_attempt(uuid,text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.register_team_attempt_atomic(
    p_edition_slug TEXT, p_team_name TEXT, p_problem_statement TEXT, p_solution_medium TEXT,
    p_captain_name TEXT, p_captain_email TEXT, p_captain_phone TEXT, p_captain_consent BOOLEAN,
    p_participants JSONB, p_fee NUMERIC, p_order_id TEXT, p_provider TEXT, p_registration_plan_id TEXT,
    p_original_fee NUMERIC, p_discount_amount NUMERIC, p_coupon_reservation_id TEXT,
    p_idempotency_key UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_attempt public.registration_attempts%ROWTYPE; v_team_id uuid; v_status text; v_plan_price numeric;
  v_participant jsonb; v_clean_email text; v_count integer; v_min integer; v_max integer; v_event_status text;
  v_open timestamptz; v_close timestamptz; v_has_captain boolean := false; v_coupon public.discount_coupon_redemptions%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM public.registration_attempts WHERE idempotency_key=p_idempotency_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registration attempt is missing.'; END IF;
  IF v_attempt.status='completed' THEN RETURN v_attempt.response; END IF;
  IF v_attempt.status NOT IN ('started','gateway_order_created','gateway_order_unknown') THEN RAISE EXCEPTION 'Registration attempt cannot be completed in state %.',v_attempt.status; END IF;

  SELECT min_team_size,max_team_size,status,registration_open_at,registration_close_at
    INTO v_min,v_max,v_event_status,v_open,v_close FROM public.event_config WHERE edition_slug=p_edition_slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'Edition % does not exist',p_edition_slug; END IF;
  IF v_event_status<>'REGISTRATION_OPEN' THEN RAISE EXCEPTION 'Registration is currently closed for edition % (status: %)',p_edition_slug,v_event_status; END IF;
  IF v_open IS NOT NULL AND now()<v_open THEN RAISE EXCEPTION 'Registration has not yet opened for edition %',p_edition_slug; END IF;
  IF v_close IS NOT NULL AND now()>v_close THEN RAISE EXCEPTION 'Registration deadline has passed for edition %',p_edition_slug; END IF;
  IF p_captain_consent IS NOT TRUE THEN RAISE EXCEPTION 'Captain must provide explicit consent for all squad members.'; END IF;
  v_count:=jsonb_array_length(p_participants);
  IF v_count<v_min OR v_count>v_max THEN RAISE EXCEPTION 'Squad must have between % and % members. Received: %',v_min,v_max,v_count; END IF;
  SELECT (plan->>'price')::numeric INTO v_plan_price FROM public.event_config ec,
    LATERAL pg_catalog.jsonb_array_elements(ec.registration_plans) plan
    WHERE ec.edition_slug=p_edition_slug AND plan->>'id'=p_registration_plan_id AND plan->>'active'='true';
  IF v_plan_price IS NULL OR p_original_fee IS DISTINCT FROM v_plan_price THEN RAISE EXCEPTION 'Original registration fee does not match the selected plan.'; END IF;
  IF p_discount_amount IS NULL OR p_discount_amount<0 OR p_discount_amount>p_original_fee OR p_fee IS DISTINCT FROM p_original_fee-p_discount_amount THEN
    RAISE EXCEPTION 'Final registration fee does not match the plan price and discount.';
  END IF;
  IF p_coupon_reservation_id IS NULL AND p_discount_amount<>0 THEN RAISE EXCEPTION 'A discount requires a coupon reservation.'; END IF;
  IF p_coupon_reservation_id IS NOT NULL THEN
    SELECT r.* INTO v_coupon FROM public.discount_coupon_redemptions r JOIN public.discount_coupons c ON c.id=r.coupon_id
      WHERE r.payment_order_id=p_coupon_reservation_id AND r.status='reserved' AND r.captain_email=lower(trim(p_captain_email))
        AND r.original_amount=p_original_fee AND r.discount_amount=p_discount_amount AND r.final_amount=p_fee
        AND c.edition_slug=p_edition_slug AND c.is_active AND (c.starts_at IS NULL OR c.starts_at<=now())
        AND (c.expires_at IS NULL OR c.expires_at>now())
        AND (c.eligibility<>'email' OR lower(trim(c.eligible_email))=lower(trim(p_captain_email)))
        AND (c.eligibility<>'team' OR c.eligible_team_id IS NULL)
        AND r.discount_amount=least(greatest(CASE WHEN c.discount_type='fixed' THEN c.discount_value ELSE round(p_original_fee*c.discount_value/100,2) END,0),p_original_fee)
      FOR UPDATE OF r;
    IF NOT FOUND THEN RAISE EXCEPTION 'Coupon reservation does not match this squad, plan, or final amount.'; END IF;
  END IF;
  v_team_id:=gen_random_uuid();
  v_status := CASE WHEN p_fee<=0 THEN 'confirmed' ELSE 'pending_payment' END;
  INSERT INTO public.teams(id,edition_slug,team_name,problem_statement_title,solution_medium,captain_name,captain_email,captain_phone,captain_consent,status,registration_plan_id)
    VALUES(v_team_id,p_edition_slug,trim(p_team_name),trim(p_problem_statement),p_solution_medium,trim(p_captain_name),lower(trim(p_captain_email)),trim(p_captain_phone),p_captain_consent,v_status,p_registration_plan_id);
  FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants) LOOP
    v_clean_email:=lower(trim(v_participant->>'email'));
    IF v_clean_email IS NULL OR v_clean_email='' THEN RAISE EXCEPTION 'Participant email cannot be empty.'; END IF;
    IF coalesce((v_participant->>'is_captain')::boolean,false) THEN v_has_captain:=true; END IF;
    INSERT INTO public.participants(team_id,edition_slug,name,email,phone,college,degree,graduation_year,is_captain,college_id,participant_status,organization,job_role)
      VALUES(v_team_id,p_edition_slug,trim(v_participant->>'name'),v_clean_email,trim(v_participant->>'phone'),trim(v_participant->>'college'),trim(v_participant->>'degree'),
        (v_participant->>'graduation_year')::integer,coalesce((v_participant->>'is_captain')::boolean,false),nullif(v_participant->>'college_id','')::uuid,
        coalesce(v_participant->>'participant_status','student'),coalesce(v_participant->>'organization',''),coalesce(v_participant->>'job_role',''));
  END LOOP;
  IF NOT v_has_captain THEN RAISE EXCEPTION 'At least one participant must be designated as team captain.'; END IF;
  IF p_coupon_reservation_id IS NOT NULL THEN
    UPDATE public.discount_coupon_redemptions SET payment_order_id=COALESCE(p_order_id,p_coupon_reservation_id),team_id=v_team_id,
      captain_email=lower(trim(p_captain_email)),status=CASE WHEN p_fee=0 THEN 'redeemed' ELSE 'reserved' END,
      redeemed_at=CASE WHEN p_fee=0 THEN now() ELSE NULL END
      WHERE payment_order_id=p_coupon_reservation_id AND status='reserved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Coupon reservation does not match this registration.'; END IF;
  END IF;
  IF p_order_id IS NOT NULL THEN
    INSERT INTO public.payments(team_id,edition_slug,provider,order_id,amount,amount_subunits,status,receipt,idempotency_key)
      VALUES(v_team_id,p_edition_slug,p_provider,p_order_id,p_fee,round(p_fee*100)::integer,CASE WHEN p_fee<=0 THEN 'success' ELSE 'created' END,
        'RCPT-'||substring(v_team_id::text,1,8),p_idempotency_key::text);
  END IF;
  UPDATE public.registration_attempts SET status='completed',provider_order_id=p_order_id,team_id=v_team_id,
    coupon_reservation_id=p_coupon_reservation_id,updated_at=now(),
    response=jsonb_build_object('team_id',v_team_id,'status',v_status,'participant_count',jsonb_array_length(p_participants))
    WHERE idempotency_key=p_idempotency_key;
  RETURN (SELECT response FROM public.registration_attempts WHERE idempotency_key=p_idempotency_key);
END $$;
REVOKE ALL ON FUNCTION public.register_team_attempt_atomic(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,JSONB,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,NUMERIC,TEXT,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.register_team_attempt_atomic(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,BOOLEAN,JSONB,NUMERIC,TEXT,TEXT,TEXT,NUMERIC,NUMERIC,TEXT,UUID) TO service_role;
