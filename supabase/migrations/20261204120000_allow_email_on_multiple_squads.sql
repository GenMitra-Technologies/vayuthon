-- Participant email uniqueness is scoped to a squad. A builder may join more
-- than one squad in an edition, while duplicate roster rows on one squad remain
-- blocked. Keep withdrawn records out of the active roster constraint.
DROP INDEX IF EXISTS public.participants_active_edition_email_key;

CREATE UNIQUE INDEX IF NOT EXISTS participants_active_team_email_key
  ON public.participants (team_id, edition_slug, email)
  WHERE withdrawn_at IS NULL;
