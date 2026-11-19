-- Auto-link approved ambassadors and synchronize profile role upon account creation / login.
--
-- 1. Updates handle_new_user() to automatically link public.ambassadors.auth_user_id
--    when a user registers with an email that matches an ambassador application.
-- 2. If that ambassador is approved, sets the newly created profile's role to 'ambassador'
--    so they are immediately routed to the ambassador hub upon login.
-- 3. One-time data fix: links any existing unlinked ambassadors to auth.users and sets
--    profiles.role = 'ambassador' for approved ambassadors.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.app_role := 'participant';
BEGIN
  -- Check if user is an approved ambassador before inserting profile
  IF EXISTS (
    SELECT 1 FROM public.ambassadors
    WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email))
      AND status = 'approved'
  ) THEN
    v_role := 'ambassador';
  END IF;

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    phone,
    role
  ) VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'phone',
    v_role
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      full_name = EXCLUDED.full_name,
      updated_at = NOW();

  UPDATE public.teams
  SET captain_user_id = NEW.id
  WHERE captain_email = LOWER(TRIM(NEW.email))
    AND captain_user_id IS NULL;

  UPDATE public.participants
  SET user_id = NEW.id
  WHERE email = LOWER(TRIM(NEW.email))
    AND user_id IS NULL;

  -- Automatically link ambassador record if email matches and unlinked
  UPDATE public.ambassadors
  SET auth_user_id = NEW.id,
      updated_at = NOW()
  WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email))
    AND auth_user_id IS NULL;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- One-time reconciliation:
-- Link existing unlinked ambassadors to auth.users if matching account exists
UPDATE public.ambassadors a
SET auth_user_id = u.id,
    updated_at = NOW()
FROM auth.users u
WHERE LOWER(TRIM(a.email)) = LOWER(TRIM(u.email))
  AND a.auth_user_id IS NULL;

-- Sync profiles.role = 'ambassador' for all approved ambassadors
UPDATE public.profiles p
SET role = 'ambassador',
    updated_at = NOW()
FROM public.ambassadors a
WHERE a.auth_user_id = p.id
  AND a.status = 'approved'
  AND p.role NOT IN ('admin', 'super_admin');
