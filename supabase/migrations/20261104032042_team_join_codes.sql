-- Membership changes are server-only. The Worker supplies a verified actor id;
-- browser roles cannot call this RPC or read codes/applicant details directly.
CREATE TABLE public.team_join_codes (
 team_id uuid PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
 code text NOT NULL UNIQUE CHECK (code ~ '^[A-F0-9]{16}$'),
 enabled boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.team_join_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 details jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX team_join_one_pending ON public.team_join_requests(edition_slug,user_id) WHERE status='pending';
CREATE INDEX team_join_team_status ON public.team_join_requests(team_id,status,created_at);
CREATE INDEX team_join_user_history ON public.team_join_requests(user_id,edition_slug,created_at DESC);
ALTER TABLE public.team_join_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_join_codes,public.team_join_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.team_join_codes,public.team_join_requests TO service_role;

-- All insertion paths (including captain additions and registration) take the
-- same parent row lock, so simultaneous approvals cannot exceed roster capacity.
CREATE FUNCTION public.guard_team_roster_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE cap integer;
BEGIN
 IF TG_OP='UPDATE' AND NEW.team_id=OLD.team_id THEN RETURN NEW; END IF;
 PERFORM 1 FROM public.teams WHERE id=NEW.team_id FOR UPDATE;
 SELECT e.max_team_size INTO cap FROM public.event_config e JOIN public.teams t ON t.edition_slug=e.edition_slug WHERE t.id=NEW.team_id;
 IF NEW.edition_slug IS DISTINCT FROM (SELECT edition_slug FROM public.teams WHERE id=NEW.team_id) THEN RAISE EXCEPTION 'Participant edition does not match team'; END IF;
 IF (SELECT count(*) FROM public.participants WHERE team_id=NEW.team_id AND id<>NEW.id)>=coalesce(cap,5) THEN RAISE EXCEPTION 'Team is full'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER team_roster_capacity BEFORE INSERT OR UPDATE OF team_id ON public.participants FOR EACH ROW EXECUTE FUNCTION public.guard_team_roster_capacity();

CREATE FUNCTION public.team_join_command(p_actor uuid,p_edition text,p_action text,p_payload jsonb DEFAULT '{}') RETURNS jsonb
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
    INSERT INTO public.participants(team_id,edition_slug,user_id,name,email,phone,college,degree,graduation_year,is_captain,confirmation_status,checkin_token)
    SELECT squad.id,p_edition,u.id,req.details->>'name',lower(u.email),req.details->>'phone',req.details->>'college',req.details->>'degree',(req.details->>'graduationYear')::integer,false,'pending',gen_random_uuid() FROM public.profiles u WHERE u.id=req.user_id;
    UPDATE public.profiles SET role='participant',updated_at=now() WHERE id=req.user_id AND role::text='captain';
   END IF;
   UPDATE public.team_join_requests SET status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),reviewed_by=p_actor WHERE id=req.id;
  END IF;
  SELECT * INTO code_row FROM public.team_join_codes WHERE team_id=squad.id;
  RETURN jsonb_build_object('code',CASE WHEN code_row.enabled THEN code_row.code ELSE NULL END,'requests',coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.details->>'name','college',r.details->>'college','createdAt',r.created_at) ORDER BY r.created_at) FROM public.team_join_requests r WHERE r.team_id=squad.id AND r.status='pending'),'[]'::jsonb));
 END IF;
 RAISE EXCEPTION 'Unknown join action';
END $$;
REVOKE ALL ON FUNCTION public.team_join_command(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_join_command(uuid,text,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.guard_team_roster_capacity() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_team_roster_capacity() TO service_role;
