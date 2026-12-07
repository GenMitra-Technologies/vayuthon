-- Keep legacy, email-keyed squad lookups aligned with a confirmed Auth address.
-- This migration does not update any existing row when installed.
CREATE FUNCTION public.builder_login_email_available(p_user uuid, p_email text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
    WHERE p.id = p_user AND p.role::text IN ('captain', 'participant')
      AND u.email_confirmed_at IS NOT NULL
      AND pg_catalog.lower(pg_catalog.btrim(p.email)) = pg_catalog.lower(pg_catalog.btrim(u.email))
  ) AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id <> p_user AND pg_catalog.lower(pg_catalog.btrim(p.email)) = p_email
  ) AND NOT EXISTS (
    SELECT 1 FROM public.teams t WHERE t.captain_user_id IS DISTINCT FROM p_user
      AND pg_catalog.lower(pg_catalog.btrim(t.captain_email)) = p_email
  ) AND NOT EXISTS (
    SELECT 1 FROM public.participants p WHERE p.user_id IS DISTINCT FROM p_user
      AND pg_catalog.lower(pg_catalog.btrim(p.email)) = p_email
  ) AND NOT EXISTS (
    SELECT 1 FROM public.ambassadors a WHERE a.auth_user_id IS DISTINCT FROM p_user
      AND pg_catalog.lower(pg_catalog.btrim(a.email)) = p_email
  );
$$;

REVOKE ALL ON FUNCTION public.builder_login_email_available(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.builder_login_email_available(uuid, text) TO service_role;

CREATE FUNCTION public.sync_verified_builder_login_email()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  previous_email text := pg_catalog.lower(pg_catalog.btrim(OLD.email));
  next_email text := pg_catalog.lower(pg_catalog.btrim(NEW.email));
BEGIN
  IF previous_email IS NOT DISTINCT FROM next_email THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.id AND role::text IN ('captain', 'participant')) THEN
    RETURN NEW;
  END IF;

  -- This runs before the new Auth email is committed; a failed sync keeps the old identity.
  IF next_email IS NULL OR next_email = '' OR OLD.email_confirmed_at IS NULL
     OR NEW.email_confirmed_at IS NULL
     OR NOT public.builder_login_email_available(OLD.id, next_email) THEN
    RAISE EXCEPTION 'Builder login email cannot be changed to this address.';
  END IF;

  UPDATE public.profiles SET email = next_email, updated_at = pg_catalog.now() WHERE id = OLD.id;
  UPDATE public.teams SET captain_email = next_email, captain_user_id = OLD.id
    WHERE pg_catalog.lower(pg_catalog.btrim(captain_email)) = previous_email
      AND (captain_user_id = OLD.id OR captain_user_id IS NULL);
  UPDATE public.participants SET email = next_email, user_id = OLD.id
    WHERE pg_catalog.lower(pg_catalog.btrim(email)) = previous_email
      AND (user_id = OLD.id OR user_id IS NULL);
  UPDATE public.ambassadors SET email = next_email, updated_at = pg_catalog.now()
    WHERE auth_user_id = OLD.id AND pg_catalog.lower(pg_catalog.btrim(email)) = previous_email;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_verified_builder_login_email() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sync_verified_builder_login_email
  BEFORE UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sync_verified_builder_login_email();
