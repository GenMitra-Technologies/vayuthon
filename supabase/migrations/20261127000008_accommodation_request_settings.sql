BEGIN;

ALTER TABLE public.event_config
  ADD COLUMN accommodation_requests_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN accommodation_requests_close_at timestamptz;

CREATE FUNCTION public.guard_accommodation_request_window()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.event_config
    WHERE edition_slug = NEW.edition_slug
      AND (NOT accommodation_requests_enabled OR clock_timestamp() >= accommodation_requests_close_at)
  ) THEN
    RAISE EXCEPTION 'Accommodation requests are closed.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_accommodation_request_window() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_accommodation_request_window
  BEFORE INSERT ON public.accommodation_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_accommodation_request_window();

COMMIT;
