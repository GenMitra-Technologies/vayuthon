-- Team records contain captain contact details and are intentionally accessed
-- through the authenticated Worker only. There is no authenticated table grant
-- for public.teams, so retaining a dormant browser-read policy is unnecessary.
DROP POLICY IF EXISTS "Captains view own team" ON public.teams;
