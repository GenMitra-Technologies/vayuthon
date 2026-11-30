-- Keep withdrawn participant records for audit/history while releasing their
-- edition/email identity for a later registration.
ALTER TABLE public.participants
  ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;

UPDATE public.participants participant
SET withdrawn_at = coalesce(team.updated_at, now())
FROM public.teams team
WHERE team.id = participant.team_id
  AND team.status = 'cancelled'
  AND participant.withdrawn_at IS NULL;

ALTER TABLE public.participants
  DROP CONSTRAINT IF EXISTS participants_edition_slug_email_key;

CREATE UNIQUE INDEX IF NOT EXISTS participants_active_edition_email_key
  ON public.participants (edition_slug, email)
  WHERE withdrawn_at IS NULL;

CREATE OR REPLACE FUNCTION public.mark_withdrawn_participants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.participants
    SET withdrawn_at = coalesce(withdrawn_at, now())
    WHERE team_id = NEW.id AND withdrawn_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS teams_mark_withdrawn_participants ON public.teams;
CREATE TRIGGER teams_mark_withdrawn_participants
  AFTER UPDATE OF status ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.mark_withdrawn_participants();

REVOKE ALL ON FUNCTION public.mark_withdrawn_participants() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_withdrawn_participants() TO service_role;
