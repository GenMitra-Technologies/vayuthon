BEGIN;

ALTER TABLE public.accommodation_requests ADD COLUMN consent JSONB;

CREATE FUNCTION public.request_squad_accommodation_with_consent(
    p_team_id UUID, p_edition_slug TEXT, p_origin TEXT, p_member_ids UUID[],
    p_contact_id UUID, p_arrival_window TEXT, p_needs TEXT, p_consent JSONB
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

    IF p_consent IS NULL OR NOT (p_consent @> '{"outstation": true, "version": "2026-11-27",
        "acknowledgments": {"rules": true, "availability": true, "bringables": true, "belongings": true, "contact": true}}')
        OR jsonb_typeof(p_consent->'hasMinors') IS DISTINCT FROM 'boolean'
        OR (p_consent @> '{"hasMinors": true}' AND NOT p_consent @> '{"guardianPermission": true}')
        OR COALESCE(char_length(trim(p_consent->>'college')), 0) NOT BETWEEN 1 AND 160
        OR COALESCE(char_length(trim(p_consent->>'participantName')), 0) = 0
        OR COALESCE(char_length(trim(p_consent->>'participantId')), 0) = 0
        OR jsonb_typeof(p_consent->'boys') IS DISTINCT FROM 'number'
        OR jsonb_typeof(p_consent->'girls') IS DISTINCT FROM 'number'
        OR (p_consent->>'boys') !~ '^[0-9]+$' OR (p_consent->>'girls') !~ '^[0-9]+$' THEN
        RAISE EXCEPTION 'Complete all accommodation acknowledgments.' USING ERRCODE = '22023';
    END IF;

    IF (p_consent->>'boys')::numeric + (p_consent->>'girls')::numeric IS DISTINCT FROM cardinality(p_member_ids)::numeric THEN
        RAISE EXCEPTION 'Room counts must match the selected squad members.' USING ERRCODE = '22023';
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

    INSERT INTO public.accommodation_requests (team_id, edition_slug, origin, places, details, contact_phone, consent)
    VALUES (p_team_id, p_edition_slug, p_origin, cardinality(p_member_ids),
        jsonb_build_object('members', members, 'contactName', contact.name,
            'arrivalWindow', p_arrival_window, 'needs', p_needs,
            'college', p_consent->>'college', 'boys', p_consent->'boys', 'girls', p_consent->'girls'), contact.phone,
        p_consent || jsonb_build_object('teamName', squad.team_name, 'acceptedAt', now()))
    ON CONFLICT (team_id) DO NOTHING;

    RETURN QUERY SELECT * FROM public.accommodation_requests WHERE team_id = p_team_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_squad_accommodation_with_consent(UUID, TEXT, TEXT, UUID[], UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_squad_accommodation_with_consent(UUID, TEXT, TEXT, UUID[], UUID, TEXT, TEXT, JSONB) TO service_role;

COMMIT;
