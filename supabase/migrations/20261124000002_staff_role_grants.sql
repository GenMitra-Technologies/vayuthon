CREATE TABLE public.staff_role_grants (
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL CHECK (role IN ('volunteer', 'helpdesk')),
  PRIMARY KEY (profile_id, role)
);

CREATE TABLE public.staff_role_grant_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  profile_id uuid NOT NULL,
  role public.app_role NOT NULL CHECK (role IN ('volunteer', 'helpdesk')),
  granted boolean NOT NULL,
  actor_id text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.staff_role_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_role_grant_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_role_grants, public.staff_role_grant_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_role_grants, public.staff_role_grant_audit TO service_role;

CREATE FUNCTION public.set_staff_role_grant(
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
  IF NOT FOUND OR primary_role IN ('admin', 'super_admin')
    OR p_role IS NULL OR p_role NOT IN ('volunteer', 'helpdesk')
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
