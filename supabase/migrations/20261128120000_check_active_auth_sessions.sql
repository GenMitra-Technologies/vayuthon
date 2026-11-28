-- The Worker calls this only after Supabase Auth has verified the access JWT.
-- Keep auth tables private and detect revoked sessions before the JWT expires.
CREATE FUNCTION public.is_auth_session_active(p_session_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM auth.sessions AS session
    JOIN auth.users AS account ON account.id = session.user_id
    WHERE session.id = p_session_id
      AND session.user_id = p_user_id
      AND (session.not_after IS NULL OR session.not_after > now())
      AND (account.banned_until IS NULL OR account.banned_until <= now())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_auth_session_active(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_auth_session_active(uuid, uuid) TO service_role;
