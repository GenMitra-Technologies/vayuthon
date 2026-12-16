BEGIN;

CREATE TABLE public.certificate_print_batches (
  id uuid PRIMARY KEY,
  edition_slug text NOT NULL REFERENCES public.event_config(edition_slug),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  kind text NOT NULL CHECK (kind IN ('participant', 'winner', 'special_award')),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  design_id uuid,
  template jsonb CHECK (template IS NULL OR (jsonb_typeof(template) = 'object' AND octet_length(template::text) <= 5100000)),
  template_is_variant boolean NOT NULL DEFAULT false,
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX certificate_print_batches_edition_created_idx ON public.certificate_print_batches (edition_slug, created_at DESC, id DESC);

CREATE TABLE public.certificate_print_cards (
  code text PRIMARY KEY CHECK (code ~ '^VAY-P-[0-9A-F]{20}$'),
  batch_id uuid NOT NULL REFERENCES public.certificate_print_batches(id),
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 100),
  credential_id text UNIQUE REFERENCES public.verifiable_credentials(id),
  assigned_by text CHECK (length(assigned_by) BETWEEN 1 AND 200),
  assigned_at timestamptz,
  UNIQUE (batch_id, ordinal),
  CHECK ((credential_id IS NULL AND assigned_by IS NULL AND assigned_at IS NULL)
      OR (credential_id IS NOT NULL AND assigned_by IS NOT NULL AND assigned_at IS NOT NULL))
);
ALTER TABLE public.certificate_print_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_print_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.certificate_print_batches, public.certificate_print_cards FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.certificate_print_batches, public.certificate_print_cards TO service_role;

CREATE FUNCTION public.create_certificate_print_batch(
  p_id uuid, p_edition text, p_name text, p_kind text, p_quantity integer, p_design_id uuid, p_actor text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_name text := btrim(p_name);
  v_layout jsonb;
  v_is_variant boolean := false;
  v_batch public.certificate_print_batches%ROWTYPE;
BEGIN
  IF p_id IS NULL OR p_edition IS NULL OR v_name IS NULL OR length(v_name) NOT BETWEEN 1 AND 100
     OR p_kind IS NULL OR p_kind NOT IN ('participant','winner','special_award')
     OR p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 100
     OR p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Invalid certificate batch.';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 731140));
  SELECT * INTO v_batch FROM public.certificate_print_batches WHERE id = p_id;
  IF FOUND THEN
    IF v_batch.edition_slug <> p_edition OR v_batch.name <> v_name OR v_batch.kind <> p_kind
       OR v_batch.quantity <> p_quantity OR v_batch.design_id IS DISTINCT FROM p_design_id THEN
      RAISE EXCEPTION USING ERRCODE='23505', MESSAGE='Batch request ID is already in use.';
    END IF;
  ELSE
    IF p_design_id IS NOT NULL THEN
      IF pg_catalog.to_regclass('public.certificate_design_versions') IS NULL THEN
        RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Saved design not available.';
      END IF;
      -- The saved design feature can be migrated independently.
      EXECUTE 'SELECT design FROM public.certificate_design_versions WHERE edition_slug = $1 AND id = $2 AND kind = $3'
        INTO v_layout USING p_edition, p_design_id, p_kind;
      IF v_layout IS NULL THEN
        RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Saved design not available.';
      END IF;
      v_is_variant := true;
    ELSE
      SELECT certificate_template INTO v_layout FROM public.event_config WHERE edition_slug = p_edition;
      IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Event not found.'; END IF;
      IF v_layout ? 'participant' AND v_layout ? 'winner' THEN
        IF p_kind = 'special_award' AND NOT (v_layout ? p_kind) THEN
          v_layout := v_layout->'winner';
        ELSE
          v_layout := v_layout->p_kind;
          v_is_variant := true;
        END IF;
      END IF;
    END IF;
    INSERT INTO public.certificate_print_batches
      (id, edition_slug, name, kind, quantity, design_id, template, template_is_variant, created_by)
    VALUES (p_id,p_edition,v_name,p_kind,p_quantity,p_design_id,v_layout,v_is_variant,p_actor)
    RETURNING * INTO v_batch;
    INSERT INTO public.certificate_print_cards (batch_id,ordinal,code)
      SELECT p_id,n,'VAY-P-' || upper(substr(raw,1,12) || substr(raw,14,3) || substr(raw,18,5))
      FROM (SELECT n, replace(pg_catalog.gen_random_uuid()::text, '-', '') AS raw
        FROM pg_catalog.generate_series(1,p_quantity) AS slots(n)) generated;
  END IF;
  RETURN pg_catalog.jsonb_build_object('id',v_batch.id,'name',v_batch.name,'kind',v_batch.kind,
    'quantity',v_batch.quantity,'created_at',v_batch.created_at);
END;
$$;

CREATE FUNCTION public.assign_certificate_print_card(
  p_edition text, p_batch uuid, p_code text, p_credential text, p_actor text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_kind text;
  v_card public.certificate_print_cards%ROWTYPE;
BEGIN
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Invalid assignment.';
  END IF;
  SELECT kind INTO v_kind FROM public.certificate_print_batches WHERE id=p_batch AND edition_slug=p_edition;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Print batch not found.'; END IF;
  SELECT * INTO v_card FROM public.certificate_print_cards WHERE batch_id=p_batch AND code=p_code FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Printed certificate not found.'; END IF;
  IF v_card.credential_id IS NOT NULL AND v_card.credential_id IS DISTINCT FROM p_credential THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='This printed certificate is already assigned.';
  END IF;
  PERFORM id FROM public.verifiable_credentials
    WHERE id=p_credential AND edition_slug=p_edition
      AND coalesce(metadata->>'certificate_type',role)=v_kind AND nullif(metadata->>'revoked_at','') IS NULL
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='Select an active issued certificate of this type.';
  END IF;
  IF v_card.credential_id IS NULL THEN
    UPDATE public.certificate_print_cards SET credential_id=p_credential,assigned_by=p_actor,assigned_at=now() WHERE code=p_code;
  END IF;
  RETURN pg_catalog.jsonb_build_object('code',p_code,'credentialId',p_credential);
END;
$$;

CREATE FUNCTION public.search_print_certificate_recipients(p_edition text, p_kind text, p_term text)
RETURNS TABLE(id text, recipient_name text, award_title text, squad_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, c.recipient_name, c.award_title, c.squad_name FROM public.verifiable_credentials c
  WHERE c.edition_slug=p_edition AND p_kind IN ('participant','winner','special_award')
    AND coalesce(c.metadata->>'certificate_type',c.role)=p_kind AND nullif(c.metadata->>'revoked_at','') IS NULL
    AND length(btrim(p_term)) BETWEEN 2 AND 100
    AND (position(lower(btrim(p_term)) in lower(c.recipient_name))>0
      OR position(lower(btrim(p_term)) in lower(coalesce(c.squad_name,'')))>0
      OR position(lower(btrim(p_term)) in lower(c.id))>0)
    AND NOT EXISTS (SELECT 1 FROM public.certificate_print_cards a WHERE a.credential_id=c.id)
  ORDER BY c.recipient_name, c.id LIMIT 20;
$$;

REVOKE ALL ON FUNCTION public.create_certificate_print_batch(uuid,text,text,text,integer,uuid,text),
 public.assign_certificate_print_card(text,uuid,text,text,text),
 public.search_print_certificate_recipients(text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_certificate_print_batch(uuid,text,text,text,integer,uuid,text),
 public.assign_certificate_print_card(text,uuid,text,text,text),
 public.search_print_certificate_recipients(text,text,text) TO service_role;

COMMIT;
