BEGIN;

CREATE TABLE public.certificate_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 80),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 100),
  subtitle text NOT NULL CHECK (length(subtitle) <= 100),
  description text NOT NULL CHECK (length(description) <= 300),
  theme text NOT NULL CHECK (theme IN ('classic', 'academic', 'professional')),
  is_active boolean NOT NULL DEFAULT true,
  revision int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL,
  UNIQUE (edition_slug, id)
);
CREATE UNIQUE INDEX certificate_programs_edition_name_idx
  ON public.certificate_programs (edition_slug, lower(btrim(name)));
ALTER TABLE public.certificate_programs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.certificate_programs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.certificate_programs TO service_role;

ALTER TABLE public.verifiable_credentials
  ADD COLUMN certificate_program_id uuid,
  ADD COLUMN certificate_reference text,
  ADD CONSTRAINT verifiable_credentials_program_edition_fk
    FOREIGN KEY (edition_slug, certificate_program_id) REFERENCES public.certificate_programs (edition_slug, id);

ALTER TABLE public.verifiable_credentials DROP CONSTRAINT verifiable_credentials_role_check;
ALTER TABLE public.verifiable_credentials ADD CONSTRAINT verifiable_credentials_role_check
  CHECK (role IN ('participant', 'finalist', 'winner', 'mentor', 'judge', 'organizer', 'custom'));
ALTER TABLE public.verifiable_credentials ADD CONSTRAINT verifiable_credentials_custom_shape
  CHECK ((role = 'custom' AND certificate_program_id IS NOT NULL AND certificate_reference IS NOT NULL)
    OR (role <> 'custom' AND certificate_program_id IS NULL AND certificate_reference IS NULL));
CREATE UNIQUE INDEX verifiable_credentials_program_recipient_idx
  ON public.verifiable_credentials (certificate_program_id, recipient_email, certificate_reference)
  WHERE certificate_program_id IS NOT NULL;

CREATE FUNCTION public.issue_program_certificate(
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
        'description',v_program.description,'theme',v_program.theme,'reference',btrim(p_reference))))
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
REVOKE ALL ON FUNCTION public.issue_program_certificate(text,uuid,int,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_program_certificate(text,uuid,int,text,text,text,text) TO service_role;

COMMIT;
