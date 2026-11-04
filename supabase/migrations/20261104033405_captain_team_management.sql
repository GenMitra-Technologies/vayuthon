-- Captain changes and handovers use verified actors supplied by the Worker.
CREATE TABLE public.team_change_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
 kind text NOT NULL CHECK(kind IN ('captain','transfer')),
 source_team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 destination_team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,
 participant_id uuid NOT NULL,
 subject_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 initiated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'awaiting_member' CHECK(status IN ('awaiting_member','awaiting_captain','approved','rejected','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='captain' AND destination_team_id IS NULL) OR (kind='transfer' AND destination_team_id IS NOT NULL AND destination_team_id<>source_team_id))
);
CREATE UNIQUE INDEX team_change_pending_member ON public.team_change_requests(participant_id) WHERE status IN ('awaiting_member','awaiting_captain');
CREATE UNIQUE INDEX team_change_pending_captain ON public.team_change_requests(source_team_id) WHERE kind='captain' AND status='awaiting_member';
CREATE INDEX team_change_subject ON public.team_change_requests(subject_user_id,edition_slug,created_at);
CREATE INDEX team_change_source ON public.team_change_requests(source_team_id,status);
CREATE INDEX team_change_destination ON public.team_change_requests(destination_team_id,status);
CREATE TABLE public.team_change_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 action text NOT NULL,
 details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX team_change_audit_team ON public.team_change_audit(team_id,created_at);
ALTER TABLE public.team_change_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_change_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_change_requests,public.team_change_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.team_change_requests TO service_role;
GRANT SELECT,INSERT ON public.team_change_audit TO service_role;

CREATE FUNCTION public.guard_captain_team_change(p_team uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE cfg public.event_config; squad public.teams;
BEGIN
 SELECT * INTO squad FROM public.teams WHERE id=p_team;
 SELECT * INTO cfg FROM public.event_config WHERE edition_slug=squad.edition_slug;
 IF squad.id IS NULL OR cfg.status<>'REGISTRATION_OPEN' OR (cfg.registration_open_at IS NOT NULL AND now()<cfg.registration_open_at) OR (cfg.registration_close_at IS NOT NULL AND now()>cfg.registration_close_at) THEN RAISE EXCEPTION 'Team changes are closed. Contact event staff'; END IF;
 IF squad.status IN ('checked_in','cancelled','waitlisted') OR EXISTS(SELECT 1 FROM public.participants WHERE team_id=p_team AND checked_in_at IS NOT NULL) OR EXISTS(SELECT 1 FROM public.evaluations WHERE team_id=p_team) OR EXISTS(SELECT 1 FROM public.submissions WHERE team_id=p_team) OR EXISTS(SELECT 1 FROM public.conduct_marks WHERE team_id=p_team) OR EXISTS(SELECT 1 FROM public.jury_finalists WHERE team_id=p_team) THEN RAISE EXCEPTION 'This team has event or competition records. Contact event staff for changes'; END IF;
END $$;

CREATE FUNCTION public.team_manage_command(p_actor uuid,p_edition text,p_action text,p_payload jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE actor public.profiles; squad public.teams; destination public.teams; cfg public.event_config; member public.participants; subject public.profiles; req public.team_change_requests; rid uuid; changed boolean:=false; result jsonb;
BEGIN
 SELECT * INTO actor FROM public.profiles WHERE id=p_actor;
 IF actor.id IS NULL OR actor.role::text NOT IN ('captain','participant') THEN RAISE EXCEPTION 'Builder account required'; END IF;
 SELECT * INTO cfg FROM public.event_config WHERE edition_slug=p_edition;
 IF cfg.edition_slug IS NULL THEN RAISE EXCEPTION 'Event not found'; END IF;
 IF p_action='changes' THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'kind',r.kind,'status',r.status,'memberName',p.name,'sourceTeam',s.team_name,'destinationTeam',d.team_name,
   'canAccept',r.subject_user_id=p_actor AND r.status='awaiting_member',
   'canApprove',r.kind='transfer' AND r.status='awaiting_captain' AND (d.captain_user_id=p_actor OR lower(d.captain_email)=lower(actor.email)) IS TRUE,
   'canCancel',(r.subject_user_id=p_actor OR s.captain_user_id=p_actor OR lower(s.captain_email)=lower(actor.email)) AND r.status IN ('awaiting_member','awaiting_captain')) ORDER BY r.created_at),'[]'::jsonb) INTO result
  FROM public.team_change_requests r JOIN public.teams s ON s.id=r.source_team_id LEFT JOIN public.teams d ON d.id=r.destination_team_id LEFT JOIN public.participants p ON p.id=r.participant_id
  WHERE r.edition_slug=p_edition AND r.status IN ('awaiting_member','awaiting_captain') AND (r.subject_user_id=p_actor OR s.captain_user_id=p_actor OR lower(s.captain_email)=lower(actor.email) OR d.captain_user_id=p_actor OR lower(d.captain_email)=lower(actor.email));
  RETURN jsonb_build_object('requests',result);
 END IF;
 IF p_action IN ('accept_change','approve_transfer','reject_change','cancel_change') THEN
  SELECT * INTO req FROM public.team_change_requests WHERE id=(p_payload->>'requestId')::uuid AND edition_slug=p_edition;
  IF req.id IS NULL THEN RAISE EXCEPTION 'Change request not found'; END IF;
  -- Team locks always use UUID order, matching source and destination operations.
  PERFORM 1 FROM public.teams WHERE id IN(req.source_team_id,req.destination_team_id) ORDER BY id FOR UPDATE;
  SELECT * INTO squad FROM public.teams WHERE id=req.source_team_id;
  SELECT * INTO destination FROM public.teams WHERE id=req.destination_team_id;
  SELECT * INTO req FROM public.team_change_requests WHERE id=req.id FOR UPDATE;
  IF req.status NOT IN ('awaiting_member','awaiting_captain') THEN RAISE EXCEPTION 'Request already completed'; END IF;
  IF p_action='cancel_change' THEN
   IF (req.subject_user_id=p_actor OR squad.captain_user_id=p_actor OR lower(squad.captain_email)=lower(actor.email)) IS NOT TRUE THEN RAISE EXCEPTION 'Only the member or source captain can cancel'; END IF;
   UPDATE public.team_change_requests SET status='cancelled',updated_at=now() WHERE id=req.id;
  ELSIF p_action='reject_change' THEN
   IF (req.subject_user_id=p_actor OR destination.captain_user_id=p_actor OR lower(destination.captain_email)=lower(actor.email)) IS NOT TRUE THEN RAISE EXCEPTION 'Only the member or destination captain can reject'; END IF;
   UPDATE public.team_change_requests SET status='rejected',updated_at=now() WHERE id=req.id;
  ELSE
   PERFORM public.guard_captain_team_change(squad.id);
   SELECT * INTO member FROM public.participants WHERE id=req.participant_id AND team_id=squad.id FOR UPDATE;
   SELECT * INTO subject FROM public.profiles WHERE id=req.subject_user_id;
   IF member.id IS NULL OR (member.user_id=req.subject_user_id OR lower(member.email)=lower(subject.email)) IS NOT TRUE THEN RAISE EXCEPTION 'Member no longer belongs to source team'; END IF;
   IF (squad.captain_user_id=req.initiated_by OR EXISTS(SELECT 1 FROM public.profiles u WHERE u.id=req.initiated_by AND lower(u.email)=lower(squad.captain_email))) IS NOT TRUE THEN RAISE EXCEPTION 'Source captain has changed. Start a new request'; END IF;
   IF p_action='accept_change' THEN
    IF req.subject_user_id<>p_actor OR req.status<>'awaiting_member' THEN RAISE EXCEPTION 'Only the proposed member can accept this request'; END IF;
    IF req.kind='captain' THEN
     IF member.confirmation_status<>'confirmed' OR subject.role::text NOT IN ('participant','captain') OR member.age_category IS DISTINCT FROM 'adult' OR member.under13_flagged_at IS NOT NULL THEN RAISE EXCEPTION 'New captain must be an adult with confirmed consent and a builder account'; END IF;
     IF NOT EXISTS(SELECT 1 FROM public.current_consent WHERE lower(subject_email)=lower(subject.email) AND edition_slug=p_edition AND purpose='age_18_declaration' AND granted) OR NOT EXISTS(SELECT 1 FROM public.current_consent WHERE lower(subject_email)=lower(subject.email) AND edition_slug=p_edition AND purpose='event_processing' AND granted) THEN RAISE EXCEPTION 'Confirm your adult declaration and event consent in My Privacy before accepting captaincy'; END IF;
     IF EXISTS(SELECT 1 FROM public.teams WHERE edition_slug=p_edition AND id<>squad.id AND (captain_user_id=subject.id OR lower(captain_email)=lower(subject.email))) THEN RAISE EXCEPTION 'Proposed captain already leads another team in this event'; END IF;
     UPDATE public.participants SET is_captain=false WHERE team_id=squad.id;
     UPDATE public.participants SET is_captain=true,user_id=subject.id WHERE id=member.id;
     UPDATE public.teams SET captain_user_id=subject.id,captain_name=member.name,captain_email=lower(member.email),captain_phone=member.phone,updated_at=now() WHERE id=squad.id;
     UPDATE public.profiles SET role='captain',updated_at=now() WHERE id=subject.id;
     UPDATE public.profiles SET role='participant',updated_at=now() WHERE id=req.initiated_by AND role::text='captain' AND NOT EXISTS(SELECT 1 FROM public.teams t JOIN public.profiles u ON u.id=req.initiated_by WHERE t.captain_user_id=u.id OR lower(t.captain_email)=lower(u.email));
     -- Old invitation codes should not remain active across a captain handover.
     UPDATE public.team_join_codes SET enabled=false,updated_at=now() WHERE team_id=squad.id;
     UPDATE public.team_change_requests SET status='approved',updated_at=now() WHERE id=req.id;
     changed:=true;
    ELSE
     UPDATE public.team_change_requests SET status='awaiting_captain',updated_at=now() WHERE id=req.id;
    END IF;
   ELSE
    IF req.kind<>'transfer' OR req.status<>'awaiting_captain' OR (destination.captain_user_id=p_actor OR lower(destination.captain_email)=lower(actor.email)) IS NOT TRUE THEN RAISE EXCEPTION 'Destination captain approval is required after member acceptance'; END IF;
    PERFORM public.guard_captain_team_change(destination.id);
    IF member.is_captain OR lower(member.email)=lower(squad.captain_email) OR member.user_id=squad.captain_user_id THEN RAISE EXCEPTION 'Captain cannot transfer as a regular member'; END IF;
    IF cfg.fee_unit='per_participant' AND cfg.registration_fee>0 THEN RAISE EXCEPTION 'Contact event staff for a participant fee adjustment'; END IF;
    IF (SELECT count(*) FROM public.participants WHERE team_id=squad.id)<=cfg.min_team_size THEN RAISE EXCEPTION 'Source team would fall below minimum size'; END IF;
    IF EXISTS(SELECT 1 FROM public.participant_redemptions WHERE participant_id=member.id) OR EXISTS(SELECT 1 FROM public.conduct_marks WHERE participant_id=member.id) THEN RAISE EXCEPTION 'Member has event records. Contact event staff'; END IF;
    -- Keep participant id and all consent/guardian records; rotate entry and consent links.
    UPDATE public.participants SET team_id=destination.id,checkin_token=gen_random_uuid(),confirmation_token_hash=NULL,confirmation_expires_at=NULL WHERE id=member.id;
    UPDATE public.team_change_requests SET status='approved',updated_at=now() WHERE id=req.id;
    UPDATE public.team_join_requests SET status='cancelled',reviewed_at=now() WHERE user_id=subject.id AND edition_slug=p_edition AND status='pending';
    INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(destination.id,p_actor,'member_received',jsonb_build_object('participantId',member.id,'sourceTeamId',squad.id));
    changed:=true;
   END IF;
  END IF;
  INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(squad.id,p_actor,p_action,jsonb_build_object('requestId',req.id,'participantId',req.participant_id));
  RETURN jsonb_build_object('success',true,'membershipChanged',changed);
 END IF;
 IF p_action NOT IN ('edit_team','remove_member','handover','transfer_member') THEN RAISE EXCEPTION 'Unknown management action'; END IF;
 -- Resolve destination without locking, then lock both parent teams in stable order.
 IF p_action='transfer_member' THEN
  SELECT t.* INTO destination FROM public.teams t JOIN public.team_join_codes c ON c.team_id=t.id WHERE c.code=upper(p_payload->>'code') AND c.enabled AND t.edition_slug=p_edition;
  IF destination.id IS NULL OR destination.id=(p_payload->>'teamId')::uuid THEN RAISE EXCEPTION 'Enter an active code for a different team'; END IF;
 END IF;
 PERFORM 1 FROM public.teams WHERE id IN((p_payload->>'teamId')::uuid,destination.id) ORDER BY id FOR UPDATE;
 SELECT * INTO squad FROM public.teams WHERE id=(p_payload->>'teamId')::uuid AND edition_slug=p_edition;
 IF squad.id IS NULL OR (squad.captain_user_id=p_actor OR lower(squad.captain_email)=lower(actor.email)) IS NOT TRUE THEN RAISE EXCEPTION 'Only the designated captain can change this team'; END IF;
 PERFORM public.guard_captain_team_change(squad.id);
 IF p_action='transfer_member' AND NOT EXISTS(SELECT 1 FROM public.team_join_codes WHERE team_id=destination.id AND code=upper(p_payload->>'code') AND enabled) THEN RAISE EXCEPTION 'Destination code has changed or been disabled'; END IF;
 IF p_action='edit_team' THEN
  IF (p_payload->>'solutionMedium') IS DISTINCT FROM squad.solution_medium AND EXISTS(SELECT 1 FROM public.team_staff_assignments WHERE team_id=squad.id) THEN RAISE EXCEPTION 'Track has staff assignments. Contact event staff to change it'; END IF;
  IF length(btrim(p_payload->>'teamName')) NOT BETWEEN 3 AND 60 OR length(btrim(p_payload->>'problemStatementTitle')) NOT BETWEEN 5 AND 250 OR p_payload->>'solutionMedium' NOT IN ('software','hardware','hybrid','deeptech_other') THEN RAISE EXCEPTION 'Invalid team details'; END IF;
  UPDATE public.teams SET team_name=btrim(p_payload->>'teamName'),problem_statement_title=btrim(p_payload->>'problemStatementTitle'),solution_medium=p_payload->>'solutionMedium',updated_at=now() WHERE id=squad.id;
  INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(squad.id,p_actor,p_action,jsonb_build_object('before',jsonb_build_object('teamName',squad.team_name,'problemStatementTitle',squad.problem_statement_title,'solutionMedium',squad.solution_medium),'after',p_payload-'teamId'));
 ELSE
  SELECT * INTO member FROM public.participants WHERE id=(p_payload->>'participantId')::uuid AND team_id=squad.id FOR UPDATE;
  IF member.id IS NULL THEN RAISE EXCEPTION 'Member not found in this team'; END IF;
  IF member.is_captain OR lower(member.email)=lower(squad.captain_email) OR member.user_id=squad.captain_user_id THEN RAISE EXCEPTION 'Choose a teammate. The captain must hand over before leaving'; END IF;
  IF p_action='remove_member' THEN
   IF cfg.fee_unit='per_participant' AND cfg.registration_fee>0 THEN RAISE EXCEPTION 'Contact event staff for a participant fee adjustment'; END IF;
   IF (SELECT count(*) FROM public.participants WHERE team_id=squad.id)<=cfg.min_team_size THEN RAISE EXCEPTION 'Team would fall below minimum size'; END IF;
   IF EXISTS(SELECT 1 FROM public.participant_redemptions WHERE participant_id=member.id) OR EXISTS(SELECT 1 FROM public.conduct_marks WHERE participant_id=member.id) OR EXISTS(SELECT 1 FROM public.minor_guardian_calls WHERE participant_id=member.id) THEN RAISE EXCEPTION 'Member has event or guardian records. Contact event staff'; END IF;
   IF member.age_category='minor' OR member.guardian_verified_in_person_at IS NOT NULL THEN RAISE EXCEPTION 'Contact event staff to remove a minor with guardian records'; END IF;
   -- Consent ledger remains intact; its FK becomes NULL by existing ON DELETE SET NULL.
   DELETE FROM public.participants WHERE id=member.id;
   UPDATE public.team_change_requests SET status='cancelled',updated_at=now() WHERE participant_id=member.id AND status IN ('awaiting_member','awaiting_captain');
   INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(squad.id,p_actor,p_action,jsonb_build_object('participantId',member.id));
  ELSE
   SELECT * INTO subject FROM public.profiles WHERE id=member.user_id OR lower(email)=lower(member.email) ORDER BY (id=member.user_id) DESC NULLS LAST LIMIT 1;
   IF subject.id IS NULL OR subject.role::text NOT IN ('captain','participant') THEN RAISE EXCEPTION 'Member must create a builder account with their registered email first'; END IF;
   IF p_action='handover' AND (member.confirmation_status<>'confirmed' OR member.age_category IS DISTINCT FROM 'adult' OR member.under13_flagged_at IS NOT NULL) THEN RAISE EXCEPTION 'New captain must be an adult with confirmed consent'; END IF;
   IF p_action='transfer_member' THEN
    PERFORM public.guard_captain_team_change(destination.id);
    IF cfg.fee_unit='per_participant' AND cfg.registration_fee>0 THEN RAISE EXCEPTION 'Contact event staff for a participant fee adjustment'; END IF;
    IF (SELECT count(*) FROM public.participants WHERE team_id=squad.id)<=cfg.min_team_size THEN RAISE EXCEPTION 'Source team would fall below minimum size'; END IF;
    IF (SELECT count(*) FROM public.participants WHERE team_id=destination.id)>=cfg.max_team_size THEN RAISE EXCEPTION 'Destination team is full'; END IF;
   END IF;
   INSERT INTO public.team_change_requests(edition_slug,kind,source_team_id,destination_team_id,participant_id,subject_user_id,initiated_by) VALUES(p_edition,CASE WHEN p_action='handover' THEN 'captain' ELSE 'transfer' END,squad.id,destination.id,member.id,subject.id,p_actor) RETURNING id INTO rid;
   INSERT INTO public.team_change_audit(team_id,actor_id,action,details) VALUES(squad.id,p_actor,p_action,jsonb_build_object('requestId',rid,'participantId',member.id));
  END IF;
 END IF;
 RETURN jsonb_build_object('success',true,'requestId',rid);
END $$;
REVOKE ALL ON FUNCTION public.guard_captain_team_change(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.team_manage_command(uuid,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_captain_team_change(uuid),public.team_manage_command(uuid,text,text,jsonb) TO service_role;
