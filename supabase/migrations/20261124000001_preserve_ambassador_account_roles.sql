-- Ambassador access comes from the linked, approved application.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.app_role := 'participant';
BEGIN
  IF NEW.raw_app_meta_data->>'account_type' = 'ambassador' THEN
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

-- Recover squad access for legacy ambassador profiles with a verified squad link.
UPDATE public.profiles p
SET role = CASE
    WHEN EXISTS (SELECT 1 FROM public.teams t WHERE t.captain_user_id = p.id)
      THEN 'captain'::public.app_role
    ELSE 'participant'::public.app_role
  END,
  updated_at = NOW()
WHERE p.role = 'ambassador'
  AND (
    EXISTS (SELECT 1 FROM public.teams t WHERE t.captain_user_id = p.id)
    OR EXISTS (SELECT 1 FROM public.participants m WHERE m.user_id = p.id)
  );
