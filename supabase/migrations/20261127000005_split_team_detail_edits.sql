BEGIN;

CREATE FUNCTION public.team_edit_details(p_actor uuid, p_edition text, p_action text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    squad public.teams%ROWTYPE;
    edits jsonb;
BEGIN
    SELECT * INTO squad FROM public.teams
    WHERE id = (p_payload->>'teamId')::uuid AND edition_slug = p_edition
    FOR UPDATE;

    IF p_action = 'edit_team_name' THEN
        edits := jsonb_build_object(
            'teamName', p_payload->>'teamName',
            'problemStatementTitle', squad.problem_statement_title,
            'solutionMedium', squad.solution_medium
        );
    ELSIF p_action = 'edit_project_details' THEN
        edits := jsonb_build_object(
            'teamName', squad.team_name,
            'problemStatementTitle', p_payload->>'problemStatementTitle',
            'solutionMedium', p_payload->>'solutionMedium'
        );
    ELSE
        RAISE EXCEPTION 'Unknown team edit action';
    END IF;

    RETURN public.team_manage_command(
        p_actor, p_edition, 'edit_team', edits || jsonb_build_object('teamId', p_payload->>'teamId')
    );
END;
$$;

REVOKE ALL ON FUNCTION public.team_edit_details(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.team_edit_details(uuid, text, text, jsonb) TO service_role;

COMMIT;
