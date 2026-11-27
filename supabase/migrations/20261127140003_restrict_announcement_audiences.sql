DROP POLICY IF EXISTS "Public can view active announcements" ON public.announcements;

CREATE POLICY "Public can view active public announcements"
  ON public.announcements FOR SELECT TO anon, authenticated
  USING (is_active = true AND target_audience IN ('all', 'public'));
