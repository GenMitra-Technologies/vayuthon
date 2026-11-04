-- Legacy participants remain students; account roles are unchanged.
ALTER TABLE public.participants
 ADD COLUMN participant_status text NOT NULL DEFAULT 'student' CHECK (participant_status IN ('student','alumni','professional','independent')),
 ADD COLUMN organization text NOT NULL DEFAULT '',
 ADD COLUMN job_role text NOT NULL DEFAULT '';
ALTER TABLE public.participants ALTER COLUMN graduation_year DROP NOT NULL;
CREATE OR REPLACE FUNCTION public.normalize_participant_affiliation()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.participant_status IN ('professional','independent') THEN
  NEW.college := ''; NEW.college_id := NULL; NEW.degree := ''; NEW.graduation_year := NULL;
 ELSE NEW.organization := ''; NEW.job_role := ''; END IF;
 IF length(NEW.organization)>200 OR length(NEW.job_role)>100 THEN RAISE EXCEPTION 'Affiliation fields are too long'; END IF;
 IF NEW.participant_status='professional' AND (length(trim(NEW.organization))<2 OR length(trim(NEW.job_role))<2) THEN RAISE EXCEPTION 'Professionals require a company and job role'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.normalize_participant_affiliation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER normalize_participant_affiliation BEFORE INSERT OR UPDATE ON public.participants FOR EACH ROW EXECUTE FUNCTION public.normalize_participant_affiliation();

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
    v_participant_count INTEGER;
    v_min_size INTEGER;
    v_max_size INTEGER;
    v_status TEXT;
    v_reg_open TIMESTAMPTZ;
    v_reg_close TIMESTAMPTZ;
    v_initial_status TEXT;
    v_has_captain BOOLEAN := false;
    v_clean_email TEXT;
BEGIN
    -- 1. Validate edition exists and registration is open and within deadline
    SELECT min_team_size, max_team_size, status, registration_open_at, registration_close_at 
    INTO v_min_size, v_max_size, v_status, v_reg_open, v_reg_close
    FROM public.event_config
    WHERE edition_slug = p_edition_slug;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Edition % does not exist', p_edition_slug;
    END IF;

    IF v_status != 'REGISTRATION_OPEN' THEN
        RAISE EXCEPTION 'Registration is currently closed for edition % (status: %)', p_edition_slug, v_status;
    END IF;

    IF v_reg_open IS NOT NULL AND NOW() < v_reg_open THEN
        RAISE EXCEPTION 'Registration has not yet opened for edition %', p_edition_slug;
    END IF;

    IF v_reg_close IS NOT NULL AND NOW() > v_reg_close THEN
        RAISE EXCEPTION 'Registration deadline has passed for edition %', p_edition_slug;
    END IF;

    IF p_captain_consent IS NOT TRUE THEN
        RAISE EXCEPTION 'Captain must provide explicit consent for all squad members.';
    END IF;
    
    -- 2. Validate squad size
    v_participant_count := jsonb_array_length(p_participants);
    IF v_participant_count < v_min_size OR v_participant_count > v_max_size THEN
        RAISE EXCEPTION 'Squad must have between % and % members. Received: %', v_min_size, v_max_size, v_participant_count;
    END IF;
    
    -- 3. Determine initial status based on fee
    IF p_fee <= 0 THEN
        v_initial_status := 'confirmed';
    ELSE
        v_initial_status := 'pending_payment';
    END IF;
    
    -- 4. Insert Team Record
    INSERT INTO public.teams (
        edition_slug,
        team_name,
        problem_statement_title,
        solution_medium,
        captain_name,
        captain_email,
        captain_phone,
        captain_consent,
        status
    ) VALUES (
        p_edition_slug,
        TRIM(p_team_name),
        TRIM(p_problem_statement),
        p_solution_medium,
        TRIM(p_captain_name),
        LOWER(TRIM(p_captain_email)),
        TRIM(p_captain_phone),
        p_captain_consent,
        v_initial_status
    ) RETURNING id INTO v_team_id;
    
    -- 5. Insert all Participants atomically with field validation
    FOR v_participant IN SELECT * FROM jsonb_array_elements(p_participants)
    LOOP
        v_clean_email := LOWER(TRIM(v_participant->>'email'));
        IF v_clean_email IS NULL OR v_clean_email = '' THEN
            RAISE EXCEPTION 'Participant email cannot be empty.';
        END IF;

        IF (v_participant->>'is_captain')::BOOLEAN IS TRUE THEN
            v_has_captain := true;
        END IF;

        INSERT INTO public.participants (
            team_id,
            edition_slug,
            name,
            email,
            phone,
            college,
            degree,
            graduation_year,
            is_captain, college_id, participant_status, organization, job_role
        ) VALUES (
            v_team_id,
            p_edition_slug,
            TRIM(v_participant->>'name'),
            v_clean_email,
            TRIM(v_participant->>'phone'),
            TRIM(v_participant->>'college'),
            TRIM(v_participant->>'degree'),
            (v_participant->>'graduation_year')::INTEGER,
            COALESCE((v_participant->>'is_captain')::BOOLEAN, false), nullif(v_participant->>'college_id','')::uuid, coalesce(v_participant->>'participant_status','student'), coalesce(v_participant->>'organization',''), coalesce(v_participant->>'job_role','')
        );
    END LOOP;

    IF NOT v_has_captain THEN
        RAISE EXCEPTION 'At least one participant must be designated as team captain.';
    END IF;
    
    -- 6. Insert Initial Payment Record if order provided
    IF p_order_id IS NOT NULL THEN
        INSERT INTO public.payments (
            team_id,
            edition_slug,
            provider,
            order_id,
            amount,
            amount_subunits,
            status,
            receipt
        ) VALUES (
            v_team_id,
            p_edition_slug,
            p_provider,
            p_order_id,
            p_fee,
            ROUND(p_fee * 100)::INTEGER,
            CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END,
            'RCPT-' || SUBSTRING(v_team_id::text, 1, 8)
        );
    END IF;
    
    RETURN jsonb_build_object(
        'team_id', v_team_id,
        'status', v_initial_status,
        'participant_count', v_participant_count
    );
END;
$$;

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
    INSERT INTO public.participants (team_id, edition_slug, name, email, phone, college, degree, graduation_year, is_captain, user_id, college_id, participant_status, organization, job_role)
    VALUES (v_team_id, p_edition_slug, trim(v_participant->>'name'), lower(trim(v_participant->>'email')), trim(v_participant->>'phone'), trim(v_participant->>'college'), trim(v_participant->>'degree'), (v_participant->>'graduation_year')::INTEGER, COALESCE((v_participant->>'is_captain')::BOOLEAN, false),
      (SELECT id FROM public.profiles WHERE email = lower(trim(v_participant->>'email'))), nullif(v_participant->>'college_id','')::uuid, coalesce(v_participant->>'participant_status','student'), coalesce(v_participant->>'organization',''), coalesce(v_participant->>'job_role',''));
  END LOOP;
  IF NOT v_has_captain THEN RAISE EXCEPTION 'At least one participant must be designated as team captain'; END IF;

  IF p_order_id IS NOT NULL THEN
    INSERT INTO public.payments (team_id, edition_slug, provider, order_id, amount, amount_subunits, status, receipt)
    VALUES (v_team_id, p_edition_slug, p_provider, p_order_id, p_fee, round(p_fee * 100)::INTEGER, CASE WHEN p_fee <= 0 THEN 'success' ELSE 'created' END, 'RCPT-' || substring(v_team_id::text, 1, 8));
  END IF;
  RETURN jsonb_build_object('team_id', v_team_id, 'status', v_status, 'participant_count', v_count);
END;
$$;

CREATE OR REPLACE FUNCTION public.team_join_command(p_actor uuid,p_edition text,p_action text,p_payload jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE actor public.profiles; squad public.teams; cfg public.event_config; req public.team_join_requests; code_row public.team_join_codes; result jsonb; new_id uuid;
BEGIN
 SELECT * INTO actor FROM public.profiles WHERE id=p_actor;
 IF actor.id IS NULL OR actor.role::text NOT IN ('captain','participant') THEN RAISE EXCEPTION 'Builder account required'; END IF;
 SELECT * INTO cfg FROM public.event_config WHERE edition_slug=p_edition;
 IF cfg.edition_slug IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
 IF p_action='mine' THEN
  SELECT jsonb_build_object('id',r.id,'teamName',t.team_name,'status',r.status) INTO result FROM public.team_join_requests r JOIN public.teams t ON t.id=r.team_id WHERE r.user_id=p_actor AND r.edition_slug=p_edition ORDER BY r.created_at DESC LIMIT 1;
  RETURN jsonb_build_object('request',result);
 END IF;
 IF p_action='cancel' THEN
  UPDATE public.team_join_requests SET status='cancelled',reviewed_at=now() WHERE id=(p_payload->>'requestId')::uuid AND user_id=p_actor AND edition_slug=p_edition AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Pending request not found'; END IF;
  RETURN jsonb_build_object('success',true);
 END IF;
 IF p_action IN ('preview','request') THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_actor::text,17));
  IF EXISTS(SELECT 1 FROM public.participants WHERE edition_slug=p_edition AND (user_id=p_actor OR lower(email)=lower(actor.email))) OR EXISTS(SELECT 1 FROM public.teams WHERE edition_slug=p_edition AND (captain_user_id=p_actor OR lower(captain_email)=lower(actor.email))) THEN RAISE EXCEPTION 'You already belong to a team. Contact event staff for a transfer'; END IF;
  SELECT t.* INTO squad FROM public.teams t JOIN public.team_join_codes c ON c.team_id=t.id WHERE c.code=upper(p_payload->>'code') AND c.enabled AND t.edition_slug=p_edition FOR UPDATE OF t;
  IF squad.id IS NULL THEN RAISE EXCEPTION 'Invalid or disabled team code'; END IF;
  IF squad.status IN ('cancelled','waitlisted','checked_in') THEN RAISE EXCEPTION 'This team is not accepting members'; END IF;
  IF cfg.status<>'REGISTRATION_OPEN' OR (cfg.registration_open_at IS NOT NULL AND now()<cfg.registration_open_at) OR (cfg.registration_close_at IS NOT NULL AND now()>cfg.registration_close_at) THEN RAISE EXCEPTION 'Team joining is closed'; END IF;
  IF cfg.fee_unit='per_participant' AND cfg.registration_fee>0 THEN RAISE EXCEPTION 'Contact event staff to join: this event requires a participant fee adjustment'; END IF;
  IF (SELECT count(*) FROM public.participants WHERE team_id=squad.id)>=cfg.max_team_size THEN RAISE EXCEPTION 'Team is full'; END IF;
  IF p_action='preview' THEN RETURN jsonb_build_object('teamId',squad.id,'teamName',squad.team_name,'captainName',squad.captain_name); END IF;
  IF EXISTS(SELECT 1 FROM public.team_join_requests WHERE edition_slug=p_edition AND user_id=p_actor AND status='pending') THEN RAISE EXCEPTION 'You already have a pending request. Cancel it before requesting another team'; END IF;
  INSERT INTO public.team_join_requests(team_id,edition_slug,user_id,details) VALUES(squad.id,p_edition,p_actor,p_payload->'details') RETURNING id INTO new_id;
  RETURN jsonb_build_object('requestId',new_id,'teamName',squad.team_name,'status','pending');
 END IF;
 IF p_action='code' THEN
  SELECT * INTO squad FROM public.teams WHERE id=(p_payload->>'teamId')::uuid AND edition_slug=p_edition;
  IF squad.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.participants WHERE team_id=squad.id AND (user_id=p_actor OR lower(email)=lower(actor.email))) THEN RAISE EXCEPTION 'Team membership required'; END IF;
  SELECT * INTO code_row FROM public.team_join_codes WHERE team_id=squad.id;
  RETURN jsonb_build_object('code',CASE WHEN code_row.enabled THEN code_row.code ELSE NULL END);
 END IF;
 IF p_action IN ('overview','rotate','disable','approve','reject') THEN
  IF p_action IN ('approve','reject') THEN
   SELECT * INTO req FROM public.team_join_requests WHERE id=(p_payload->>'requestId')::uuid AND edition_slug=p_edition;
   IF req.id IS NULL THEN RAISE EXCEPTION 'Request not found'; END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(req.user_id::text,17));
   SELECT * INTO squad FROM public.teams WHERE id=req.team_id AND edition_slug=p_edition FOR UPDATE;
  ELSE
   SELECT * INTO squad FROM public.teams WHERE id=(p_payload->>'teamId')::uuid AND edition_slug=p_edition FOR UPDATE;
  END IF;
  IF squad.id IS NULL OR (squad.captain_user_id=p_actor OR lower(squad.captain_email)=lower(actor.email)) IS NOT TRUE THEN RAISE EXCEPTION 'Only the designated captain can manage join requests'; END IF;
  IF p_action='rotate' THEN
   INSERT INTO public.team_join_codes(team_id,code) VALUES(squad.id,upper(substr(replace(gen_random_uuid()::text,'-',''),1,16))) ON CONFLICT(team_id) DO UPDATE SET code=EXCLUDED.code,enabled=true,updated_at=now();
  ELSIF p_action='disable' THEN
   UPDATE public.team_join_codes SET enabled=false,updated_at=now() WHERE team_id=squad.id;
  ELSIF p_action IN ('approve','reject') THEN
   -- Lock applicant before request. Every membership change uses the roster trigger.
   PERFORM pg_advisory_xact_lock(hashtextextended(req.user_id::text,17));
   SELECT * INTO req FROM public.team_join_requests WHERE id=req.id FOR UPDATE;
   IF req.status<>'pending' THEN RAISE EXCEPTION 'Request already reviewed'; END IF;
   IF p_action='approve' THEN
    IF cfg.status<>'REGISTRATION_OPEN' OR (cfg.registration_open_at IS NOT NULL AND now()<cfg.registration_open_at) OR (cfg.registration_close_at IS NOT NULL AND now()>cfg.registration_close_at) THEN RAISE EXCEPTION 'Team joining is closed'; END IF;
    IF squad.status IN ('cancelled','waitlisted','checked_in') THEN RAISE EXCEPTION 'This team is not accepting members'; END IF;
    IF cfg.fee_unit='per_participant' AND cfg.registration_fee>0 THEN RAISE EXCEPTION 'Contact event staff for a participant fee adjustment'; END IF;
    IF EXISTS(SELECT 1 FROM public.participants p JOIN public.profiles u ON u.id=req.user_id WHERE p.edition_slug=p_edition AND (p.user_id=u.id OR lower(p.email)=lower(u.email))) OR EXISTS(SELECT 1 FROM public.teams t JOIN public.profiles u ON u.id=req.user_id WHERE t.edition_slug=p_edition AND (t.captain_user_id=u.id OR lower(t.captain_email)=lower(u.email))) THEN RAISE EXCEPTION 'Applicant already belongs to a team'; END IF;
    INSERT INTO public.participants(team_id,edition_slug,user_id,name,email,phone,college,degree,graduation_year,is_captain,confirmation_status,checkin_token,college_id,participant_status,organization,job_role)
    SELECT squad.id,p_edition,u.id,req.details->>'name',lower(u.email),req.details->>'phone',req.details->>'college',req.details->>'degree',(req.details->>'graduationYear')::integer,false,'pending',gen_random_uuid(),nullif(req.details->>'collegeId','')::uuid,coalesce(req.details->>'participantStatus','student'),coalesce(req.details->>'organization',''),coalesce(req.details->>'jobRole','') FROM public.profiles u WHERE u.id=req.user_id;
    UPDATE public.profiles SET role='participant',updated_at=now() WHERE id=req.user_id AND role::text='captain';
   END IF;
   UPDATE public.team_join_requests SET status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewed_by=p_actor WHERE id=req.id;
  END IF;
  SELECT * INTO code_row FROM public.team_join_codes WHERE team_id=squad.id;
  RETURN jsonb_build_object('code',CASE WHEN code_row.enabled THEN code_row.code ELSE NULL END,'requests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.details->>'name','college',r.details->>'college','createdAt',r.created_at) ORDER BY r.created_at) FROM public.team_join_requests r WHERE r.team_id=squad.id AND r.status='pending'),'[]'::jsonb));
 END IF;
 RAISE EXCEPTION 'Unknown join action';
END $$;
