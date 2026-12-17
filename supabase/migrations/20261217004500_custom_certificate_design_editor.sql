BEGIN;

-- Immutable, shared artwork: one layout per saved revision, not per recipient.
CREATE TABLE public.certificate_program_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.certificate_programs(id),
  design jsonb NOT NULL CHECK (jsonb_typeof(design) = 'object' AND octet_length(design::text) <= 5100000)
);
ALTER TABLE public.certificate_program_designs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.certificate_program_designs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.certificate_program_designs TO service_role;
ALTER TABLE public.certificate_programs ADD COLUMN design_id uuid REFERENCES public.certificate_program_designs(id);

CREATE FUNCTION public.save_certificate_program_design(
  p_edition text, p_program uuid, p_revision int, p_design jsonb, p_actor text
) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_design uuid;
BEGIN
  PERFORM 1 FROM public.certificate_programs
    WHERE id = p_program AND edition_slug = p_edition AND revision = p_revision FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.certificate_program_designs (program_id, design)
    VALUES (p_program, p_design) RETURNING id INTO v_design;
  UPDATE public.certificate_programs SET design_id = v_design, revision = p_revision + 1,
    updated_by = p_actor, updated_at = now() WHERE id = p_program;
  RETURN p_revision + 1;
END
$$;
REVOKE ALL ON FUNCTION public.save_certificate_program_design(text,uuid,int,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_certificate_program_design(text,uuid,int,jsonb,text) TO service_role;

CREATE OR REPLACE FUNCTION public.issue_program_certificate(
  p_edition text, p_program uuid, p_revision int, p_name text, p_email text, p_reference text, p_actor text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_program public.certificate_programs%ROWTYPE;
  v_id text;
  v_new text := 'CERT-' || pg_catalog.gen_random_uuid()::text;
  v_email text := lower(btrim(p_email));
  v_reference text := lower(btrim(p_reference));
  v_existing boolean := false;
BEGIN
  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 2 AND 120 OR v_email IS NULL OR length(v_email) > 254
    OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    OR p_reference IS NULL OR length(btrim(p_reference)) > 100 OR p_actor IS NULL OR p_actor = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid certificate recipient.';
  END IF;
  SELECT * INTO v_program FROM public.certificate_programs
    WHERE id = p_program AND edition_slug = p_edition FOR SHARE;
  IF NOT FOUND OR NOT v_program.is_active OR v_program.revision <> p_revision THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Certificate type changed. Reload it before assigning.';
  END IF;
  INSERT INTO public.verifiable_credentials
    (id, recipient_name, recipient_email, role, award_title, edition_slug, verification_hash,
     certificate_program_id, certificate_reference, metadata)
  VALUES (v_new, btrim(p_name), v_email, 'custom', v_program.name, p_edition,
    replace(pg_catalog.gen_random_uuid()::text, '-', '') || replace(pg_catalog.gen_random_uuid()::text, '-', ''),
    v_program.id, v_reference,
    jsonb_build_object('certificate_type','custom','issued_by',p_actor,
      'program_design',jsonb_build_object('title',v_program.title,'subtitle',v_program.subtitle,
        'description',v_program.description,'theme',v_program.theme,'reference',btrim(p_reference))
      ) || CASE WHEN v_program.design_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('program_design_id',v_program.design_id) END)
  ON CONFLICT (certificate_program_id, recipient_email, certificate_reference) WHERE certificate_program_id IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    v_existing := true;
    SELECT id INTO v_id FROM public.verifiable_credentials WHERE certificate_program_id = v_program.id
      AND recipient_email = v_email AND certificate_reference = v_reference;
  END IF;
  IF v_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Could not confirm assignment. Reload history.';
  END IF;
  RETURN jsonb_build_object('id', v_id, 'alreadyIssued', v_existing);
END
$$;

COMMIT;
