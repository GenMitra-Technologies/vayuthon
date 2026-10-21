-- Evaluate JWT claims once per statement rather than once per candidate row.
DROP POLICY IF EXISTS "Captains view own team" ON public.teams;
CREATE POLICY "Captains view own team"
  ON public.teams FOR SELECT
  TO authenticated
  USING (captain_email = (SELECT (auth.jwt()->>'email')));

-- The former FOR ALL policy also applied to SELECT, overlapping the richer
-- read policy for captains, judges, mentors and administrators. Split writes
-- into explicit actions to preserve ownership checks without duplicate SELECT
-- policy evaluation.
DROP POLICY IF EXISTS "Captains can create or update submission" ON public.submissions;

CREATE POLICY "Captains can create submissions"
  ON public.submissions FOR INSERT
  TO authenticated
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

CREATE POLICY "Captains can update own submission"
  ON public.submissions FOR UPDATE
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

CREATE POLICY "Captains can delete own submission"
  ON public.submissions FOR DELETE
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
  );
