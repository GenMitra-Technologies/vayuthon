-- Public, human-readable identifiers are allocated in the database so concurrent
-- registrations cannot receive the same number. Internal UUID keys remain the
-- relational primary keys and are never replaced by these display identifiers.
CREATE TABLE IF NOT EXISTS public.event_identifier_sequences (
  edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
  entity_code TEXT NOT NULL CHECK (entity_code ~ '^[A-Z]{2}$'),
  last_number BIGINT NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  PRIMARY KEY (edition_slug, entity_code)
);

ALTER TABLE public.event_identifier_sequences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_identifier_sequences FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.event_identifier_sequences TO service_role;

ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS public_id TEXT;
ALTER TABLE public.visitors ADD COLUMN IF NOT EXISTS public_id TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS public_id TEXT;

CREATE OR REPLACE FUNCTION public.allocate_event_identifier(
  p_edition_slug TEXT,
  p_entity_code TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_number BIGINT;
  v_year INTEGER;
BEGIN
  SELECT year INTO v_year
  FROM public.event_config
  WHERE edition_slug = p_edition_slug;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Edition % does not exist', p_edition_slug;
  END IF;

  INSERT INTO public.event_identifier_sequences (edition_slug, entity_code, last_number)
  VALUES (p_edition_slug, p_entity_code, 1)
  ON CONFLICT (edition_slug, entity_code) DO UPDATE
  SET last_number = public.event_identifier_sequences.last_number + 1
  RETURNING last_number INTO v_number;

  RETURN 'VAYU' || right(v_year::TEXT, 2) || '-' || p_entity_code || '-' || lpad(v_number::TEXT, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_team_public_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.public_id IS NULL THEN
    NEW.public_id := public.allocate_event_identifier(NEW.edition_slug, 'SQ');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_visitor_public_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.public_id IS NULL THEN
    NEW.public_id := public.allocate_event_identifier(NEW.edition_slug, 'VS');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_profile_public_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_edition_slug TEXT;
  v_entity_code TEXT;
BEGIN
  -- Admin accounts deliberately retain no public event identifier.
  IF NEW.role = 'admin'::public.app_role OR NEW.public_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT edition_slug INTO v_edition_slug
  FROM public.event_config
  ORDER BY year DESC
  LIMIT 1;

  IF v_edition_slug IS NULL THEN
    RAISE EXCEPTION 'An event configuration is required before allocating a profile identifier';
  END IF;

  v_entity_code := CASE NEW.role::TEXT
    WHEN 'captain' THEN 'CP'
    WHEN 'participant' THEN 'PT'
    WHEN 'judge' THEN 'JD'
    WHEN 'mentor' THEN 'MT'
    WHEN 'volunteer' THEN 'VL'
    WHEN 'onboarder' THEN 'OB'
    WHEN 'coordinator' THEN 'CO'
    ELSE 'PT'
  END;
  NEW.public_id := public.allocate_event_identifier(v_edition_slug, v_entity_code);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS assign_team_public_id ON public.teams;
CREATE TRIGGER assign_team_public_id
  BEFORE INSERT ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.assign_team_public_id();

DROP TRIGGER IF EXISTS assign_visitor_public_id ON public.visitors;
CREATE TRIGGER assign_visitor_public_id
  BEFORE INSERT ON public.visitors
  FOR EACH ROW EXECUTE FUNCTION public.assign_visitor_public_id();

DROP TRIGGER IF EXISTS assign_profile_public_id ON public.profiles;
CREATE TRIGGER assign_profile_public_id
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.assign_profile_public_id();

-- Backfill existing records deterministically before enforcing uniqueness.
WITH ranked AS (
  SELECT t.id, e.year, row_number() OVER (PARTITION BY t.edition_slug ORDER BY t.created_at, t.id) AS sequence_number
  FROM public.teams t
  JOIN public.event_config e ON e.edition_slug = t.edition_slug
  WHERE t.public_id IS NULL
)
UPDATE public.teams t
SET public_id = 'VAYU' || right(r.year::TEXT, 2) || '-SQ-' || lpad(r.sequence_number::TEXT, 4, '0')
FROM ranked r
WHERE t.id = r.id;

WITH ranked AS (
  SELECT v.id, e.year, row_number() OVER (PARTITION BY v.edition_slug ORDER BY v.checked_in_at, v.id) AS sequence_number
  FROM public.visitors v
  JOIN public.event_config e ON e.edition_slug = v.edition_slug
  WHERE v.public_id IS NULL
)
UPDATE public.visitors v
SET public_id = 'VAYU' || right(r.year::TEXT, 2) || '-VS-' || lpad(r.sequence_number::TEXT, 4, '0')
FROM ranked r
WHERE v.id = r.id;

WITH ranked AS (
  SELECT p.id, e.year,
    CASE p.role::TEXT
      WHEN 'captain' THEN 'CP' WHEN 'participant' THEN 'PT' WHEN 'judge' THEN 'JD'
      WHEN 'mentor' THEN 'MT' WHEN 'volunteer' THEN 'VL' WHEN 'onboarder' THEN 'OB'
      WHEN 'coordinator' THEN 'CO' ELSE 'PT'
    END AS entity_code,
    row_number() OVER (PARTITION BY p.role ORDER BY p.created_at, p.id) AS sequence_number
  FROM public.profiles p
  CROSS JOIN LATERAL (SELECT year FROM public.event_config ORDER BY year DESC LIMIT 1) e
  WHERE p.role <> 'admin'::public.app_role AND p.public_id IS NULL
)
UPDATE public.profiles p
SET public_id = 'VAYU' || right(r.year::TEXT, 2) || '-' || r.entity_code || '-' || lpad(r.sequence_number::TEXT, 4, '0')
FROM ranked r
WHERE p.id = r.id;

INSERT INTO public.event_identifier_sequences (edition_slug, entity_code, last_number)
SELECT edition_slug, 'SQ', count(*) FROM public.teams GROUP BY edition_slug
ON CONFLICT (edition_slug, entity_code) DO UPDATE SET last_number = EXCLUDED.last_number;

INSERT INTO public.event_identifier_sequences (edition_slug, entity_code, last_number)
SELECT edition_slug, 'VS', count(*) FROM public.visitors GROUP BY edition_slug
ON CONFLICT (edition_slug, entity_code) DO UPDATE SET last_number = EXCLUDED.last_number;

INSERT INTO public.event_identifier_sequences (edition_slug, entity_code, last_number)
SELECT e.edition_slug, r.entity_code, r.total
FROM (
  SELECT CASE p.role::TEXT
    WHEN 'captain' THEN 'CP' WHEN 'participant' THEN 'PT' WHEN 'judge' THEN 'JD'
    WHEN 'mentor' THEN 'MT' WHEN 'volunteer' THEN 'VL' WHEN 'onboarder' THEN 'OB'
    WHEN 'coordinator' THEN 'CO' ELSE 'PT'
  END AS entity_code, count(*) AS total
  FROM public.profiles p
  WHERE p.role <> 'admin'::public.app_role
  GROUP BY 1
) r
CROSS JOIN LATERAL (SELECT edition_slug FROM public.event_config ORDER BY year DESC LIMIT 1) e
ON CONFLICT (edition_slug, entity_code) DO UPDATE SET last_number = EXCLUDED.last_number;

ALTER TABLE public.teams ALTER COLUMN public_id SET NOT NULL;
ALTER TABLE public.visitors ALTER COLUMN public_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_public_id ON public.teams(public_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_visitors_public_id ON public.visitors(public_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_public_id ON public.profiles(public_id) WHERE public_id IS NOT NULL;

-- The onboarder home receives only aggregate counters and two five-item lists.
CREATE OR REPLACE FUNCTION public.get_onboarder_overview(p_edition_slug TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'squads', jsonb_build_object(
      'total', (SELECT count(*) FROM public.teams WHERE edition_slug = p_edition_slug),
      'confirmed', (SELECT count(*) FROM public.teams WHERE edition_slug = p_edition_slug AND status IN ('confirmed', 'checked_in')),
      'pending', (SELECT count(*) FROM public.teams WHERE edition_slug = p_edition_slug AND status = 'pending_payment')
    ),
    'visitors', jsonb_build_object(
      'total', (SELECT count(*) FROM public.visitors WHERE edition_slug = p_edition_slug),
      'paid', (SELECT count(*) FROM public.visitors WHERE edition_slug = p_edition_slug AND payment_status = 'paid')
    ),
    'collections', jsonb_build_object(
      'cash', COALESCE((SELECT sum(fee) FROM public.visitors WHERE edition_slug = p_edition_slug AND payment_status = 'paid' AND payment_method = 'cash'), 0),
      'upi', COALESCE((SELECT sum(fee) FROM public.visitors WHERE edition_slug = p_edition_slug AND payment_status = 'paid' AND payment_method = 'upi'), 0)
    ),
    'recentSquads', COALESCE((SELECT jsonb_agg(row_to_json(s)) FROM (
      SELECT public_id, team_name, status, created_at FROM public.teams
      WHERE edition_slug = p_edition_slug ORDER BY created_at DESC LIMIT 5
    ) s), '[]'::JSONB),
    'recentVisitors', COALESCE((SELECT jsonb_agg(row_to_json(v)) FROM (
      SELECT public_id, full_name, payment_status, checked_in_at FROM public.visitors
      WHERE edition_slug = p_edition_slug ORDER BY checked_in_at DESC LIMIT 5
    ) v), '[]'::JSONB)
  );
$$;

REVOKE ALL ON FUNCTION public.allocate_event_identifier(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_team_public_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_visitor_public_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_profile_public_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_onboarder_overview(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_event_identifier(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.assign_team_public_id() TO service_role;
GRANT EXECUTE ON FUNCTION public.assign_visitor_public_id() TO service_role;
GRANT EXECUTE ON FUNCTION public.assign_profile_public_id() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_onboarder_overview(TEXT) TO service_role;
