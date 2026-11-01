-- Append-only, service-only operational evidence. No approval is fabricated from old timestamps.
CREATE TABLE public.minor_guardian_calls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
 method text NOT NULL CHECK (method IN ('call','paper')),
 parent_name text, relationship text, parent_phone text,
 verified_questions boolean NOT NULL DEFAULT false, witnessed boolean NOT NULL DEFAULT false,
 onboarder_id uuid NOT NULL REFERENCES public.profiles(id),
 outcome text NOT NULL CHECK (outcome IN ('agreed','refused','no_answer')),
 attempt_count integer NOT NULL CHECK (attempt_count >= 0), notes text CHECK (length(notes) <= 500),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (method <> 'paper' OR outcome = 'agreed'),
 CHECK (method <> 'call' OR parent_phone ~ '^\+?[0-9]{10,15}$'),
 CHECK (outcome <> 'agreed' OR (NULLIF(btrim(parent_name),'') IS NOT NULL AND NULLIF(btrim(relationship),'') IS NOT NULL AND (method = 'paper' OR verified_questions)))
);
CREATE INDEX minor_guardian_calls_participant_idx ON public.minor_guardian_calls(participant_id,created_at DESC,id DESC);
CREATE TABLE public.phone_reveal_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), call_id uuid NOT NULL REFERENCES public.minor_guardian_calls(id) ON DELETE CASCADE,
 revealed_by uuid NOT NULL REFERENCES public.profiles(id), revealed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX phone_reveal_audit_call_idx ON public.phone_reveal_audit(call_id);
ALTER TABLE public.minor_guardian_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phone_reveal_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.minor_guardian_calls,public.phone_reveal_audit FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.minor_guardian_calls,public.phone_reveal_audit TO service_role;

-- Retain the writer's validation, advisory locking, derived flags and append-only grants;
-- include the guardian attribution columns introduced by the minors model.
CREATE OR REPLACE FUNCTION public.record_consent_events(p_events jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE e jsonb; v_email text; v_edition text; sharing boolean; BEGIN
 IF jsonb_typeof(p_events) <> 'array' OR jsonb_array_length(p_events)>6 THEN RAISE EXCEPTION 'Invalid consent batch'; END IF;
 -- Serialize per subject/edition even when there are no existing rows.
 FOR v_email,v_edition IN SELECT DISTINCT lower(btrim(x->>'subject_email')), x->>'edition_slug' FROM jsonb_array_elements(p_events) x ORDER BY 1,2 LOOP
   PERFORM pg_advisory_xact_lock(hashtextextended(v_email || ':' || v_edition,0));
 END LOOP;
 FOR e IN SELECT * FROM jsonb_array_elements(p_events) LOOP
  IF e->>'notice_version' <> 'v1-2026-11' OR e->>'method'='legacy_import' OR jsonb_typeof(e->'granted') <> 'boolean' THEN RAISE EXCEPTION 'Invalid current consent'; END IF;
  INSERT INTO public.consent_events(subject_email,participant_id,user_id,edition_slug,purpose,granted,notice_version,language,method,recorded_by,ip_hash,user_agent_hash,given_by,given_by_name)
  VALUES(lower(btrim(e->>'subject_email')),NULLIF(e->>'participant_id','')::uuid,NULLIF(e->>'user_id','')::uuid,e->>'edition_slug',e->>'purpose',(e->>'granted')::boolean,e->>'notice_version',COALESCE(e->>'language','en'),e->>'method',NULLIF(e->>'recorded_by','')::uuid,e->>'ip_hash',e->>'user_agent_hash',COALESCE(e->>'given_by','self'),NULLIF(e->>'given_by_name',''));
 END LOOP;
 FOR v_email,v_edition IN SELECT DISTINCT lower(btrim(x->>'subject_email')),x->>'edition_slug' FROM jsonb_array_elements(p_events) x LOOP
   SELECT EXISTS(SELECT 1 FROM public.current_consent c WHERE c.subject_email=v_email AND c.edition_slug=v_edition AND c.purpose IN ('career_opportunities','study_abroad_partners') AND c.granted AND c.notice_version='v1-2026-11' AND c.method<>'legacy_import') INTO sharing;
   UPDATE public.profiles SET share_with_sponsors=sharing WHERE lower(btrim(profiles.email))=v_email;
   UPDATE public.participants SET share_with_sponsors=sharing WHERE lower(btrim(participants.email))=v_email AND edition_slug=v_edition;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.record_consent_events(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_consent_events(jsonb) TO service_role;

CREATE OR REPLACE VIEW public.current_consent WITH (security_invoker=true) AS
 SELECT DISTINCT ON(subject_email,edition_slug,purpose) * FROM public.consent_events
 ORDER BY subject_email,edition_slug,purpose,created_at DESC,id DESC;
REVOKE ALL ON public.current_consent FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.current_consent TO service_role;

CREATE FUNCTION public.record_minor_guardian_call(p_participant_id uuid,p_edition text,p_input jsonb,p_actor uuid,p_ip text,p_agent text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.participants; r public.minor_guardian_calls; attempts integer; events jsonb;
 v_method text:=p_input->>'method'; v_outcome text:=p_input->>'outcome';
 v_name text:=COALESCE(NULLIF(btrim(p_input->>'parentName'),''), CASE WHEN v_method='paper' THEN 'Parent/Guardian' ELSE NULL END);
 v_relationship text:=COALESCE(NULLIF(btrim(p_input->>'relationship'),''), CASE WHEN v_method='paper' THEN 'Guardian' ELSE NULL END);
BEGIN
 SELECT * INTO p FROM public.participants WHERE id=p_participant_id AND edition_slug=p_edition;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Minor participant not found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(p.email)) || ':' || p.edition_slug,0));
 SELECT * INTO p FROM public.participants WHERE id=p_participant_id AND edition_slug=p_edition FOR UPDATE;
 IF p.age_category <> 'minor' OR p.under13_flagged_at IS NOT NULL THEN RAISE EXCEPTION 'Minor participant not eligible for parent approval'; END IF;
 IF v_method NOT IN ('call','paper') OR v_outcome NOT IN ('agreed','refused','no_answer') OR (v_method='paper' AND v_outcome<>'agreed') THEN RAISE EXCEPTION 'Invalid parent approval method or outcome'; END IF;
 IF v_method='call' AND COALESCE(p_input->>'parentPhone','') !~ '^\+?[0-9]{10,15}$' THEN RAISE EXCEPTION 'Enter the parent phone number supplied by the participant'; END IF;
 IF v_outcome='agreed' AND (v_name IS NULL OR v_relationship IS NULL OR (v_method='call' AND COALESCE((p_input->>'verifiedQuestions')::boolean,false)=false)) THEN RAISE EXCEPTION 'Complete the required parent approval fields'; END IF;
 IF length(v_name)>100 OR length(v_relationship)>80 OR length(p_input->>'notes')>500 THEN RAISE EXCEPTION 'Parent approval field too long'; END IF;
 IF COALESCE(p_input->>'notes','') ~ '[0-9]{8,}|https?://|data:image' THEN RAISE EXCEPTION 'Do not store ID numbers or photos in notes'; END IF;
 IF v_method='paper' AND COALESCE(p_input->>'idType','') NOT IN ('signed-form','aadhaar-card','passport','driving-licence','voter-id') THEN RAISE EXCEPTION 'Choose an ID type only'; END IF;
 SELECT count(*) INTO attempts FROM public.minor_guardian_calls WHERE participant_id=p.id AND outcome='no_answer';
 IF v_outcome='no_answer' THEN attempts:=attempts+1; END IF;
 INSERT INTO public.minor_guardian_calls(participant_id,method,parent_name,relationship,parent_phone,verified_questions,witnessed,onboarder_id,outcome,attempt_count,notes)
 VALUES(p.id,v_method,v_name,v_relationship,NULLIF(p_input->>'parentPhone',''),COALESCE((p_input->>'verifiedQuestions')::boolean,false),COALESCE((p_input->>'witnessed')::boolean,false),p_actor,v_outcome,attempts,NULLIF(p_input->>'notes','')) RETURNING * INTO r;
 IF v_outcome IN ('agreed','refused') THEN
  SELECT jsonb_agg(jsonb_build_object('subject_email',lower(btrim(p.email)),'participant_id',p.id,'edition_slug',p.edition_slug,'purpose',purpose,'granted',CASE WHEN purpose='event_media' THEN v_outcome='agreed' AND NOT COALESCE((p_input->>'noPhotoSticker')::boolean,false) ELSE v_outcome='agreed' END,'notice_version','v1-2026-11','language','en','method','onboarder_desk','recorded_by',p_actor,'given_by','guardian','given_by_name',v_name,'ip_hash',p_ip,'user_agent_hash',p_agent)) INTO events FROM unnest(ARRAY['guardian_consent_participation','event_media']) AS purpose;
  PERFORM public.record_consent_events(events);
 END IF;
 UPDATE public.participants SET guardian_verified_in_person_at=CASE WHEN v_outcome='agreed' THEN clock_timestamp() ELSE NULL END,
 guardian_verified_in_person_by=CASE WHEN v_outcome='agreed' THEN p_actor ELSE NULL END,
 guardian_id_type=CASE WHEN v_method='paper' THEN p_input->>'idType' ELSE NULL END WHERE id=p.id;
 RETURN to_jsonb(r)-'parent_phone' || jsonb_build_object('has_phone',r.parent_phone IS NOT NULL);
END $$;

CREATE FUNCTION public.set_minor_no_photo(p_participant_id uuid,p_edition text,p_actor uuid,p_ip text,p_agent text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.participants; r public.minor_guardian_calls; BEGIN
 SELECT * INTO p FROM public.participants WHERE id=p_participant_id AND edition_slug=p_edition;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Minor participant not found'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(p.email)) || ':' || p.edition_slug,0));
 SELECT * INTO p FROM public.participants WHERE id=p.id FOR UPDATE;
 SELECT * INTO r FROM public.minor_guardian_calls WHERE participant_id=p.id ORDER BY created_at DESC,id DESC LIMIT 1;
 IF p.age_category<>'minor' OR p.under13_flagged_at IS NOT NULL OR r.outcome IS DISTINCT FROM 'agreed' THEN RAISE EXCEPTION 'Parent approval required before recording sticker'; END IF;
 PERFORM public.record_consent_events(jsonb_build_array(jsonb_build_object('subject_email',lower(btrim(p.email)),'participant_id',p.id,'edition_slug',p.edition_slug,'purpose','event_media','granted',false,'notice_version','v1-2026-11','method','onboarder_desk','recorded_by',p_actor,'given_by','guardian','given_by_name',r.parent_name,'ip_hash',p_ip,'user_agent_hash',p_agent)));
END $$;

CREATE FUNCTION public.reveal_guardian_phone(p_call_id uuid,p_participant_id uuid,p_edition text,p_actor uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE phone text; BEGIN
 SELECT c.parent_phone INTO phone FROM public.minor_guardian_calls c JOIN public.participants p ON p.id=c.participant_id WHERE c.id=p_call_id AND c.participant_id=p_participant_id AND p.edition_slug=p_edition;
 IF phone IS NULL THEN RAISE EXCEPTION 'Phone unavailable'; END IF;
 INSERT INTO public.phone_reveal_audit(call_id,revealed_by) VALUES(p_call_id,p_actor);
 RETURN phone;
END $$;

CREATE FUNCTION public.check_in_guardian_approved(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.participants; team_status text; approval text; BEGIN
 SELECT * INTO p FROM public.participants WHERE checkin_token=p_token FOR UPDATE;
 IF p.id IS NULL THEN RETURN NULL; END IF;
 IF p.under13_flagged_at IS NOT NULL THEN RETURN jsonb_build_object('eligible',false,'participant',jsonb_build_object('id',p.id),'error','Under 13 - not eligible.'); END IF;
 IF p.age_category='minor' THEN
  SELECT outcome INTO approval FROM public.minor_guardian_calls WHERE participant_id=p.id ORDER BY created_at DESC,id DESC LIMIT 1;
  IF approval IS DISTINCT FROM 'agreed' THEN RETURN jsonb_build_object('eligible',false,'participant',jsonb_build_object('id',p.id),'error','Do not admit - see Onboarder desk'); END IF;
 END IF;
 SELECT status INTO team_status FROM public.teams WHERE id=p.team_id;
 IF team_status NOT IN ('confirmed','checked_in') OR team_status IS NULL THEN RETURN jsonb_build_object('eligible',false,'participant',jsonb_build_object('id',p.id)); END IF;
 UPDATE public.participants SET checked_in_at=clock_timestamp() WHERE id=p.id;
 RETURN jsonb_build_object('eligible',true,'participant',jsonb_build_object('id',p.id,'name',p.name,'team_id',p.team_id,'confirmation_status',p.confirmation_status));
END $$;

CREATE FUNCTION public.classify_minor_entrance(p_token uuid,p_classification text,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.participants; event_day date; events jsonb; BEGIN
 IF p_classification NOT IN ('minor','under13') THEN RAISE EXCEPTION 'Invalid classification'; END IF;
 SELECT * INTO p FROM public.participants WHERE checkin_token=p_token;
 IF p.id IS NULL THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(lower(btrim(p.email)) || ':' || p.edition_slug,0));
 SELECT * INTO p FROM public.participants WHERE id=p.id FOR UPDATE;
 SELECT event_date INTO event_day FROM public.event_config WHERE edition_slug=p.edition_slug;
 UPDATE public.participants SET age_category='minor',guardian_confirmation_status='not_required',
 under13_flagged_at=CASE WHEN p_classification='under13' THEN COALESCE(p.under13_flagged_at,clock_timestamp()) ELSE p.under13_flagged_at END,
 minor_data_delete_after=COALESCE(minor_data_delete_after,event_day+30) WHERE id=p.id;
 IF p.email IS NOT NULL THEN
 SELECT jsonb_agg(jsonb_build_object('subject_email',lower(btrim(p.email)),'participant_id',p.id,'edition_slug',p.edition_slug,'purpose',purpose,'granted',false,'notice_version','v1-2026-11','method','onboarder_desk','recorded_by',p_actor)) INTO events FROM unnest(ARRAY['career_opportunities','study_abroad_partners']) AS purpose;
 PERFORM public.record_consent_events(events);
 END IF;
 RETURN jsonb_build_object('id',p.id);
END $$;
REVOKE ALL ON FUNCTION public.record_minor_guardian_call(uuid,text,jsonb,uuid,text,text),public.set_minor_no_photo(uuid,text,uuid,text,text),public.reveal_guardian_phone(uuid,uuid,text,uuid),public.check_in_guardian_approved(uuid),public.classify_minor_entrance(uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_minor_guardian_call(uuid,text,jsonb,uuid,text,text),public.set_minor_no_photo(uuid,text,uuid,text,text),public.reveal_guardian_phone(uuid,uuid,text,uuid),public.check_in_guardian_approved(uuid),public.classify_minor_entrance(uuid,text,uuid) TO service_role;
