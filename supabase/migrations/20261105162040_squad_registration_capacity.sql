-- Disabled by default. Only confirmed and checked-in squads count toward capacity.
ALTER TABLE public.event_config
  ADD COLUMN squad_registration_limit integer
  CONSTRAINT event_config_squad_registration_limit_positive CHECK (squad_registration_limit > 0);

CREATE INDEX teams_confirmed_capacity_idx ON public.teams (edition_slug)
  WHERE status IN ('confirmed', 'checked_in');

-- Check the current count inside the INSERT transaction, including direct/RPC writes.
-- Confirmation updates intentionally remain valid for payments already in progress.
CREATE FUNCTION public.guard_squad_registration_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  capacity integer;
  confirmed_count bigint;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('registration-capacity:' || NEW.edition_slug, 0));
  SELECT squad_registration_limit INTO capacity FROM public.event_config
    WHERE edition_slug = NEW.edition_slug;
  IF capacity IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO confirmed_count FROM public.teams
    WHERE edition_slug = NEW.edition_slug AND status IN ('confirmed', 'checked_in');
  IF confirmed_count >= capacity THEN
    RAISE EXCEPTION 'Squad registration is full. The confirmed-squad limit has been reached.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_squad_registration_capacity() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_squad_registration_capacity BEFORE INSERT ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.guard_squad_registration_capacity();
