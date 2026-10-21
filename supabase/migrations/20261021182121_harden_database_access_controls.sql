-- Security hardening for the public Data API.
-- Browser access remains limited to the existing public-content tables; the
-- Worker continues to use service_role for all operational data.

-- auth.users.user_metadata is mutable by the account owner. Never use it to
-- choose a privileged application role. Staff provisioning subsequently
-- updates public.profiles with the service role, while self-service accounts
-- always begin as participants.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.app_role := 'participant';
BEGIN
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

  RETURN NEW;
END;
$$;

-- This function is invoked only by the auth.users trigger. It must never be
-- exposed as a PostgREST RPC endpoint.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Trigger functions do not need a mutable search path.
CREATE OR REPLACE FUNCTION public.protect_terminal_payment_state()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status IN ('refunded', 'failed', 'cancelled') AND NEW.status = 'success' THEN
    RAISE EXCEPTION 'Cannot transition payment % to success from terminal status %', OLD.order_id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$;

-- service_role bypasses RLS. These broad policies are redundant, evaluated
-- for every role, and make policy intent harder to audit.
DROP POLICY IF EXISTS "Service role full access teams" ON public.teams;
DROP POLICY IF EXISTS "Service role full access participants" ON public.participants;
DROP POLICY IF EXISTS "Service role full access payments" ON public.payments;
DROP POLICY IF EXISTS "Service role full access config" ON public.event_config;

-- Keep direct browser policies safe if a table grant is deliberately added in
-- the future. The current application routes operational requests through the
-- Worker, so these policies are defence in depth rather than a new access path.
DROP POLICY IF EXISTS "Captains view own team" ON public.teams;
CREATE POLICY "Captains view own team"
  ON public.teams FOR SELECT
  TO authenticated
  USING (captain_email = (SELECT auth.jwt()->>'email'));

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Captains and members can view own submission" ON public.submissions;
CREATE POLICY "Captains and members can view own submission"
  ON public.submissions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.teams AS team
      WHERE team.id = submissions.team_id
        AND (
          team.captain_user_id = (SELECT auth.uid())
          OR team.captain_email = (
            SELECT profile.email
            FROM public.profiles AS profile
            WHERE profile.id = (SELECT auth.uid())
          )
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.role IN ('admin', 'judge', 'mentor')
    )
  );

DROP POLICY IF EXISTS "Captains can create or update submission" ON public.submissions;
CREATE POLICY "Captains can create or update submission"
  ON public.submissions FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.teams AS team
      WHERE team.id = submissions.team_id
        AND (
          team.captain_user_id = (SELECT auth.uid())
          OR team.captain_email = (
            SELECT profile.email
            FROM public.profiles AS profile
            WHERE profile.id = (SELECT auth.uid())
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.teams AS team
      WHERE team.id = submissions.team_id
        AND (
          team.captain_user_id = (SELECT auth.uid())
          OR team.captain_email = (
            SELECT profile.email
            FROM public.profiles AS profile
            WHERE profile.id = (SELECT auth.uid())
          )
        )
    )
  );

DROP POLICY IF EXISTS "Judges can view and manage their evaluations" ON public.evaluations;
CREATE POLICY "Judges can view and manage their evaluations"
  ON public.evaluations FOR ALL
  TO authenticated
  USING (
    judge_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.role = 'admin'
    )
  )
  WITH CHECK (
    judge_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
        AND profile.role = 'admin'
    )
  );
