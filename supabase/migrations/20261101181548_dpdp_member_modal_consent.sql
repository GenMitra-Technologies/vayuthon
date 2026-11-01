-- Member modal confirmation records only the participant's own purposes.
-- No live database is changed by this file; deploy through the normal migration path.
CREATE OR REPLACE FUNCTION public.confirm_participant_consent(p_participant_id uuid,p_token_hash text,p_verification text,p_choices jsonb,p_method text,p_recorded_by uuid,p_user_id uuid,p_ip_hash text,p_user_agent_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.participants; squad public.teams; events jsonb; v_id uuid; BEGIN
 IF p_method NOT IN ('member_link','self_web','onboarder_desk') OR p_choices->>'event_processing' IS DISTINCT FROM 'true' OR (p_method<>'member_link' AND p_choices->>'age_18_declaration' IS DISTINCT FROM 'true') OR (p_method='member_link' AND (p_choices->>'college_sharing' IS DISTINCT FROM 'true' OR p_choices->>'event_media' IS DISTINCT FROM 'true')) THEN
  RAISE EXCEPTION 'Required consent missing';
 END IF;
 IF p_method='member_link' THEN
  SELECT * INTO p FROM public.participants WHERE confirmation_token_hash=p_token_hash AND confirmation_status='pending';
 ELSE
  SELECT * INTO p FROM public.participants WHERE id=p_participant_id AND confirmation_status='pending';
 END IF;
 IF p.id IS NULL THEN RETURN jsonb_build_object('success',false,'error','Invalid or used link. Ask your captain for a new link.'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(p.email)) || ':' || p.edition_slug,0));
 v_id := p.id;
 SELECT * INTO p FROM public.participants WHERE id=v_id AND confirmation_status='pending' AND (p_method<>'member_link' OR confirmation_token_hash=p_token_hash) FOR UPDATE;
 IF p.id IS NULL THEN RETURN jsonb_build_object('success',false,'error','Invalid or used link. Ask your captain for a new link.'); END IF;
 IF p.age_category='minor' AND (COALESCE((p_choices->>'career_opportunities')::boolean,false) OR COALESCE((p_choices->>'study_abroad_partners')::boolean,false)) THEN
  RAISE EXCEPTION 'Optional sharing is not available for players under 18.';
 END IF;
 IF p_method='member_link' THEN
  -- p_verification is null for the modal. Derive after the row lock from the
  -- current phone, so a legitimate member remains confirmable after an edit.
  p_verification := COALESCE(p_verification,right(regexp_replace(p.phone,'[^0-9]','','g'),4));
  IF p.confirmation_expires_at IS NULL OR p.confirmation_expires_at <= now() OR p.confirmation_attempts>=5 THEN
   RETURN jsonb_build_object('success',false,'error','Link expired or locked. Ask your captain for a new link.');
  END IF;
  IF p_verification IS NULL OR p_verification !~ '^[0-9]{4}$' OR right(regexp_replace(p.phone,'[^0-9]','','g'),4) <> p_verification THEN
   UPDATE public.participants SET confirmation_attempts=confirmation_attempts+1 WHERE id=p.id;
   RETURN jsonb_build_object('success',false,'error',CASE WHEN p.confirmation_attempts>=4 THEN 'Link locked. Ask your captain for a new link.' ELSE 'Phone digits did not match. Try again.' END);
  END IF;
 END IF;
 SELECT * INTO STRICT squad FROM public.teams WHERE id=p.team_id;
 SELECT jsonb_agg(jsonb_build_object('subject_email',lower(btrim(p.email)),'participant_id',p.id,'user_id',COALESCE(p_user_id,p.user_id),'edition_slug',p.edition_slug,'purpose',key,'granted',value,'notice_version','v1-2026-11','language','en','method',p_method,'recorded_by',p_recorded_by,'ip_hash',p_ip_hash,'user_agent_hash',p_user_agent_hash)) INTO events FROM jsonb_each(p_choices);
 PERFORM public.record_consent_events(events);
 UPDATE public.participants SET confirmation_status='confirmed',confirmed_at=now(),confirmation_ip_hash=p_ip_hash,confirmation_token_hash=NULL,
 same_device_as_captain=(NOT p.is_captain AND squad.captain_registration_ip_hash IS NOT NULL AND squad.captain_registration_user_agent_hash IS NOT NULL AND squad.captain_registration_ip_hash=p_ip_hash AND squad.captain_registration_user_agent_hash=p_user_agent_hash) WHERE id=p.id;
 RETURN jsonb_build_object('success',true,'confirmationStatus','confirmed');
END $$;
REVOKE ALL ON FUNCTION public.confirm_participant_consent(uuid,text,text,jsonb,text,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_participant_consent(uuid,text,text,jsonb,text,uuid,uuid,text,text) TO service_role;
