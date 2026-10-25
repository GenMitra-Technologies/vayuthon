-- A builder is a squad captain only when at least one participant record
-- designates them as such. Repair historical invitations where an account
-- retained the generic captain profile role after joining as a member.
-- Staff roles are deliberately outside this update.
UPDATE public.profiles AS profile
SET role = 'participant',
    updated_at = now()
WHERE profile.role = 'captain'
  AND EXISTS (
    SELECT 1
    FROM public.participants AS member
    WHERE member.user_id = profile.id
      AND member.is_captain IS FALSE
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.participants AS captain
    WHERE captain.user_id = profile.id
      AND captain.is_captain IS TRUE
  );
