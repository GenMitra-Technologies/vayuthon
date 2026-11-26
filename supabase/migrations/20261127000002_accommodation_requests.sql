BEGIN;

CREATE TABLE public.accommodation_requests (
    team_id UUID PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
    edition_slug TEXT NOT NULL REFERENCES public.event_config(edition_slug) ON DELETE CASCADE,
    origin TEXT NOT NULL CHECK (char_length(trim(origin)) BETWEEN 1 AND 120),
    places INTEGER NOT NULL CHECK (places > 0),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'on_hold')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ,
    reviewed_by TEXT
);

CREATE INDEX accommodation_requests_edition_idx ON public.accommodation_requests (edition_slug, created_at);
ALTER TABLE public.accommodation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accommodation_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.accommodation_requests TO service_role;
GRANT UPDATE (status, reviewed_at, reviewed_by) ON public.accommodation_requests TO service_role;

CREATE FUNCTION public.request_squad_accommodation(
    p_team_id UUID, p_edition_slug TEXT, p_origin TEXT, p_places INTEGER
) RETURNS SETOF public.accommodation_requests
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    squad public.teams%ROWTYPE;
BEGIN
    SELECT * INTO squad FROM public.teams
    WHERE id = p_team_id AND edition_slug = p_edition_slug
    FOR UPDATE;

    IF NOT FOUND OR squad.status NOT IN ('confirmed', 'checked_in')
        OR COALESCE(squad.amount_paid, 0) <= 0 THEN
        RAISE EXCEPTION 'Accommodation requests require a paid squad registration.' USING ERRCODE = '42501';
    END IF;

    IF p_places > (SELECT count(*) FROM public.participants WHERE team_id = p_team_id) THEN
        RAISE EXCEPTION 'Requested places cannot exceed the squad roster size.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.accommodation_requests (team_id, edition_slug, origin, places)
    VALUES (p_team_id, p_edition_slug, p_origin, p_places)
    ON CONFLICT (team_id) DO NOTHING;

    RETURN QUERY SELECT * FROM public.accommodation_requests WHERE team_id = p_team_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_squad_accommodation(UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_squad_accommodation(UUID, TEXT, TEXT, INTEGER) TO service_role;

COMMIT;
