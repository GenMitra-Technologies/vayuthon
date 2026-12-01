-- Expand secondary role assignments from staff-only workspaces to every app role.
ALTER TABLE public.staff_role_grants
  DROP CONSTRAINT IF EXISTS staff_role_grants_role_check;
ALTER TABLE public.staff_role_grants
  ADD CONSTRAINT staff_role_grants_role_check
  CHECK (role IN ('super_admin', 'admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'));

ALTER TABLE public.staff_role_grant_audit
  DROP CONSTRAINT IF EXISTS staff_role_grant_audit_role_check;
ALTER TABLE public.staff_role_grant_audit
  ADD CONSTRAINT staff_role_grant_audit_role_check
  CHECK (role IN ('super_admin', 'admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador'));

CREATE OR REPLACE FUNCTION public.set_staff_role_grant(
  p_profile_id uuid, p_role public.app_role, p_granted boolean, p_actor_id text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  primary_role public.app_role;
BEGIN
  SELECT role INTO primary_role FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND
    OR p_role IS NULL OR p_role NOT IN ('super_admin', 'admin', 'judge', 'mentor', 'captain', 'participant', 'volunteer', 'onboarder', 'helpdesk', 'coordinator', 'ambassador')
    OR p_granted IS NULL OR (p_granted AND primary_role = p_role) THEN
    RETURN false;
  END IF;

  IF p_granted THEN
    INSERT INTO public.staff_role_grants (profile_id, role)
    VALUES (p_profile_id, p_role) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.staff_role_grants WHERE profile_id = p_profile_id AND role = p_role;
  END IF;
  IF FOUND THEN
    INSERT INTO public.staff_role_grant_audit (profile_id, role, granted, actor_id)
    VALUES (p_profile_id, p_role, p_granted, p_actor_id);
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_staff_role_grant(uuid, public.app_role, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_staff_role_grant(uuid, public.app_role, boolean, text) TO service_role;
