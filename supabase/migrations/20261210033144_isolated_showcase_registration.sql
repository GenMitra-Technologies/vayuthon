-- Showcase registration is deliberately absent from public operational tables.
-- The public RPC is a service-only PostgREST adapter to a non-exposed schema.
CREATE SCHEMA showcase;

CREATE TABLE showcase.settings (
  edition_slug text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  mode text NOT NULL DEFAULT 'live' CHECK (mode IN ('live', 'combined', 'showcase')),
  audience text NOT NULL DEFAULT 'super_admin' CHECK (audience IN ('super_admin', 'admin_staff')),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  CHECK (enabled OR mode = 'live')
);

CREATE TABLE showcase.squads (
  edition_slug text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  record jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  squad_id text GENERATED ALWAYS AS (record->>'squadId') STORED NOT NULL,
  PRIMARY KEY (edition_slug, id),
  UNIQUE (edition_slug, squad_id),
  CHECK (squad_id ~ '^SHOWCASE-[A-Z0-9-]{2,36}$'),
  CHECK (jsonb_typeof(record) = 'object' AND octet_length(record::text) <= 24576)
);

CREATE TABLE showcase.audit_logs (
  edition_slug text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor text NOT NULL,
  action text NOT NULL CHECK (action IN ('settings', 'disable', 'create', 'edit', 'import', 'delete')),
  squad_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (edition_slug, id)
);

CREATE INDEX showcase_audit_recent_idx ON showcase.audit_logs (edition_slug, created_at DESC, id);

ALTER TABLE showcase.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE showcase.squads ENABLE ROW LEVEL SECURITY;
ALTER TABLE showcase.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA showcase FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA showcase FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA showcase TO service_role;
GRANT SELECT, INSERT, UPDATE ON showcase.settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON showcase.squads TO service_role;
GRANT SELECT, INSERT ON showcase.audit_logs TO service_role;

CREATE FUNCTION public.showcase_registration(
  p_edition text, p_actor text, p_action text, p_payload jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_settings showcase.settings%ROWTYPE;
  v_squad showcase.squads%ROWTYPE;
  v_settings_json jsonb;
  v_records jsonb;
  v_audit jsonb;
  v_revision bigint;
  v_id uuid;
  v_record jsonb;
  v_count integer;
  v_enabled boolean;
  v_mode text;
  v_audience text;
  v_role text;
  v_result jsonb;
BEGIN
  IF p_edition IS NULL OR p_edition !~ '^[A-Za-z0-9_-]{1,64}$'
    OR p_actor IS NULL OR char_length(btrim(p_actor)) NOT BETWEEN 1 AND 160
    OR p_action IS NULL OR p_action NOT IN ('snapshot', 'viewer', 'settings', 'disable', 'save', 'import', 'delete')
    OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid showcase request' USING ERRCODE = '22023';
  END IF;

  -- Serialize showcase operations within the edition. A disable and any
  -- concurrent visibility snapshot are ordered, as are limit checks and writes.
  IF p_action IN ('snapshot', 'viewer') THEN
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('showcase_registration/' || p_edition, 0));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtextextended('showcase_registration/' || p_edition, 0));
  END IF;

  SELECT * INTO v_settings FROM showcase.settings WHERE edition_slug = p_edition;
  IF NOT FOUND THEN
    v_settings.enabled := false;
    v_settings.mode := 'live';
    v_settings.audience := 'super_admin';
    v_settings.revision := 0;
  END IF;
  v_settings_json := jsonb_build_object(
    'enabled', v_settings.enabled, 'mode', v_settings.mode,
    'audience', v_settings.audience, 'revision', v_settings.revision
  );

  IF p_action IN ('snapshot', 'viewer') THEN
    IF p_action = 'viewer' THEN
      v_role := p_payload->>'role';
      IF v_role IS DISTINCT FROM 'super_admin'
        AND (v_role IS DISTINCT FROM 'admin' OR NOT v_settings.enabled OR v_settings.audience <> 'admin_staff') THEN
        RAISE EXCEPTION 'Presentation access required' USING ERRCODE = '42501';
      END IF;
      IF NOT v_settings.enabled OR v_settings.mode = 'live' OR p_payload->'metadataOnly' = 'true'::jsonb THEN
        RETURN jsonb_build_object('settings', v_settings_json, 'records', '[]'::jsonb);
      END IF;
    END IF;

    SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'revision', s.revision, 'record', s.record) ORDER BY s.squad_id), '[]'::jsonb)
    INTO v_records FROM showcase.squads s WHERE s.edition_slug = p_edition;

    IF p_action = 'viewer' THEN
      RETURN jsonb_build_object('settings', v_settings_json, 'records', v_records);
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'action', a.action, 'actor', a.actor, 'squadId', a.squad_id,
      'createdAt', a.created_at, 'details', a.details
    ) ORDER BY a.created_at DESC, a.id), '[]'::jsonb)
    INTO v_audit FROM (
      SELECT id, action, actor, squad_id, created_at, details FROM showcase.audit_logs
      WHERE edition_slug = p_edition ORDER BY created_at DESC, id LIMIT 100
    ) a;
    RETURN jsonb_build_object('settings', v_settings_json, 'records', v_records, 'audit', v_audit);
  END IF;

  IF p_action IN ('settings', 'delete') OR (p_action = 'save' AND p_payload->>'id' IS NOT NULL) THEN
    IF jsonb_typeof(p_payload->'expectedRevision') IS DISTINCT FROM 'number'
      OR (p_payload->>'expectedRevision') !~ '^[0-9]{1,18}$' THEN
      RAISE EXCEPTION 'Invalid showcase revision' USING ERRCODE = '22023';
    END IF;
    v_revision := (p_payload->>'expectedRevision')::bigint;
  END IF;

  IF p_action IN ('settings', 'disable') THEN
    IF p_action = 'disable' THEN
      -- A kill switch never waits for the caller to fetch a fresh revision.
      -- The revision advances so an already-open settings draft cannot re-enable.
      v_enabled := false;
      v_mode := 'live';
      v_audience := v_settings.audience;
    ELSE
      IF v_revision <> v_settings.revision THEN
        RAISE EXCEPTION 'Showcase settings changed; reload and try again' USING ERRCODE = '40001';
      END IF;
      IF jsonb_typeof(p_payload->'enabled') IS DISTINCT FROM 'boolean'
        OR coalesce(p_payload->>'mode', '') NOT IN ('live', 'combined', 'showcase')
        OR coalesce(p_payload->>'audience', '') NOT IN ('super_admin', 'admin_staff') THEN
        RAISE EXCEPTION 'Invalid showcase settings' USING ERRCODE = '22023';
      END IF;
      v_enabled := (p_payload->>'enabled')::boolean;
      v_mode := CASE WHEN v_enabled THEN p_payload->>'mode' ELSE 'live' END;
      v_audience := p_payload->>'audience';
    END IF;

    INSERT INTO showcase.settings (edition_slug, enabled, mode, audience, revision)
      VALUES (p_edition, v_enabled, v_mode, v_audience, v_settings.revision + 1)
      ON CONFLICT (edition_slug) DO UPDATE
      SET enabled = excluded.enabled, mode = excluded.mode, audience = excluded.audience, revision = excluded.revision
      RETURNING * INTO v_settings;
    v_settings_json := jsonb_build_object(
      'enabled', v_settings.enabled, 'mode', v_settings.mode,
      'audience', v_settings.audience, 'revision', v_settings.revision
    );
    INSERT INTO showcase.audit_logs (edition_slug, actor, action, details)
      VALUES (p_edition, p_actor, p_action, v_settings_json);
    RETURN jsonb_build_object('settings', v_settings_json);
  END IF;

  IF p_action = 'delete' OR (p_action = 'save' AND p_payload->>'id' IS NOT NULL) THEN
    IF coalesce(p_payload->>'id', '') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN
      RAISE EXCEPTION 'Invalid showcase record ID' USING ERRCODE = '22023';
    END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_squad FROM showcase.squads WHERE edition_slug = p_edition AND id = v_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Showcase squad not found' USING ERRCODE = 'P0002';
    ELSIF v_revision <> v_squad.revision THEN
      RAISE EXCEPTION 'Showcase squad changed; reload and try again' USING ERRCODE = '40001';
    END IF;
  END IF;

  IF p_action = 'delete' THEN
    DELETE FROM showcase.squads WHERE edition_slug = p_edition AND id = v_id;
    INSERT INTO showcase.audit_logs (edition_slug, actor, action, squad_id)
      VALUES (p_edition, p_actor, 'delete', v_squad.squad_id);
    v_result := jsonb_build_object('id', v_id);
  ELSIF p_action = 'save' THEN
    v_record := p_payload->'record';
    IF jsonb_typeof(v_record) IS DISTINCT FROM 'object'
      OR coalesce(v_record->>'squadId', '') !~ '^SHOWCASE-[A-Z0-9-]{2,36}$'
      OR octet_length(v_record::text) > 24576 THEN
      RAISE EXCEPTION 'Invalid showcase record' USING ERRCODE = '22023';
    END IF;
    IF v_id IS NULL THEN
      IF (SELECT count(*) FROM showcase.squads WHERE edition_slug = p_edition) >= 500 THEN
        RAISE EXCEPTION 'Showcase capacity reached' USING ERRCODE = '22023';
      END IF;
      INSERT INTO showcase.squads (edition_slug, record) VALUES (p_edition, v_record)
        RETURNING * INTO v_squad;
      INSERT INTO showcase.audit_logs (edition_slug, actor, action, squad_id)
        VALUES (p_edition, p_actor, 'create', v_squad.squad_id);
    ELSE
      UPDATE showcase.squads SET record = v_record, revision = v_revision + 1
        WHERE edition_slug = p_edition AND id = v_id RETURNING * INTO v_squad;
      INSERT INTO showcase.audit_logs (edition_slug, actor, action, squad_id)
        VALUES (p_edition, p_actor, 'edit', v_squad.squad_id);
    END IF;
    v_result := jsonb_build_object('item', jsonb_build_object(
      'id', v_squad.id, 'revision', v_squad.revision, 'record', v_squad.record
    ));
  ELSE
    -- A single transaction inserts the entire validated import and its audit event.
    IF jsonb_typeof(p_payload->'records') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Showcase import must be an array' USING ERRCODE = '22023';
    END IF;
    v_count := jsonb_array_length(p_payload->'records');
    IF v_count NOT BETWEEN 1 AND 100
      OR (SELECT count(*) FROM showcase.squads WHERE edition_slug = p_edition) + v_count > 500
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payload->'records') r(record)
        WHERE jsonb_typeof(r.record) IS DISTINCT FROM 'object'
          OR coalesce(r.record->>'squadId', '') !~ '^SHOWCASE-[A-Z0-9-]{2,36}$'
          OR octet_length(r.record::text) > 24576
      ) THEN
      RAISE EXCEPTION 'Invalid showcase import or capacity reached' USING ERRCODE = '22023';
    END IF;
    INSERT INTO showcase.squads (edition_slug, record)
      SELECT p_edition, r.record FROM jsonb_array_elements(p_payload->'records') r(record);
    INSERT INTO showcase.audit_logs (edition_slug, actor, action, details)
      VALUES (p_edition, p_actor, 'import', jsonb_build_object('count', v_count));
    v_result := jsonb_build_object('count', v_count);
  END IF;

  -- An open presentation checks the same edition revision for settings and
  -- record changes. Bump it only after a successful mutation, atomically with
  -- the row(s) and audit event. The first write still leaves the mode disabled.
  INSERT INTO showcase.settings AS s (edition_slug, revision)
    VALUES (p_edition, 1)
    ON CONFLICT (edition_slug) DO UPDATE SET revision = s.revision + 1;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.showcase_registration(text, text, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.showcase_registration(text, text, text, jsonb) TO service_role;
