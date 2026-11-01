CREATE TABLE public.consent_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject_email text NOT NULL CHECK(subject_email = lower(btrim(subject_email))),
 participant_id uuid REFERENCES public.participants(id) ON DELETE SET NULL, user_id uuid,
 edition_slug text NOT NULL, purpose text NOT NULL CHECK(purpose IN ('event_processing','college_sharing','career_opportunities','study_abroad_partners','event_media','age_18_declaration')),
 granted boolean NOT NULL, notice_version text NOT NULL, language text NOT NULL DEFAULT 'en',
 method text NOT NULL CHECK(method IN ('self_web','member_link','onboarder_desk','withdrawal_page','legacy_import')),
 recorded_by uuid, ip_hash text, user_agent_hash text, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX consent_events_current_idx ON public.consent_events(subject_email,edition_slug,purpose,created_at DESC,id DESC);
ALTER TABLE public.consent_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consent_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.consent_events TO service_role;
CREATE VIEW public.current_consent WITH (security_invoker = true) AS
 SELECT DISTINCT ON(subject_email,edition_slug,purpose) * FROM public.consent_events
 ORDER BY subject_email,edition_slug,purpose,created_at DESC,id DESC;
REVOKE ALL ON public.current_consent FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.current_consent TO service_role;

-- Advisory count only; owner may run manually before applying:
-- SELECT count(*) FROM public.profiles WHERE share_with_sponsors;
-- SELECT count(*) FROM public.participants WHERE share_with_sponsors;
-- Old booleans are evidence of historical state only, never valid new consent.
INSERT INTO public.consent_events(subject_email,participant_id,user_id,edition_slug,purpose,granted,notice_version,method)
 SELECT lower(btrim(p.email)),p.id,p.user_id,p.edition_slug,'career_opportunities',true,'legacy','legacy_import'
 FROM public.participants p WHERE p.share_with_sponsors;
INSERT INTO public.consent_events(subject_email,user_id,edition_slug,purpose,granted,notice_version,method)
 SELECT lower(btrim(p.email)),p.id,e.edition_slug,'career_opportunities',true,'legacy','legacy_import'
 FROM public.profiles p CROSS JOIN public.event_config e WHERE p.share_with_sponsors
 AND NOT EXISTS(SELECT 1 FROM public.consent_events c WHERE c.subject_email=lower(btrim(p.email)) AND c.edition_slug=e.edition_slug);
UPDATE public.profiles SET share_with_sponsors=false WHERE share_with_sponsors;
UPDATE public.participants SET share_with_sponsors=false WHERE share_with_sponsors;

CREATE FUNCTION public.record_consent_events(p_events jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE e jsonb; v_email text; v_edition text; sharing boolean; BEGIN
 IF jsonb_typeof(p_events) <> 'array' OR jsonb_array_length(p_events)>6 THEN RAISE EXCEPTION 'Invalid consent batch'; END IF;
 -- Serialize per subject/edition even when there are no existing rows.
 FOR v_email,v_edition IN SELECT DISTINCT lower(btrim(x->>'subject_email')), x->>'edition_slug' FROM jsonb_array_elements(p_events) x ORDER BY 1,2 LOOP
   PERFORM pg_advisory_xact_lock(hashtextextended(v_email || ':' || v_edition,0));
 END LOOP;
 FOR e IN SELECT * FROM jsonb_array_elements(p_events) LOOP
  IF e->>'notice_version' <> 'v1-2026-11' OR e->>'method'='legacy_import' OR jsonb_typeof(e->'granted') <> 'boolean' THEN RAISE EXCEPTION 'Invalid current consent'; END IF;
  INSERT INTO public.consent_events(subject_email,participant_id,user_id,edition_slug,purpose,granted,notice_version,language,method,recorded_by,ip_hash,user_agent_hash)
  VALUES(lower(btrim(e->>'subject_email')),NULLIF(e->>'participant_id','')::uuid,NULLIF(e->>'user_id','')::uuid,e->>'edition_slug',e->>'purpose',(e->>'granted')::boolean,e->>'notice_version',COALESCE(e->>'language','en'),e->>'method',NULLIF(e->>'recorded_by','')::uuid,e->>'ip_hash',e->>'user_agent_hash');
 END LOOP;
 FOR v_email,v_edition IN SELECT DISTINCT lower(btrim(x->>'subject_email')),x->>'edition_slug' FROM jsonb_array_elements(p_events) x LOOP
   SELECT EXISTS(SELECT 1 FROM public.current_consent c WHERE c.subject_email=v_email AND c.edition_slug=v_edition AND c.purpose IN ('career_opportunities','study_abroad_partners') AND c.granted AND c.notice_version='v1-2026-11' AND c.method<>'legacy_import') INTO sharing;
   UPDATE public.profiles SET share_with_sponsors=sharing WHERE lower(btrim(profiles.email))=v_email;
   UPDATE public.participants SET share_with_sponsors=sharing WHERE lower(btrim(participants.email))=v_email AND edition_slug=v_edition;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.record_consent_events(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_consent_events(jsonb) TO service_role;
