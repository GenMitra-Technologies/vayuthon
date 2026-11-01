-- Public data is projected by the Worker, never read directly by browsers.
DROP POLICY IF EXISTS "Public read verifiable credentials" ON public.verifiable_credentials;
REVOKE ALL ON public.verifiable_credentials FROM PUBLIC, anon, authenticated;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['colleges','leaderboard_config','leaderboard_snapshots','leaderboard_audit_log','award_categories','awards','event_credibility_content'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
CREATE TABLE public.college_contact_change_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 college_id uuid NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
 proposed_fields jsonb NOT NULL CHECK (jsonb_typeof(proposed_fields) = 'object'),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 reviewed_at timestamptz
);
CREATE INDEX college_contact_requests_pending ON public.college_contact_change_requests(created_at) WHERE status = 'pending';
ALTER TABLE public.college_contact_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.college_contact_change_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.college_contact_change_requests TO service_role;
CREATE FUNCTION public.review_college_contact_request(p_id uuid, p_status text, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.college_contact_change_requests; BEGIN
 IF p_status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Invalid status'; END IF;
 SELECT * INTO STRICT r FROM public.college_contact_change_requests WHERE id = p_id AND status = 'pending' FOR UPDATE;
 IF p_status = 'approved' THEN
   UPDATE public.colleges SET principal_name = r.proposed_fields->>'principalName',
     principal_designation = r.proposed_fields->>'principalDesignation',
     coordinator_name = r.proposed_fields->>'coordinatorName', coordinator_email = r.proposed_fields->>'coordinatorEmail',
     coordinator_phone = r.proposed_fields->>'coordinatorPhone',
     logo_url = COALESCE(NULLIF(r.proposed_fields->>'logoUrl',''),logo_url),
     logo_consent = COALESCE((r.proposed_fields->>'logoConsent')::boolean,false),
     logo_consent_at = CASE WHEN (r.proposed_fields->>'logoConsent')::boolean THEN now() ELSE NULL END,
     partner_status = 'interested', updated_at = now() WHERE id = r.college_id;
 END IF;
 UPDATE public.college_contact_change_requests SET status = p_status, reviewed_by = p_actor, reviewed_at = now() WHERE id = p_id RETURNING * INTO r;
 RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION public.review_college_contact_request(uuid,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_college_contact_request(uuid,text,uuid) TO service_role;
