BEGIN;

ALTER TABLE public.accommodation_requests ADD COLUMN details JSONB;
ALTER TABLE public.accommodation_requests ADD COLUMN contact_phone TEXT;

CREATE FUNCTION public.request_squad_accommodation_with_details(
    p_team_id UUID, p_edition_slug TEXT, p_origin TEXT, p_member_ids UUID[],
    p_contact_id UUID, p_arrival_window TEXT, p_needs TEXT
) RETURNS SETOF public.accommodation_requests
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    squad public.teams%ROWTYPE;
    contact public.participants%ROWTYPE;
    members JSONB;
BEGIN
    SELECT * INTO squad FROM public.teams
    WHERE id = p_team_id AND edition_slug = p_edition_slug FOR UPDATE;

    IF NOT FOUND OR squad.status NOT IN ('confirmed', 'checked_in')
        OR COALESCE(squad.amount_paid, 0) <= 0 THEN
        RAISE EXCEPTION 'Accommodation requests require a paid squad registration.' USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) ORDER BY selected.position)
    INTO members
    FROM public.participants p
    JOIN unnest(p_member_ids) WITH ORDINALITY AS selected(id, position) ON p.id = selected.id
    WHERE p.team_id = p_team_id;

    SELECT * INTO contact FROM public.participants
    WHERE team_id = p_team_id AND id = p_contact_id;

    IF NOT FOUND OR members IS NULL OR jsonb_array_length(members) <> cardinality(p_member_ids)
        OR cardinality(p_member_ids) <> (SELECT count(DISTINCT member_id) FROM unnest(p_member_ids) AS member(member_id))
        OR char_length(p_needs) > 500
        OR p_arrival_window NOT IN ('before_9', '09_12', '12_18', 'after_18') THEN
        RAISE EXCEPTION 'Choose registered squad members and valid stay details.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.accommodation_requests (team_id, edition_slug, origin, places, details, contact_phone)
    VALUES (p_team_id, p_edition_slug, p_origin, cardinality(p_member_ids),
        jsonb_build_object('members', members, 'contactName', contact.name,
            'arrivalWindow', p_arrival_window, 'needs', p_needs), contact.phone)
    ON CONFLICT (team_id) DO NOTHING;

    RETURN QUERY SELECT * FROM public.accommodation_requests WHERE team_id = p_team_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_squad_accommodation_with_details(UUID, TEXT, TEXT, UUID[], UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_squad_accommodation_with_details(UUID, TEXT, TEXT, UUID[], UUID, TEXT, TEXT) TO service_role;

COMMIT;
